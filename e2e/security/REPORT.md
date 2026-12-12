# Bolsillo — Auditoría de seguridad y privacidad (T-031)

**Fecha:** 2026-11-28 · **Ejecutor:** subagente qa-tester de Claude (fallback tras tres intentos de OpenCode)
**Repetir:** `powershell -NoProfile -ExecutionPolicy Bypass -File e2e\security\audit.ps1 [-Rebuild] [-Live]`
(`-Rebuild` reconstruye `dist/` y cierra H5; `-Live` ejecuta la negación real de H7 en Postgres local). No imprime valores de secretos, solo archivo:línea, `iss`, `ref`, `role` y `exp`. Procedimiento listo para Williams: [RUNBOOK-H5-H7.md](./RUNBOOK-H5-H7.md).

## Resumen

Sin hallazgos críticos. Un Alto, un Medio, dos Bajos y tres informativos.

| #   | Severidad   | Hallazgo                                                                                   |
| --- | ----------- | ------------------------------------------------------------------------------------------ |
| H1  | Alta        | Borrar un movimiento con foto no borra el archivo local ni el objeto del bucket `receipts` |
| H2  | Media       | "Borrar datos" de Ajustes no elimina la carpeta local de fotos                             |
| H3  | Baja        | `scan-receipt` registra `user_id` en cada solicitud                                        |
| H4  | Baja        | El logger no tiene destino conectado y `delete-account` no registra sus fallos             |
| H5  | Informativa | El bundle contiene la clave `anon` de desarrollo local (pública por diseño)                |
| H6  | Informativa | Hay 7 tablas en `public` (no 6), todas con RLS                                             |
| H7  | Informativa | La prueba RLS existente no demuestra que `authenticated` esté bloqueado en `scan_usage`    |

## 1. Secretos

- `src/` y `app/`: 0 coincidencias de `service_role`, `sk-ant` y JWT.
- `supabase/functions`: `service_role` solo como nombre de variable `SUPABASE_SERVICE_ROLE_KEY` (`delete-account/index.ts:6`, `scan-receipt/index.ts:14`).
- Bundle `dist/` (generado 2026-11-28 17:28, 73 archivos, `.hbc` iOS y Android): `service_role` 0, `sk-ant` 0; 1 JWT por plataforma con `role=anon` (clave pública local, H5). Hermes deja las cadenas en claro, por lo que el escaneo binario es válido.
- Historial git: 0 commits con `sk-ant` o JWT. `.env` y `supabase/.env` ignorados; solo los `.env.example` están versionados.
- **H5:** antes del release, construir con la `anon` del proyecto real y repetir `audit.ps1 -Rebuild`.

## 2. Borrado de fotos

- **Descartar recibo:** correcto. Borrado lógico (`receipt-scan.ts:180`), archivo local (`:181`, `expo-adapters.ts:42-45`) y objeto remoto al sincronizar (`src/sync/supabase-sync.ts:65`).
- **H1 (Alta):** `deleteTransaction` (`src/features/transactions/service/write-transactions.ts:162-178`) solo hace `softDelete` y encola el movimiento; no referencia recibo, archivo ni Storage. El recibo sigue con `deleted_at IS NULL`, así que ni `removeDiscardedFiles` ni la sincronización (`supabase-sync.ts:55`) lo tocan. Resultado: la foto queda en el móvil y en el bucket hasta borrar la cuenta. **Recomendación:** en la misma transacción marcar `receipt.deleted_at` y encolar `enqueueChange('receipt', ...)`, reutilizando la limpieza existente; añadir prueba.
- **H2 (Media):** `eraseAllData` (`src/features/settings/service/settings.ts`) solo llama a `wipeLocalData` (filas, no archivos). El borrado de cuenta sí elimina `Paths.document/receipts` (`account-provider.tsx:87-95`). **Recomendación:** borrar también esa carpeta en `eraseAllData` y probarlo.
- **Borrado de cuenta:** correcto. `delete-account/index.ts:17-40` borra recursivamente `receipts/<userId>/`; `removeUser` (`:60-69`) elimina `auth.users` con cascada; solo se llama si el borrado de fotos tuvo éxito.

## 3. RLS y Storage (análisis estático de migraciones)

Las 7 tablas tienen `enable row level security` y `revoke all` a public, anon y authenticated.

| Tabla                                                            | Acceso               | Políticas                                                    |
| ---------------------------------------------------------------- | -------------------- | ------------------------------------------------------------ |
| `category`, `recurring_rule`, `receipt`, `transaction`, `budget` | `authenticated` CRUD | `own_select/insert/update/delete` con `user_id = auth.uid()` |
| `scan_usage`                                                     | solo `service_role`  | 4 políticas `to service_role`                                |
| `scan_receipt_charge`                                            | solo `service_role`  | `own_charge for all to service_role`                         |

- Storage: bucket `receipts` privado; `receipts_own_folder` exige `bucket_id='receipts'` y primera carpeta = `auth.uid()` en `using` y `with check`; `scan-receipt` exige `storage_path = <userId>/<receiptId>.jpg` (`handler.ts:59`).
- `increment_scan_usage` (dos sobrecargas): `revoke execute` a public/anon/authenticated, `grant` solo a `service_role` (`...010000:211-213`, `...030000:466-468`).
- **H6:** `scan_receipt_charge` (`...030000:432`) es la séptima tabla; la documentación habla de 6.
- **H7:** `supabase/tests/rls-two-users.sql` concedía `scan_usage` a `authenticated` y no probaba la negación en el esquema real. **Cierre:** el esquema de las migraciones ya revoca `anon`, `authenticated` y `public`; no hizo falta otra migración. La negación queda fija en `__tests__/security/scan-usage-privileges.test.ts`, en `supabase/tests/scan-usage-privileges.sql` y en un `ROLLBACK` del bloque temporal. Williams la confirma con `audit.ps1 -Live` ([RUNBOOK-H5-H7.md](./RUNBOOK-H5-H7.md)).

## 4. Logs

Alcance: `src/`, `app/`, `supabase/functions` (sin pruebas). 0 usos de `console.*`; 11 de logger/escritura.

- `src/core/logger.ts`: solo `AppErrorCode`; en producción descarta debug e info. Correcto.
- `use-recurring-startup.ts`: solo códigos. Correcto.
- `scan-receipt` (`index.ts:62-65`, `handler.ts:71`): `{user_id, code, elapsed_ms}`, sin imagen ni importes. **H3 (Baja):** incluye `user_id`; usar hash o limitar retención y documentarlo en la política de privacidad.
- `latency.ts:14`: fixtures sintéticos, no se despliega.
- `delete-account`: sin logs. **H4 (Baja):** conectar un sink que registre solo códigos y registrar `delete_failed` con el paso, sin datos.

## Limitaciones

No se consultó Postgres en vivo (`-Live` pendiente, sin contenedores `supabase_db`); los adaptadores reales se revisaron en código, sin ejecutarlos; el borrado de fotos no se probó en dispositivo.

## Criterios de aceptación

- [x] Cubre cada punto de la descripción con evidencia.
- [x] Sin críticos abiertos; H1 y H2 se reportan al orquestador para asignarlos.
- [x] Scripts repetibles (`audit.ps1`, comprobado con Windows PowerShell 5.1).

## Cierre técnico H5 y H7

El detalle, los comandos y los criterios PASS/FAIL están en [RUNBOOK-H5-H7.md](./RUNBOOK-H5-H7.md). Resumen:

- **H5.** `-Rebuild` construye `dist/` con la clave `anon` del proyecto real (pública por diseño) y falla si ios o android no traen un JWT `role=anon`, si el rol es otro, o si aparece `service_role` o `sk-ant`. Williams confirma que el `ref` impreso es el del proyecto real. El script no imprime la clave.
- **H7.** Las migraciones ya niegan `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER` y `MAINTAIN` (si existe) a `anon`, `authenticated` y `PUBLIC` sobre `scan_usage` y `scan_receipt_charge`, y `EXECUTE` sobre las dos firmas de `increment_scan_usage`. Las políticas de esas tablas son solo `to service_role`. `-Live` deja de omitir la prueba si no hay Docker: sin contenedor `supabase_db` el resultado es FAIL.

- [ ] Williams: `audit.ps1 -Rebuild` (H5)
- [ ] Williams: `audit.ps1 -Live` (H7)
