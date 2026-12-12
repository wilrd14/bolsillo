/// <reference types="node" />

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * H7: el rol cliente no tiene acceso directo a scan_usage.
 *
 * En proyectos Supabase ya existentes, una tabla nueva de `public` nace con
 * todos los privilegios para anon, authenticated y service_role, y una funcion
 * nueva concede EXECUTE a PUBLIC. El esquema efectivo es ese punto de partida
 * mas los GRANT/REVOKE de las migraciones, en orden. Si falta el REVOKE, el
 * cliente conserva el acceso aunque exista una politica.
 */

const TABLE_PRIVILEGES = [
  'select',
  'insert',
  'update',
  'delete',
  'truncate',
  'references',
  'trigger',
  'maintain',
] as const;

const TRACKED_ROLES = ['anon', 'authenticated', 'public', 'service_role'] as const;
const CLIENT_ROLES = ['anon', 'authenticated', 'public'] as const;
const QUOTA_TABLES = ['scan_usage', 'scan_receipt_charge'] as const;

type TrackedRole = (typeof TRACKED_ROLES)[number];
type ClientRole = (typeof CLIENT_ROLES)[number];
type QuotaTable = (typeof QUOTA_TABLES)[number];

interface TableAccess {
  exists: boolean;
  rls: boolean;
  privileges: Record<TrackedRole, Set<string>>;
  policies: { name: string; command: string; roles: string[] }[];
}

interface FunctionAccess {
  execute: Record<TrackedRole, boolean>;
}

interface SchemaAccess {
  tables: Record<QuotaTable, TableAccess>;
  functions: Record<string, FunctionAccess>;
  columnGrants: string[];
  issues: string[];
}

interface Pattern {
  re: RegExp;
  apply: (match: RegExpExecArray) => void;
}

function blankPrivileges(): Record<TrackedRole, Set<string>> {
  return {
    anon: new Set(),
    authenticated: new Set(),
    public: new Set(),
    service_role: new Set(),
  };
}

function blankTable(): TableAccess {
  return { exists: false, rls: false, privileges: blankPrivileges(), policies: [] };
}

function isTrackedRole(role: string): role is TrackedRole {
  return (TRACKED_ROLES as readonly string[]).includes(role);
}

function rolesOf(raw: string | undefined): string[] {
  if (!raw || raw.trim().length === 0) return ['public'];
  return raw
    .split(',')
    .map((role) => role.trim().toLowerCase())
    .filter((role) => role.length > 0);
}

function isAll(raw: string): boolean {
  const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return text === 'all' || text === 'all privileges';
}

function privilegesOf(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
}

function normalizeSignature(raw: string): string {
  return raw
    .split(',')
    .map((part) => {
      const tokens = part.replace(/"/g, '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      const typeName = tokens[tokens.length - 1] ?? '';
      if (typeName === 'int' || typeName === 'int4') return 'integer';
      return typeName;
    })
    .join(',');
}

function stripSql(source: string): string {
  let out = '';
  let index = 0;
  while (index < source.length) {
    if (source.startsWith('--', index)) {
      const newline = source.indexOf('\n', index);
      index = newline === -1 ? source.length : newline;
      continue;
    }
    if (source.startsWith('/*', index)) {
      const end = source.indexOf('*/', index + 2);
      index = end === -1 ? source.length : end + 2;
      out += ' ';
      continue;
    }
    if (source[index] === '$') {
      const tag = /^\$[A-Za-z0-9_]*\$/.exec(source.slice(index));
      if (tag) {
        const close = source.indexOf(tag[0], index + tag[0].length);
        index = close === -1 ? source.length : close + tag[0].length;
        out += ' ';
        continue;
      }
    }
    out += source[index];
    index += 1;
  }
  return out;
}

function loadMigrations(): string {
  const dir = join(process.cwd(), 'supabase', 'migrations');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(join(dir, name), 'utf8'))
    .join('\n');
}

function evaluateMigrations(source: string): SchemaAccess {
  const schema: SchemaAccess = {
    tables: { scan_usage: blankTable(), scan_receipt_charge: blankTable() },
    functions: {},
    columnGrants: [],
    issues: [],
  };
  const sql = stripSql(source);

  const table = (name: string): TableAccess | null => {
    if (!(QUOTA_TABLES as readonly string[]).includes(name)) return null;
    return schema.tables[name as QuotaTable];
  };

  const seedClientDefaults = (access: TableAccess): void => {
    for (const role of ['anon', 'authenticated', 'service_role'] as const) {
      for (const privilege of TABLE_PRIVILEGES) access.privileges[role].add(privilege);
    }
  };

  const changeTable = (
    name: string,
    privilegeText: string,
    roleText: string,
    mode: 'grant' | 'revoke',
  ): void => {
    const access = table(name);
    if (!access?.exists) {
      schema.issues.push(`${mode} sobre ${name} antes de crearla`);
      return;
    }
    const grantAll = isAll(privilegeText);
    const privileges = grantAll ? [...TABLE_PRIVILEGES] : privilegesOf(privilegeText);
    for (const role of rolesOf(roleText)) {
      if (!isTrackedRole(role)) {
        schema.issues.push(`${mode} ${name} hacia ${role}`);
        continue;
      }
      if (mode === 'revoke' && grantAll) {
        access.privileges[role].clear();
        continue;
      }
      for (const privilege of privileges) {
        if (mode === 'grant') access.privileges[role].add(privilege);
        else access.privileges[role].delete(privilege);
      }
    }
  };

  const changeFunction = (signature: string, roleText: string, mode: 'grant' | 'revoke'): void => {
    const fn = schema.functions[normalizeSignature(signature)];
    if (!fn) {
      schema.issues.push(`${mode} execute de firma desconocida (${signature})`);
      return;
    }
    for (const role of rolesOf(roleText)) {
      if (!isTrackedRole(role)) {
        schema.issues.push(`${mode} execute hacia ${role}`);
        continue;
      }
      fn.execute[role] = mode === 'grant';
    }
  };

  const patterns: Pattern[] = [
    {
      re: /\bcreate\s+table\s+public\.(scan_usage|scan_receipt_charge)\b/gi,
      apply: (match) => {
        const access = table(match[1] ?? '');
        if (!access) return;
        if (access.exists) schema.issues.push(`tabla duplicada ${match[1]}`);
        access.exists = true;
        seedClientDefaults(access);
      },
    },
    {
      re: /\balter\s+table\s+public\.(scan_usage|scan_receipt_charge)\s+enable\s+row\s+level\s+security\b/gi,
      apply: (match) => {
        const access = table(match[1] ?? '');
        if (!access?.exists) {
          schema.issues.push(`RLS antes de crear ${match[1]}`);
          return;
        }
        access.rls = true;
      },
    },
    {
      re: /\b(grant|revoke)\s+(all(?:\s+privileges)?|[\w\s,]+?)\s+on\s+(?:table\s+)?public\.(scan_usage|scan_receipt_charge)\s+(?:to|from)\s+([\w\s,]+?)\s*;/gi,
      apply: (match) => {
        const mode = (match[1] ?? '').toLowerCase() === 'grant' ? 'grant' : 'revoke';
        changeTable(match[3] ?? '', match[2] ?? '', match[4] ?? '', mode);
      },
    },
    {
      re: /\b(grant|revoke)\s+(all(?:\s+privileges)?|[\w\s,]+?)\s+on\s+all\s+tables\s+in\s+schema\s+public\s+(?:to|from)\s+([\w\s,]+?)\s*;/gi,
      apply: (match) => {
        const mode = (match[1] ?? '').toLowerCase() === 'grant' ? 'grant' : 'revoke';
        for (const name of QUOTA_TABLES) {
          if (schema.tables[name].exists) changeTable(name, match[2] ?? '', match[3] ?? '', mode);
        }
      },
    },
    {
      re: /\bgrant\s+[\w\s,]+?\([^)]*\)\s+on\s+(?:table\s+)?public\.(scan_usage|scan_receipt_charge)\s+to\s+([\w\s,]+?)\s*;/gi,
      apply: (match) => {
        for (const role of rolesOf(match[2])) {
          if (role === 'anon' || role === 'authenticated' || role === 'public') {
            schema.columnGrants.push(`${match[1]}:${role}`);
          }
        }
      },
    },
    {
      re: /\bcreate\s+policy\s+(\w+)\s+on\s+public\.(scan_usage|scan_receipt_charge)\s+for\s+(\w+)(?:\s+to\s+([\w\s,]+?))?(?=\s+using\b|\s+with\b|\s*;)/gi,
      apply: (match) => {
        const access = table(match[2] ?? '');
        if (!access?.exists) {
          schema.issues.push(`politica antes de crear ${match[2]}`);
          return;
        }
        access.policies.push({
          name: (match[1] ?? '').toLowerCase(),
          command: (match[3] ?? '').toLowerCase(),
          roles: rolesOf(match[4]),
        });
      },
    },
    {
      re: /\bcreate\s+(?:or\s+replace\s+)?function\s+public\.increment_scan_usage\s*\(([^)]*)\)/gi,
      apply: (match) => {
        const signature = normalizeSignature(match[1] ?? '');
        if (schema.functions[signature]) schema.issues.push(`funcion duplicada ${signature}`);
        schema.functions[signature] = {
          execute: { anon: true, authenticated: true, public: true, service_role: true },
        };
      },
    },
    {
      re: /\b(grant|revoke)\s+(?:all(?:\s+privileges)?|execute)\s+on\s+function\s+public\.increment_scan_usage\s*\(([^)]*)\)\s+(?:to|from)\s+([\w\s,]+?)\s*;/gi,
      apply: (match) => {
        const mode = (match[1] ?? '').toLowerCase() === 'grant' ? 'grant' : 'revoke';
        changeFunction(match[2] ?? '', match[3] ?? '', mode);
      },
    },
  ];

  let cursor = 0;
  while (cursor < sql.length) {
    let earliest: { match: RegExpExecArray; apply: Pattern['apply'] } | null = null;
    for (const pattern of patterns) {
      pattern.re.lastIndex = cursor;
      const match = pattern.re.exec(sql);
      if (!match) continue;
      if (!earliest || match.index < earliest.match.index)
        earliest = { match, apply: pattern.apply };
    }
    if (!earliest) break;
    earliest.apply(earliest.match);
    const next = earliest.match.index + earliest.match[0].length;
    if (next <= cursor) break;
    cursor = next;
  }

  return schema;
}

function heldPrivileges(table: TableAccess, role: ClientRole): string[] {
  const names = new Set<string>(table.privileges[role]);
  if (role !== 'public') {
    for (const privilege of table.privileges.public) names.add(privilege);
  }
  return [...names].sort();
}

function canExecute(fn: FunctionAccess, role: TrackedRole): boolean {
  return fn.execute[role] || (role !== 'public' && fn.execute.public);
}

function clientFindings(schema: SchemaAccess): string[] {
  const findings: string[] = [];
  for (const name of QUOTA_TABLES) {
    const access = schema.tables[name];
    if (!access.exists) findings.push(`${name}:no-existe`);
    if (!access.rls) findings.push(`${name}:sin-rls`);
    for (const role of CLIENT_ROLES) {
      for (const privilege of heldPrivileges(access, role)) {
        findings.push(`${name}:${role}:${privilege}`);
      }
      for (const policy of access.policies) {
        if (policy.roles.includes(role)) findings.push(`${name}:politica:${policy.name}:${role}`);
      }
    }
  }
  for (const [signature, fn] of Object.entries(schema.functions)) {
    for (const role of CLIENT_ROLES) {
      if (canExecute(fn, role)) findings.push(`increment_scan_usage(${signature}):${role}:execute`);
    }
  }
  for (const grant of schema.columnGrants) findings.push(`columna:${grant}`);
  return findings;
}

describe('H7 privilegios efectivos de scan_usage', () => {
  const migrations = loadMigrations();
  const schema = evaluateMigrations(migrations);

  it('lee las migraciones que definen la cuota', () => {
    expect(migrations).toContain('create table public.scan_usage');
    expect(migrations).toContain('create table public.scan_receipt_charge');
  });

  it('niega anon, authenticated y public en el esquema efectivo', () => {
    expect(schema.issues).toEqual([]);
    expect(clientFindings(schema)).toEqual([]);
  });

  it('deja scan_usage solo con politicas de service_role y RLS activo', () => {
    expect(schema.tables.scan_usage.rls).toBe(true);
    expect(schema.tables.scan_usage.policies.map((policy) => policy.command)).toEqual([
      'select',
      'insert',
      'update',
      'delete',
    ]);
    expect(schema.tables.scan_usage.policies.every((policy) => policy.roles.length === 1)).toBe(
      true,
    );
    expect(
      schema.tables.scan_usage.policies.every((policy) => policy.roles[0] === 'service_role'),
    ).toBe(true);
    expect(schema.tables.scan_receipt_charge.rls).toBe(true);
    expect(schema.tables.scan_receipt_charge.policies.map((policy) => policy.roles[0])).toEqual([
      'service_role',
    ]);
  });

  it('conserva el acceso de service_role que usa la Edge Function', () => {
    for (const privilege of ['select', 'insert', 'update']) {
      expect(schema.tables.scan_usage.privileges.service_role.has(privilege)).toBe(true);
    }
    expect(schema.tables.scan_receipt_charge.privileges.service_role.has('select')).toBe(true);
    expect(schema.tables.scan_receipt_charge.privileges.service_role.has('insert')).toBe(true);
    expect(schema.tables.scan_receipt_charge.privileges.service_role.has('delete')).toBe(true);
    const signatures = Object.keys(schema.functions).sort();
    expect(signatures).toEqual(['date,integer,uuid', 'date,integer,uuid,uuid']);
    for (const signature of signatures) {
      const fn = schema.functions[signature];
      expect(fn).toBeDefined();
      if (!fn) continue;
      expect(canExecute(fn, 'service_role')).toBe(true);
      for (const role of CLIENT_ROLES) expect(canExecute(fn, role)).toBe(false);
    }
  });

  it('exige que increment_scan_usage sea security invoker', () => {
    const headers = migrations.match(
      /create function public\.increment_scan_usage\([\s\S]*?\$\$/gi,
    );
    expect(headers).toHaveLength(2);
    for (const header of headers ?? []) {
      expect(header.toLowerCase()).toContain('security invoker');
      expect(header.toLowerCase()).not.toContain('security definer');
    }
  });

  it('detecta un grant posterior a authenticated', () => {
    const leaked = evaluateMigrations(
      `${migrations}\ngrant select on public.scan_usage to authenticated;`,
    );
    expect(clientFindings(leaked)).toContain('scan_usage:authenticated:select');
  });

  it('detecta un privilegio concedido solo a public', () => {
    const leaked = evaluateMigrations(
      `${migrations}\ngrant update on public.scan_usage to public;`,
    );
    const findings = clientFindings(leaked);
    expect(findings).toContain('scan_usage:public:update');
    expect(findings).toContain('scan_usage:authenticated:update');
    expect(findings).toContain('scan_usage:anon:update');
  });

  it('falla si se quita el revoke de scan_usage', () => {
    const withoutRevoke = migrations.replace(
      /revoke all on public\.scan_usage from public, anon, authenticated;/i,
      '',
    );
    expect(clientFindings(evaluateMigrations(withoutRevoke))).toEqual(
      expect.arrayContaining([
        'scan_usage:authenticated:select',
        'scan_usage:authenticated:insert',
        'scan_usage:authenticated:update',
        'scan_usage:authenticated:delete',
        'scan_usage:anon:select',
      ]),
    );
  });

  it('interpreta grant y revoke parciales sobre service_role', () => {
    const synthetic = evaluateMigrations(`
      create table public.scan_usage (id int);
      revoke all on public.scan_usage from public, anon, authenticated, service_role;
      grant select, insert, update on public.scan_usage to service_role;
      alter table public.scan_usage enable row level security;
      create policy own_select on public.scan_usage for select to service_role using (true);
    `);
    expect(synthetic.issues).toEqual([]);
    expect(clientFindings(synthetic).filter((item) => item.startsWith('scan_usage'))).toEqual([]);
    expect(synthetic.tables.scan_usage.privileges.service_role.has('select')).toBe(true);
    expect(synthetic.tables.scan_usage.privileges.service_role.has('delete')).toBe(false);
  });

  it('exige el revoke de execute de ambas firmas', () => {
    const synthetic = evaluateMigrations(`
      create function public.increment_scan_usage(day date, "limit" integer, p_user_id uuid)
      returns boolean language sql security invoker as $$ select true $$;
      revoke execute on function public.increment_scan_usage(date, integer, uuid)
        from public, anon, authenticated;
      grant execute on function public.increment_scan_usage(date, integer, uuid) to service_role;
    `);
    expect(synthetic.issues).toEqual([]);
    const fn = synthetic.functions['date,integer,uuid'];
    expect(fn).toBeDefined();
    if (!fn) return;
    expect(canExecute(fn, 'service_role')).toBe(true);
    expect(canExecute(fn, 'anon')).toBe(false);
    expect(canExecute(fn, 'authenticated')).toBe(false);
    expect(canExecute(fn, 'public')).toBe(false);
  });

  it('detecta una politica de authenticated y un grant de columna', () => {
    const leaked = evaluateMigrations(`
      ${migrations}
      create policy leak on public.scan_usage for select to authenticated using (true);
      grant select (user_id) on public.scan_usage to anon;
    `);
    const findings = clientFindings(leaked);
    expect(findings).toContain('scan_usage:politica:leak:authenticated');
    expect(findings).toContain('columna:scan_usage:anon');
  });

  it('enlaza la comprobacion en vivo y el fallo de H5 en audit.ps1', () => {
    const audit = readFileSync(join(process.cwd(), 'e2e', 'security', 'audit.ps1'), 'utf8');
    const live = readFileSync(
      join(process.cwd(), 'supabase', 'tests', 'scan-usage-privileges.sql'),
      'utf8',
    );
    expect(audit).toContain('supabase\\tests\\scan-usage-privileges.sql');
    expect(audit).toContain('H5 FAIL');
    expect(audit).toContain('H7 live: FAIL');
    expect(audit).toContain('H7 live: PASS');
    expect(audit).toContain('H7 estatico:');
    for (const token of [
      'SELECT',
      'INSERT',
      'UPDATE',
      'DELETE',
      'TRUNCATE',
      'anon',
      'authenticated',
      'H7 PASS',
      'H7 FAIL',
      'increment_scan_usage',
      'scan_receipt_charge',
    ]) {
      expect(live).toContain(token);
    }
  });
});
