# Cierre H5 y H7 — procedimiento para Williams

Ejecutar en la raíz del repo `bolsillo`, rama con este cambio, contra `main`. El script no imprime claves: solo archivo:línea, y de cada JWT el `iss`, el `ref`, el `role` y el `exp`.

No pegar la clave en el chat, en el PR, en capturas ni en este archivo. No usar la clave `service_role` ni una clave secret.

## Requisitos comunes

- Windows PowerShell 5.1 (el script es ASCII y no usa `&&`).
- Node.js 24 y npm, los mismos que CI (`.github/workflows/ci.yml`).
- Repo clonado y dependencias instaladas desde la raíz:

```powershell
Set-Location C:\ruta\bolsillo
npm ci
```

## H5 — `audit.ps1 -Rebuild`

Comprueba que el bundle de iOS y el de Android llevan la clave **anon** (pública por diseño) del proyecto Supabase real, y ninguna clave de servicio ni `sk-ant`.

### Prerrequisitos

- Los requisitos comunes.
- En el dashboard de Supabase del proyecto real: Project Settings → API. Copiar la clave **anon / public**. No copiar `service_role` ni secret.
- URL del proyecto: `https://<project-ref>.supabase.co`. `<project-ref>` es el subdominio, el mismo valor que el script imprimirá como `ref`.
- La clave del stack local (`supabase status`) no cierra H5: el informe original ya la vio y es `role=anon`.

### Variables

Definirlas en la misma ventana de PowerShell, antes del build. No hace falta editar `.env`. Si `.env` existe, estas variables de la sesión tienen prioridad (Expo no las pisa). `.env` está en `.gitignore`; no se commitea.

| Variable                        | Valor                                         |
| ------------------------------- | --------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`      | `https://<project-ref>.supabase.co`           |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | clave anon/public del dashboard, sin comillas |

No hace falta ningún otro secreto. No exportar `SUPABASE_SERVICE_ROLE_KEY` para este paso.

### Comando

```powershell
Set-Location C:\ruta\bolsillo
$env:EXPO_PUBLIC_SUPABASE_URL = 'https://<project-ref>.supabase.co'
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY = '<anon-key-publica>'
powershell -NoProfile -ExecutionPolicy Bypass -File .\e2e\security\audit.ps1 -Rebuild
Write-Host ("exit=" + $LASTEXITCODE)
```

Sustituir los dos placeholders. El proceso hijo hereda las variables. `npm run build` (typecheck + `expo export` de ios y android) puede tardar.

### PASS

Todos estos a la vez:

- `exit=0`
- Una línea `H5 PASS: ios y android incluyen un JWT role=anon...`
- Por cada JWT: `role=anon` y `OK (anon, publica por diseno)`
- `service_role` en `dist/`: 0 coincidencias
- `sk-ant` en `dist/`: 0 coincidencias
- Ninguna línea `BLOQUEANTE` ni `H5 FAIL`
- Comprobación manual: el `ref` impreso es el `<project-ref>` del proyecto real. Si sale otro ref, o `-`, el cierre de H5 no vale aunque el exit sea 0

### FAIL

Cualquiera de estos:

- `exit=1`
- `H5 FAIL` (build distinto de 0, o falta el JWT anon en ios o en android)
- `role` distinto de `anon`, o la palabra `BLOQUEANTE`
- Alguna coincidencia de `service_role` o `sk-ant` en `dist/`
- `ref` que no es el del proyecto real

Un FAIL con `role=service_role` significa que en `EXPO_PUBLIC_SUPABASE_ANON_KEY` se pegó la clave de servicio. Hay que borrarla de la sesión y repetir con la clave anon. No se debilita el script para que pase.

## H7 — `audit.ps1 -Live`

Comprueba en Postgres local que `anon` y `authenticated` no pueden `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER` ni `MAINTAIN` (este último solo si la versión de Postgres lo tiene) sobre `public.scan_usage` y `public.scan_receipt_charge`, que no hay privilegios de columna ni políticas para esos roles ni para `PUBLIC`, y que no pueden ejecutar `increment_scan_usage` (las dos firmas). También intenta esas operaciones y exige el error `42501`.

La prueba estática equivalente corre en CI (`npm test`, archivo `__tests__/security/scan-usage-privileges.test.ts`). No sustituye a `-Live`.

### Prerrequisitos

- Docker en marcha.
- Supabase CLI (`supabase`) en el PATH.
- Desde la raíz del repo, un solo contenedor cuyo nombre contiene `supabase_db` (el habitual es `supabase_db_bolsillo`):

```powershell
Set-Location C:\ruta\bolsillo
supabase start
docker ps --filter "name=supabase_db" --format "{{.Names}}"
```

`supabase start` aplica las migraciones. Si una ejecución antigua de `supabase/tests/rls-two-users.sql` se interrumpió a mitad del bloque de `scan_usage`, ese script (versión anterior) podía dejar grants colgados. Para descartarlo:

```powershell
supabase db reset
```

`supabase db reset` borra los datos del Postgres local. No toca el proyecto alojado en Supabase.

No hace falta la clave anon ni ninguna variable de entorno.

### Comando

```powershell
Set-Location C:\ruta\bolsillo
powershell -NoProfile -ExecutionPolicy Bypass -File .\e2e\security\audit.ps1 -Live
Write-Host ("exit=" + $LASTEXITCODE)
```

Equivalente directo, si se quiere ver solo el SQL (`<contenedor>` es el nombre que imprimió `docker ps`):

```powershell
cmd.exe /d /c "docker exec -i <contenedor> psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < supabase\tests\scan-usage-privileges.sql"
Write-Host ("exit=" + $LASTEXITCODE)
```

### PASS

Todos estos a la vez:

- `exit=0`
- `H7 estatico: PASS`
- `H7 live: PASS`
- El SQL imprime `H7 PASS: anon y authenticated no tienen acceso directo a scan_usage ni a scan_receipt_charge`
- Avisos `ok:` de denegación para `authenticated` y para `anon` (SELECT, INSERT, UPDATE, DELETE, TRUNCATE y las dos funciones)
- Ninguna línea `H7 FAIL`

### FAIL

Cualquiera de estos:

- `exit=1`
- `H7 estatico: FAIL` (un grant o una política de cliente en las migraciones)
- `H7 live: FAIL`, también si no hay exactamente un contenedor `supabase_db` (cero o varios). Con `-Live` eso no se omite
- Cualquier `H7 FAIL:` de psql, o un error de psql antes del `H7 PASS`
- Un `ok:` que falte para `anon` o para `authenticated`

## Las dos pruebas en una sola pasada

Opcional. El exit es 0 solo si H5 y H7 pasan. Conviene anotar por separado las líneas `H5 PASS` y `H7 PASS`.

```powershell
Set-Location C:\ruta\bolsillo
$env:EXPO_PUBLIC_SUPABASE_URL = 'https://<project-ref>.supabase.co'
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY = '<anon-key-publica>'
powershell -NoProfile -ExecutionPolicy Bypass -File .\e2e\security\audit.ps1 -Rebuild -Live
Write-Host ("exit=" + $LASTEXITCODE)
```

## Qué ya queda cubierto sin la máquina de Williams

`npm test` evalúa las migraciones en orden. Parte del privilegio total que Supabase concede por defecto a `anon`, `authenticated` y `service_role` en una tabla nueva, y de `EXECUTE` a `PUBLIC` en una función nueva. Si falta el `REVOKE`, o si una política o un grant de columna abre `scan_usage` al cliente, el test falla. `audit.ps1` sin switches sigue haciendo el mismo control estático e imprime `H7 estatico: PASS` o `FAIL`.
