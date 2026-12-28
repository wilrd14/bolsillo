# Auditoria de seguridad y privacidad de Bolsillo (T-031).
# Compatible con Windows PowerShell 5.1 (solo ASCII, sin &&). Solo lee; no modifica codigo.
# Uso:  powershell -NoProfile -ExecutionPolicy Bypass -File e2e\security\audit.ps1 [-Rebuild] [-Live]
#   -Rebuild  ejecuta `npm run build` y exige un JWT role=anon en los bundles ios y android (H5).
#             No imprime la clave. Confirme iss y ref en la salida (ver RUNBOOK-H5-H7.md).
#   -Live     ejecuta supabase/tests/scan-usage-privileges.sql en el Postgres local (H7).
#             Sin exactamente un contenedor supabase_db, -Live falla: no se omite.
# Salida: codigo 0 sin hallazgos bloqueantes; 1 si hay secretos, H5 o H7 no pasan.
# Procedimiento: e2e/security/RUNBOOK-H5-H7.md
param([switch]$Rebuild, [switch]$Live)
$ErrorActionPreference = 'Continue'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root
$blocking = 0
$jwt = 'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.'
$patterns = [ordered]@{ 'service_role' = 'service_role'; 'sk-ant' = 'sk-ant'; 'JWT' = $jwt }

function Section($t) { Write-Host ''; Write-Host "=== $t ===" }
function Rel($p) { $p.Substring($root.Length + 1).Replace('\', '/') }

# Devuelve "archivo:linea" de las coincidencias (nunca el texto, para no filtrar secretos en la salida).
function Find-InFiles($files, $pattern) {
    $hits = @()
    foreach ($f in $files) {
        $text = [System.Text.Encoding]::GetEncoding(28591).GetString([System.IO.File]::ReadAllBytes($f.FullName))
        if ($text -notmatch $pattern) { continue }
        $n = 0
        foreach ($line in ($text -split "`n")) {
            $n++
            if ($line -match $pattern) { $hits += ('{0}:{1}' -f (Rel $f.FullName), $n) }
        }
        if (-not ($hits | Where-Object { $_ -like ((Rel $f.FullName) + ':*') })) { $hits += (Rel $f.FullName) }
    }
    return $hits
}

Write-Host 'Bolsillo - auditoria de seguridad y privacidad'
Write-Host ('Fecha: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  Raiz: ' + $root)

# 1. Secretos en codigo fuente ---------------------------------------------------------------
Section '1. Secretos en src/, app/ y supabase/functions (sin pruebas)'
$srcFiles = @('src', 'app', 'supabase\functions') | ForEach-Object { Get-ChildItem -Path (Join-Path $root $_) -Recurse -File -ErrorAction SilentlyContinue } |
    Where-Object { $_.Extension -in '.ts', '.tsx', '.js', '.json' -and $_.Name -notmatch '\.test\.' }
Write-Host ('Archivos escaneados: ' + @($srcFiles).Count)
foreach ($k in $patterns.Keys) {
    $h = @(Find-InFiles $srcFiles $patterns[$k])
    Write-Host ("  {0,-13} coincidencias: {1}" -f $k, $h.Count)
    $h | ForEach-Object { Write-Host "      $_" }
    # Excepcion documentada: delete-account lee SUPABASE_SERVICE_ROLE_KEY del entorno de Deno (nunca va en la app).
    $real = @($h | Where-Object { $_ -notlike 'supabase/functions/*' })
    if ($real.Count -gt 0) { $blocking++ }
    if ($k -ne 'service_role' -and $h.Count -gt 0) { $blocking++ }
}

# 2. Bundle ----------------------------------------------------------------------------------
Section '2. Bundle exportado (dist/)'
if ($Rebuild) {
    Write-Host 'Ejecutando npm run build ...'
    & npm run build 2>&1 | Select-Object -Last 8 | ForEach-Object { Write-Host "  $_" }
    Write-Host ('  npm run build exit code: ' + $LASTEXITCODE)
    if ($LASTEXITCODE -ne 0) {
        Write-Host '  H5 FAIL: npm run build no termino en 0'
        $blocking++
    }
}
$dist = Join-Path $root 'dist'
if (-not (Test-Path $dist)) {
    Write-Host '  dist/ no existe: ejecute con -Rebuild. Hallazgo bloqueante (no se pudo verificar el bundle).'
    $blocking++
} else {
    $df = @(Get-ChildItem -Path $dist -Recurse -File)
    $newest = ($df | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime
    Write-Host ('  dist/ generado: ' + $newest.ToString('yyyy-MM-dd HH:mm:ss') + ' ; archivos: ' + $df.Count + ' ; bytes: ' + ($df | Measure-Object Length -Sum).Sum)
    $df | Where-Object { $_.Extension -in '.hbc', '.js' } | ForEach-Object { Write-Host ('  bundle: ' + (Rel $_.FullName) + ' (' + $_.Length + ' bytes)') }
    foreach ($k in 'service_role', 'sk-ant') {
        $h = @(Find-InFiles $df $patterns[$k])
        Write-Host ("  {0,-13} coincidencias en dist/: {1}" -f $k, $h.Count)
        $h | ForEach-Object { Write-Host "      $_" }
        if ($h.Count -gt 0) { $blocking++ }
    }
    # JWT: se decodifica solo el payload (claims) y se acepta unicamente role=anon (clave publica por diseno).
    # ref identifica el proyecto; no es un secreto. Nunca se imprime el token.
    $h5Ios = $false
    $h5Android = $false
    foreach ($f in ($df | Where-Object { $_.Extension -in '.hbc', '.js' })) {
        $text = [System.Text.Encoding]::GetEncoding(28591).GetString([System.IO.File]::ReadAllBytes($f.FullName))
        $relPath = Rel $f.FullName
        foreach ($m in [regex]::Matches($text, 'eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.')) {
            $b = $m.Groups[1].Value.Replace('-', '+').Replace('_', '/')
            while ($b.Length % 4) { $b += '=' }
            $claims = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) | ConvertFrom-Json
            if ($claims.role -eq 'anon') {
                $verdict = 'OK (anon, publica por diseno)'
                if ($relPath -match '(^|/)ios/') { $h5Ios = $true }
                if ($relPath -match '(^|/)android/') { $h5Android = $true }
            } else {
                $verdict = 'BLOQUEANTE'
                $blocking++
            }
            $refClaim = if ($claims.ref) { [string]$claims.ref } else { '-' }
            Write-Host ("  JWT en {0}: iss={1} ref={2} role={3} exp={4} -> {5}" -f $relPath, $claims.iss, $refClaim, $claims.role, $claims.exp, $verdict)
        }
    }
    if ($Rebuild) {
        if (-not $h5Ios -or -not $h5Android) {
            Write-Host '  H5 FAIL: -Rebuild exige un JWT role=anon en el bundle de ios y en el de android'
            $blocking++
        } else {
            Write-Host '  H5 PASS: ios y android incluyen un JWT role=anon. Confirme que ref es el del proyecto real. El script no imprime la clave.'
        }
    }
}

# 3. Archivos .env y historial -------------------------------------------------------------
Section '3. .env, archivos versionados e historial de git'
foreach ($e in '.env', 'supabase/.env') {
    git check-ignore -q $e
    Write-Host ("  {0,-14} ignorado por git: {1}" -f $e, ($LASTEXITCODE -eq 0))
}
Write-Host ('  .env versionados: ' + ((git ls-files | Where-Object { $_ -match '(^|/)\.env' }) -join ', '))
Write-Host '  Archivos versionados con "sk-ant" o JWT (archivo:linea):'
git grep -n -I -E ("sk-ant|" + $jwt) -- . ':!docs' 2>$null | ForEach-Object { Write-Host ('      ' + ($_ -split ':', 3)[0] + ':' + ($_ -split ':', 3)[1]) }
Write-Host '  Archivos versionados con "service_role" (archivo:linea):'
git grep -n -I 'service_role' 2>$null | ForEach-Object { Write-Host ('      ' + ($_ -split ':', 3)[0] + ':' + ($_ -split ':', 3)[1]) }
foreach ($p in @(@('sk-ant-[A-Za-z0-9_-]{10,}', '-G'), @('eyJ[A-Za-z0-9_-]{10,}\.', '-G'))) {
    $c = @(git log --all --oneline $p[1] $p[0]).Count
    Write-Host ("  commits en el historial que tocan '{0}': {1}" -f $p[0], $c)
    if ($c -gt 0) { $blocking++ }
}

# 4. RLS por tabla ------------------------------------------------------------------------
Section '4. Tablas de public, RLS, politicas y grants (supabase/migrations)'
$sql = (Get-ChildItem (Join-Path $root 'supabase\migrations') -Filter *.sql | Sort-Object Name | ForEach-Object { Get-Content $_.FullName -Raw }) -join "`n"
$tables = [regex]::Matches($sql, 'create table public\."?(\w+)"?') | ForEach-Object { $_.Groups[1].Value }
Write-Host ('  Tablas creadas en public: ' + $tables.Count)
foreach ($t in $tables) {
    $tq = '"?' + $t + '"?'
    $rls = $sql -match ('alter table public\.' + $tq + ' enable row level security')
    $pol = [regex]::Matches($sql, 'create policy (\w+) on public\.' + $tq + ' for (\w+) to (\w+)') | ForEach-Object { $_.Groups[1].Value + '/' + $_.Groups[2].Value + '->' + $_.Groups[3].Value }
    $gr = [regex]::Matches($sql, 'grant ([a-z, ]+) on public\.' + $tq + ' to (\w+)') | ForEach-Object { $_.Groups[2].Value + ':' + $_.Groups[1].Value.Trim() }
    $rv = [regex]::IsMatch($sql, 'revoke all on public\.' + $tq + ' from public, anon, authenticated')
    Write-Host ("  {0}: RLS={1}; revoke all(public,anon,authenticated)={2}" -f $t, $rls, $rv)
    Write-Host ('      grants: ' + ($gr -join ' | '))
    Write-Host ('      politicas: ' + ($pol -join ', '))
    if (-not $rls -or -not $rv) { Write-Host '      !! tabla sin RLS o sin revoke'; $blocking++ }
}
Write-Host '  Storage:'
([regex]::Matches($sql, "(?s)insert into storage\.buckets.*?;|create policy \w+ on storage\.objects.*?\);") | ForEach-Object { $_.Value -replace '\s+', ' ' }) | ForEach-Object { Write-Host "      $_" }

Section '5. scan_usage / increment_scan_usage: acceso de authenticated'
$ok = $true
foreach ($t in 'scan_usage', 'scan_receipt_charge') {
    $toAuth = [regex]::IsMatch($sql, 'grant [a-z, ]+ on (table )?public\.' + $t + ' to [a-z, ]*(authenticated|anon|public)\b')
    Write-Host ("  grant de tabla {0} a authenticated/anon/public: {1}" -f $t, $toAuth)
    if ($toAuth) { $ok = $false }
    $pols = [regex]::Matches($sql, 'create policy \w+ on public\.' + $t + ' for \w+ to ([a-z, ]+)')
    foreach ($p in $pols) {
        if ($p.Groups[1].Value -match '\b(authenticated|anon|public)\b') {
            Write-Host ('  politica de cliente en {0}: {1}' -f $t, $p.Groups[1].Value.Trim())
            $ok = $false
        }
    }
    if ([regex]::IsMatch($sql, 'create policy \w+ on public\.' + $t + ' for \w+\s+(using|with)\b')) {
        Write-Host ('  politica sin TO en {0} (equivale a PUBLIC)' -f $t)
        $ok = $false
    }
}
if ([regex]::IsMatch($sql, 'grant [a-z, ]+ on all tables in schema public to [a-z, ]*(authenticated|anon|public)\b')) {
    Write-Host '  grant de todas las tablas de public a un rol cliente'
    $ok = $false
}
$fnGrants = [regex]::Matches($sql, 'grant execute on function public\.increment_scan_usage\(([^)]*)\) to (\w+)') | ForEach-Object { $_.Groups[1].Value + ' -> ' + $_.Groups[2].Value }
$fnRevokes = [regex]::Matches($sql, '(?s)revoke execute on function public\.increment_scan_usage\(([^)]*)\)\s+from ([\w, ]+);') | ForEach-Object { $_.Groups[1].Value + ' revoke from ' + $_.Groups[2].Value.Trim() }
Write-Host '  grant execute increment_scan_usage:'; $fnGrants | ForEach-Object { Write-Host "      $_" }
Write-Host '  revoke execute increment_scan_usage:'; $fnRevokes | ForEach-Object { Write-Host "      $_" }
if ($fnGrants | Where-Object { $_ -notmatch '-> service_role$' }) { $ok = $false }
if (@($fnRevokes).Count -lt 2) { $ok = $false }
Write-Host ('  H7 estatico: ' + $(if ($ok) { 'PASS' } else { 'FAIL' }))
if (-not $ok) { $blocking++ }
if ($Live) {
    $names = @()
    try {
        $names = @(docker ps --filter 'name=supabase_db' --format '{{.Names}}' 2>$null | Where-Object { $_ })
    } catch {
        $names = @()
    }
    $sqlPath = Join-Path $root 'supabase\tests\scan-usage-privileges.sql'
    if ($names.Count -ne 1) {
        Write-Host ('  H7 live: FAIL (se esperaba 1 contenedor supabase_db y hay ' + $names.Count + '; ejecute supabase start)')
        $blocking++
    } elseif (-not (Test-Path $sqlPath)) {
        Write-Host '  H7 live: FAIL (falta supabase/tests/scan-usage-privileges.sql)'
        $blocking++
    } else {
        $db = [string]$names[0]
        Write-Host ('  H7 live: contenedor ' + $db)
        $psql = 'docker exec -i ' + $db + ' psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < "' + $sqlPath + '"'
        if ($env:OS -eq 'Windows_NT') {
            cmd.exe /d /c $psql
        } else {
            & bash -lc $psql
        }
        if ($LASTEXITCODE -ne 0) {
            Write-Host '  H7 live: FAIL'
            $blocking++
        } else {
            Write-Host '  H7 live: PASS'
        }
    }
}

# 6. Borrado de fotos ---------------------------------------------------------------------
Section '6. Borrado de fotos (archivo:linea reales)'
function Show($label, $file, $pattern) {
    $m = Select-String -Path (Join-Path $root $file) -Pattern $pattern -SimpleMatch
    Write-Host ("  {0}" -f $label)
    if (-not $m) { Write-Host '      (sin coincidencias)' }
    $m | ForEach-Object { Write-Host ('      {0}:{1}  {2}' -f $file.Replace('\', '/'), $_.LineNumber, $_.Line.Trim()) }
}
Write-Host ' A) Descartar un recibo (cancelReceipt)'
Show 'borrado logico local' 'src\features\receipt-scan\service\receipt-scan.ts' 'repository.remove(receiptId'
Show 'borrado del archivo local' 'src\features\receipt-scan\service\receipt-scan.ts' 'deps.files.remove(row.local_uri)'
Show 'objeto remoto al sincronizar el descarte' 'src\sync\supabase-sync.ts' "storage.from('receipts').remove"
Write-Host ' B) Borrar un movimiento con foto (deleteTransaction)'
$wt = Get-Content (Join-Path $root 'src\features\transactions\service\write-transactions.ts')
$start = ($wt | Select-String 'export async function deleteTransaction').LineNumber
$body = $wt[($start - 1)..($start + 15)]
Write-Host ('      deleteTransaction: src/features/transactions/service/write-transactions.ts:' + $start)
$touch = $body | Select-String -Pattern 'receipt|files\.|storage|remove\('
Write-Host ('      referencias a recibo/archivo/storage dentro de deleteTransaction: ' + @($touch).Count)
if (@($touch).Count -eq 0) { Write-Host '      HALLAZGO: borrar un movimiento NO borra la foto local ni el objeto remoto (ver REPORT.md)' }
Write-Host ' C) Borrado de cuenta y "Borrar datos"'
Show 'wipe + carpeta de fotos (cuenta)' 'src\features\account\model\account-provider.tsx' "new Directory(Paths.document, 'receipts')"
Show 'borrar datos (Ajustes) solo wipeLocalData' 'src\features\settings\service\settings.ts' 'await wipeLocalData(db)'
Show 'delete-account borra la carpeta del bucket' 'supabase\functions\delete-account\index.ts' 'removeFolder'

# 7. Logs ---------------------------------------------------------------------------------
Section '7. Logger y console en src/, app/ y supabase/functions (sin pruebas)'
$all = @('src', 'app', 'supabase\functions') | ForEach-Object { Get-ChildItem -Path (Join-Path $root $_) -Recurse -File -Include *.ts, *.tsx -ErrorAction SilentlyContinue } | Where-Object { $_.Name -notmatch '\.test\.' }
$logHits = $all | Select-String -Pattern 'console\.|logger\.|createLogger|logError|Deno\.stdout|Deno\.stderr|deps\.log|\blog\('
Write-Host ('  Usos encontrados: ' + @($logHits).Count)
$logHits | ForEach-Object { Write-Host ('      {0}:{1}  {2}' -f (Rel $_.Path), $_.LineNumber, $_.Line.Trim()) }
Write-Host ('  console.* en el codigo: ' + @($logHits | Where-Object { $_.Line -match 'console\.' }).Count)

Section 'RESUMEN'
if ($blocking -gt 0) { Write-Host ("RESULTADO: $blocking hallazgo(s) bloqueante(s) (secretos, bundle sin verificar, RLS)"); exit 1 }
Write-Host 'RESULTADO: sin hallazgos bloqueantes automaticos (revise REPORT.md para los hallazgos de privacidad no automatizables)'
exit 0
