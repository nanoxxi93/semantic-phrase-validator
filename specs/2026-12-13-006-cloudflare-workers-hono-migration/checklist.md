# Lista de Comprobación y QA: Migración a Cloudflare Workers + Hono

## Entornos de Prueba Requeridos
- [ ] Entorno local de desarrollo (`wrangler dev` + `vite`) — pendiente de validación interactiva en vivo con Neon/Cloudflare
- [x] Suite de pruebas automatizadas (`vitest` backend unit + frontend)
- [x] Empaquetado de producción (`wrangler deploy --dry-run`)
- [x] Auditoría SDD y constitucional (`validate_sdd.py`, `check_constitution.py`)

## Casos de Prueba (Criterios de Aceptación)

| ID | Entorno | Acción / Pasos a seguir | Resultado Esperado | Estado (`[ ]` / `[x]`) | Observaciones |
|---|---|---|---|---|---|
| CA-01 | Vitest / Código | Revisar `backend/package.json` y `backend/src/app.ts` | Hono activo sin `express`, `helmet`, `cors` ni `express-rate-limit` | [x] | Verificado en `backend/package.json` y `app.ts` |
| CA-02 | Vitest HTTP (`app.request`) | Ejecutar peticiones a `/api/health`, `/api/model`, `/api/phrases/validate`, `/api/phrases` | Mismos payloads, validaciones Zod y códigos `200/201/400/409/413/415/429/500/503` | [x] | Cubierto en `backend/tests/unit/app.test.ts` |
| CA-03 | Vitest HTTP (`app.request`) | Verificar headers de respuesta en `/api/health` y CORS con/sin `Origin` | `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN` y CORS correcto | [x] | Cubierto en `backend/tests/unit/app.test.ts` |
| CA-04 | Vitest / Wrangler | Probar rate limiter con binding mockeado y sin binding (fallback por isolate) | Devuelve `429 RATE_LIMIT_EXCEEDED` y `Retry-After` al superar cuota | [x] | Cubierto en `backend/tests/unit/app.test.ts` |
| CA-05 | Código / Build | Revisar `backend/src/db/index.ts` y `backend/src/worker.ts` | Uso de `@neondatabase/serverless` + `drizzle-orm/neon-http` por request sin `process.env` | [x] | Verificado en `db/index.ts`, `worker.ts` y `tsc --noEmit` |
| CA-06 | Vitest (`env.test.ts`) | Probar `validateEnv` con/sin binding `AI` y sin `fs`/`dotenv` | Valida correctamente entorno del Worker y tests Vitest | [x] | 8/8 tests en `env.test.ts` |
| CA-07 | Vitest (`cloudflareEmbeddingProvider.test.ts`) | Probar `CloudflareEmbeddingProvider` con binding `env.AI` mockeado y vía REST | Ambos modos retornan vector de 1024 dimensiones y manejan errores 503/formato | [x] | 12/12 tests en `cloudflareEmbeddingProvider.test.ts` |
| CA-08 | Wrangler Dry-Run | Ejecutar `npm run build:frontend` y `npx wrangler deploy --dry-run` | Empaquetado exitoso con `frontend/dist` y `backend/src/worker.ts` | [x] | Bundle 1324.22 KiB (gzip 273.47 KiB), 6 assets |
| CA-09 | Vitest Frontend | Probar `API_BASE_URL` con `VITE_API_BASE_URL=""` y llamadas en `phraseService` | Resuelve a `"/api"` y emite peticiones same-origin `/api/...` | [x] | 52/52 tests frontend pasando |
| CA-10 | SDD / CI | Ejecutar `validate_sdd.py`, `check_constitution.py` y `typecheck` | 0 errores y 0 infracciones constitucionales; `fly.toml` conservado | [x] | `validate_sdd.py` (7 specs) y `check_constitution.py` (94 archivos) OK |

## Pruebas de Casos Extremos (Edge Cases)

| ID | Entorno | Acción / Pasos a seguir | Resultado Esperado | Estado (`[ ]` / `[x]`) | Observaciones |
|---|---|---|---|---|---|
| CE-1 | Vitest HTTP | Enviar `POST /api/phrases/validate` con body > 10 KB y con JSON malformado | Retorna `413 PAYLOAD_TOO_LARGE` y `400 BAD_REQUEST` respectivamente | [x] | Cubierto en `app.test.ts` |
| CE-2 | Vitest (`env.test.ts`) | Invocar `validateEnv({ DATABASE_URL, EMBEDDING_PROVIDER: 'cloudflare' }, { hasAiBinding: false })` | Falla con error descriptivo de credenciales faltantes | [x] | Cubierto en `env.test.ts` |
| CE-3 | Vitest HTTP | Enviar 31+ peticiones `POST /api/phrases/validate` sin binding `ratelimits` | Fallback por isolate retorna `429 RATE_LIMIT_EXCEEDED` | [x] | Cubierto en `app.test.ts` |
| CE-4 | Vitest Frontend | Verificar `resolveApiBaseUrl('')` y `resolveApiBaseUrl(undefined)` | Ambas devuelven `'/api'` | [x] | Cubierto en `frontend/tests/unit/config/env.spec.ts` |
| CE-5 | Local (`wrangler dev`) / Prod | Solicitar ruta raíz `/` o SPA fallback vs `/api/health` tras `wrangler deploy` | `/` sirve `index.html` desde `ASSETS`; `/api/health` entra al Worker | [ ] | Verificar tras configurar secretos y correr `wrangler dev` / `wrangler deploy` |
