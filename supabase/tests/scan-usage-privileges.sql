-- H7: anon, authenticated y PUBLIC no tienen acceso directo a las tablas
-- de cuota ni EXECUTE en increment_scan_usage.
--
-- Ejecutar desde la raiz del repo, con las migraciones ya aplicadas:
--   docker exec -i <contenedor supabase_db> psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/scan-usage-privileges.sql
--
-- audit.ps1 -Live hace lo mismo. Codigo 0 y la linea "H7 PASS" = correcto.
-- Cualquier "H7 FAIL" o error de psql = hallazgo. No imprime secretos.

\echo '=== H7 catalogo: privilegios efectivos de scan_usage ==='

create or replace function pg_temp.h7_assert_catalog()
returns void
language plpgsql
set search_path = ''
as $cat$
declare
  role_name text;
  priv text;
  privs text[] := array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
  rel text;
begin
  begin
    perform pg_catalog.has_table_privilege('anon', 'public.scan_usage', 'MAINTAIN');
    privs := privs || array['MAINTAIN'];
  exception
    when invalid_parameter_value then
      null;
  end;

  if pg_catalog.pg_has_role('anon', 'service_role', 'MEMBER')
     or pg_catalog.pg_has_role('anon', 'service_role', 'SET')
     or pg_catalog.pg_has_role('authenticated', 'service_role', 'MEMBER')
     or pg_catalog.pg_has_role('authenticated', 'service_role', 'SET') then
    raise exception 'H7 FAIL: anon o authenticated puede asumir service_role';
  end if;

  foreach rel in array array['scan_usage', 'scan_receipt_charge'] loop
    if not exists (
      select 1
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = rel and c.relrowsecurity
    ) then
      raise exception 'H7 FAIL: public.% no tiene RLS', rel;
    end if;

    if exists (
      select 1
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      join pg_catalog.pg_roles r on r.oid = c.relowner
      where n.nspname = 'public'
        and c.relname = rel
        and r.rolname in ('anon', 'authenticated')
    ) then
      raise exception 'H7 FAIL: public.% pertenece a un rol cliente', rel;
    end if;
  end loop;

  foreach role_name in array array['anon', 'authenticated'] loop
    foreach rel in array array['public.scan_usage', 'public.scan_receipt_charge'] loop
      foreach priv in array privs loop
        if pg_catalog.has_table_privilege(role_name, rel, priv) then
          raise exception 'H7 FAIL: % tiene % sobre %', role_name, priv, rel;
        end if;
      end loop;
    end loop;

    if pg_catalog.has_function_privilege(
         role_name, 'public.increment_scan_usage(date,integer,uuid)', 'EXECUTE')
       or pg_catalog.has_function_privilege(
         role_name, 'public.increment_scan_usage(date,integer,uuid,uuid)', 'EXECUTE') then
      raise exception 'H7 FAIL: % puede ejecutar increment_scan_usage', role_name;
    end if;
  end loop;

  if not pg_catalog.has_table_privilege('service_role', 'public.scan_usage', 'SELECT')
     or not pg_catalog.has_table_privilege('service_role', 'public.scan_usage', 'INSERT')
     or not pg_catalog.has_table_privilege('service_role', 'public.scan_usage', 'UPDATE')
     or not pg_catalog.has_function_privilege(
          'service_role', 'public.increment_scan_usage(date,integer,uuid)', 'EXECUTE')
     or not pg_catalog.has_function_privilege(
          'service_role', 'public.increment_scan_usage(date,integer,uuid,uuid)', 'EXECUTE')
     or not pg_catalog.has_table_privilege('service_role', 'public.scan_receipt_charge', 'SELECT')
     or not pg_catalog.has_table_privilege('service_role', 'public.scan_receipt_charge', 'INSERT')
     or not pg_catalog.has_table_privilege('service_role', 'public.scan_receipt_charge', 'DELETE') then
    raise exception 'H7 FAIL: service_role perdio el acceso que usa la Edge Function';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename in ('scan_usage', 'scan_receipt_charge')
      and (
        'anon'::name = any (roles)
        or 'authenticated'::name = any (roles)
        or 'public'::name = any (roles)
      )
  ) then
    raise exception 'H7 FAIL: hay una politica para anon, authenticated o public';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join lateral pg_catalog.aclexplode(c.relacl) a
    where n.nspname = 'public'
      and c.relname in ('scan_usage', 'scan_receipt_charge')
      and a.grantee = 0
  ) then
    raise exception 'H7 FAIL: PUBLIC tiene privilegios de tabla';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_attribute a
    join pg_catalog.pg_class c on c.oid = a.attrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join lateral pg_catalog.aclexplode(a.attacl) x
    where n.nspname = 'public'
      and c.relname in ('scan_usage', 'scan_receipt_charge')
      and a.attnum > 0
      and not a.attisdropped
      and (
        x.grantee = 0
        or x.grantee = (select oid from pg_catalog.pg_roles where rolname = 'anon')
        or x.grantee = (select oid from pg_catalog.pg_roles where rolname = 'authenticated')
      )
  ) then
    raise exception 'H7 FAIL: hay privilegios de columna para anon, authenticated o PUBLIC';
  end if;

  raise notice 'ok: catalogo H7 sin acceso de anon, authenticated ni PUBLIC';
end
$cat$;

select pg_temp.h7_assert_catalog();

\echo '=== H7 conducta: SELECT/INSERT/UPDATE/DELETE/TRUNCATE y EXECUTE como cliente ==='
-- La funcion de sonda vive solo en esta transaccion. ROLLBACK la elimina.
begin;

create function public.h7_scan_usage_must_deny()
returns void
language plpgsql
security invoker
set search_path = ''
as $deny$
declare
  rel text;
  probe text;
begin
  if current_user not in ('anon', 'authenticated') then
    raise exception 'H7 FAIL: la sonda no corre como cliente (current_user=%)', current_user;
  end if;

  foreach rel in array array['public.scan_usage', 'public.scan_receipt_charge'] loop
    foreach probe in array array[
      pg_catalog.format('select 1 from %s where false', rel),
      pg_catalog.format('insert into %s select * from %s where false', rel, rel),
      pg_catalog.format('update %s set user_id = user_id where false', rel),
      pg_catalog.format('delete from %s where false', rel),
      pg_catalog.format('truncate table %s', rel)
    ] loop
      begin
        execute probe;
        raise exception 'H7 FAIL: % pudo ejecutar %', current_user, probe;
      exception
        when insufficient_privilege then
          raise notice 'ok: % denegado [%]', current_user, probe;
      end;
    end loop;
  end loop;

  begin
    perform public.increment_scan_usage(
      '2000-01-01'::date,
      1,
      '00000000-0000-0000-0000-000000000000'::uuid
    );
    raise exception 'H7 FAIL: % pudo ejecutar increment_scan_usage/3', current_user;
  exception
    when insufficient_privilege then
      raise notice 'ok: % execute increment_scan_usage/3 denegado', current_user;
  end;

  begin
    perform public.increment_scan_usage(
      '2000-01-01'::date,
      1,
      '00000000-0000-0000-0000-000000000000'::uuid,
      '00000000-0000-0000-0000-000000000000'::uuid
    );
    raise exception 'H7 FAIL: % pudo ejecutar increment_scan_usage/4', current_user;
  exception
    when insufficient_privilege then
      raise notice 'ok: % execute increment_scan_usage/4 denegado', current_user;
  end;
end
$deny$;

revoke all on function public.h7_scan_usage_must_deny() from public;
grant execute on function public.h7_scan_usage_must_deny() to anon, authenticated;

set role authenticated;
select public.h7_scan_usage_must_deny();
set role anon;
select public.h7_scan_usage_must_deny();
reset role;
rollback;

select pg_temp.h7_assert_catalog();

\echo 'H7 PASS: anon y authenticated no tienen acceso directo a scan_usage ni a scan_receipt_charge'
