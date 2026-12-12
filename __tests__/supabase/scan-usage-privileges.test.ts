import fs from 'node:fs';
import path from 'node:path';

import { TERMS_VERSION_PATTERN } from '@/features/account/service/terms-consent';

const migrationsDir = path.resolve(__dirname, '../../supabase/migrations');

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--.*$/gm, ' ');
}

function migrationSql(): string {
  return fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => stripComments(fs.readFileSync(path.join(migrationsDir, file), 'utf8')))
    .join('\n');
}

const PRIVILEGE = String.raw`(?:all|select|insert|update|delete|truncate|references|trigger)`;

function tableGrants(sql: string, table: string): { privileges: string[]; roles: string[] }[] {
  const pattern = new RegExp(
    String.raw`\bgrant\s+(${PRIVILEGE}(?:\s*,\s*${PRIVILEGE})*)\s+on\s+(?:table\s+)?(?:public\.)?${table}\b\s+to\s+([^;]+)`,
    'gi',
  );
  return [...sql.matchAll(pattern)].map((match) => ({
    privileges: match[1].toLowerCase().split(/\s*,\s*/),
    roles: match[2]
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .split(/\s*,\s*/),
  }));
}

function policies(sql: string, table: string): string[] {
  const pattern = new RegExp(
    String.raw`create\s+policy\s+\w+\s+on\s+(?:public\.)?${table}\b[^;]*`,
    'gi',
  );
  return [...sql.matchAll(pattern)].map((match) => match[0].replace(/\s+/g, ' ').trim());
}

describe('scan_usage permanece cerrado a anon y authenticated', () => {
  const sql = migrationSql();

  it('revoca la tabla, no la concede a roles de cliente y limita las políticas a service_role', () => {
    expect(sql).toMatch(/alter\s+table\s+public\.scan_usage\s+enable\s+row\s+level\s+security/i);
    expect(sql).toMatch(
      /revoke\s+all\s+on\s+(?:table\s+)?public\.scan_usage\s+from\s+public\s*,\s*anon\s*,\s*authenticated/i,
    );

    const grants = tableGrants(sql, 'scan_usage');
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) {
      expect(grant.roles).toEqual(['service_role']);
    }

    const scanPolicies = policies(sql, 'scan_usage');
    expect(scanPolicies.length).toBeGreaterThan(0);
    for (const policy of scanPolicies) {
      expect(policy).toMatch(/\bto\s+service_role\b/i);
      expect(policy).not.toMatch(/\bto\s+(?:authenticated|anon|public)\b/i);
    }
  });

  it('solo service_role puede ejecutar increment_scan_usage', () => {
    const grants = [
      ...sql.matchAll(
        /grant\s+execute\s+on\s+function\s+public\.increment_scan_usage\([^)]*\)\s+to\s+([^;]+)/gi,
      ),
    ];
    const revokes = [
      ...sql.matchAll(
        /revoke\s+execute\s+on\s+function\s+public\.increment_scan_usage\([^)]*\)\s+from\s+([^;]+)/gi,
      ),
    ];
    expect(grants).toHaveLength(2);
    expect(revokes).toHaveLength(2);
    for (const grant of grants) {
      expect(grant[1].toLowerCase().trim()).toBe('service_role');
    }
    for (const revoke of revokes) {
      const roles = revoke[1]
        .toLowerCase()
        .split(/\s*,\s*/)
        .map((role) => role.trim());
      expect(roles).toEqual(expect.arrayContaining(['public', 'anon', 'authenticated']));
    }
  });

  it('tampoco abre scan_receipt_charge a roles de cliente', () => {
    expect(sql).toMatch(
      /revoke\s+all\s+on\s+(?:table\s+)?public\.scan_receipt_charge\s+from\s+public\s*,\s*anon\s*,\s*authenticated/i,
    );
    for (const grant of tableGrants(sql, 'scan_receipt_charge')) {
      expect(grant.roles).toEqual(['service_role']);
    }
    for (const policy of policies(sql, 'scan_receipt_charge')) {
      expect(policy).toMatch(/\bto\s+service_role\b/i);
      expect(policy).not.toMatch(/\bto\s+(?:authenticated|anon|public)\b/i);
    }
  });
});

describe('terms_consent solo permite insertar y leer lo propio', () => {
  const file = fs.readdirSync(migrationsDir).find((name) => name.endsWith('_terms_consent.sql'));
  if (!file) throw new Error('Falta la migración de terms_consent');
  const sql = stripComments(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));

  it('exige usuario, versión semver y fecha, con unicidad e índice de lectura', () => {
    expect(sql).toMatch(/user_id\s+uuid\s+not\s+null\s+references\s+auth\.users/i);
    expect(sql).toMatch(/terms_version\s+text\s+not\s+null/i);
    expect(sql).toMatch(/accepted_at\s+timestamptz\s+not\s+null/i);
    expect(sql).toMatch(/primary\s+key\s*\(\s*user_id\s*,\s*terms_version\s*\)/i);
    expect(sql).toContain(TERMS_VERSION_PATTERN.source);
    expect(sql).toMatch(/char_length\(terms_version\)\s+between\s+5\s+and\s+32/i);
    expect(sql).toMatch(
      /create\s+index\s+terms_consent_user_accepted_at_idx\s+on\s+public\.terms_consent\s*\(\s*user_id\s*,\s*accepted_at\s+desc\s*\)/i,
    );
    expect(sql).toMatch(/before\s+update\s+on\s+public\.terms_consent/i);
  });

  it('concede select e insert al usuario autenticado y niega update y delete', () => {
    expect(sql).toMatch(/alter\s+table\s+public\.terms_consent\s+enable\s+row\s+level\s+security/i);
    expect(sql).toMatch(
      /revoke\s+all\s+on\s+public\.terms_consent\s+from\s+public\s*,\s*anon\s*,\s*authenticated\s*,\s*service_role/i,
    );

    const grants = tableGrants(sql, 'terms_consent');
    expect(grants).toEqual([{ privileges: ['select', 'insert'], roles: ['authenticated'] }]);

    const consentPolicies = policies(sql, 'terms_consent');
    expect(consentPolicies).toHaveLength(2);
    expect(
      consentPolicies.some((policy) => /for\s+select\s+to\s+authenticated/i.test(policy)),
    ).toBe(true);
    expect(
      consentPolicies.some((policy) => /for\s+insert\s+to\s+authenticated/i.test(policy)),
    ).toBe(true);
    for (const policy of consentPolicies) {
      expect(policy).toMatch(/\(select\s+auth\.uid\(\)\)/i);
      expect(policy).not.toMatch(/\bfor\s+(?:update|delete|all)\b/i);
      expect(policy).not.toMatch(/\bto\s+(?:anon|public|service_role)\b/i);
    }
  });
});
