# 006-cloudflare-workers-hono-migration: Migración a Cloudflare Workers + Hono y Unificación Fullstack

## Resumen
Migra el backend de `semantic-phrase-validator` desde Fly.io (Node.js + Express) hacia **Cloudflare Workers** utilizando **Hono** (Web Standard APIs), `@neondatabase/serverless` con `drizzle-orm/neon-http`, bindings nativos de Cloudflare (`AI`, `ASSETS`, `ratelimits`) y **Workers Static Assets**, unificando el frontend SPA (Vue 3 + Vite) y la API REST bajo un único dominio `https://semantic-phrase-validator.harima.top` a costo \$0 y sin cold start.

## Casos de usuario
- **CU-1**: Como usuario final, quiero acceder tanto a la interfaz web como a la API semántica en `https://semantic-phrase-validator.harima.top` con respuesta instantánea sin esperar cold starts de contenedores.
- **CU-2**: Como operador del sistema, quiero desplegar frontend y backend desde un único `wrangler.jsonc` con costo \$0 en Cloudflare Workers, manteniendo los secretos fuera del repositorio mediante `wrangler secret put`.
- **CU-3**: Como desarrollador, quiero ejecutar localmente el Worker y el frontend (`wrangler dev` + Vite) y correr toda la suite de tests (`vitest`, `validate_sdd.py`, `check_constitution.py`) de forma determinista y sin dependencias Node en el runtime del Worker.

## Criterios de aceptación
- [ ] **CA-01 (Framework HTTP Web Standard con Hono)**: `backend/src/app.ts`, controladores, rutas y middlewares usan exclusivamente Hono y Web Standard APIs (`Request`/`Response`), eliminando `express`, `helmet`, `cors` y `express-rate-limit` del runtime de producción.
- [ ] **CA-02 (Paridad total de contratos API)**: Se conservan exactamente las rutas `/api/health`, `/api/model`, `/api/phrases/validate` y `/api/phrases`, el formato JSON canónico (`{ success: true, data }` y `{ success: false, error: { code, message, details } }`), la validación Zod y los códigos HTTP (`200`, `201`, `400`, `409`, `413`, `415`, `429`, `500`, `503`).
- [ ] **CA-03 (Seguridad HTTP, CORS y payload limit)**: Se aplican cabeceras defensivas con `secureHeaders` de Hono (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`), CORS configurable mediante `CORS_ORIGINS` con soporte same-origin por defecto, validación `Content-Type: application/json` (`415`) y límite de cuerpo de 10 KB (`413`).
- [ ] **CA-04 (Rate limiting compatible con Workers)**: Los endpoints de inferencia/escritura (30 req/60s) y lectura (100 req/60s) utilizan Cloudflare Rate Limiting bindings (`INFERENCE_RATE_LIMITER`, `READ_RATE_LIMITER`) por IP (`CF-Connecting-IP`), con fallback automático por isolate en memoria para Vitest y entornos locales sin binding.
- [ ] **CA-05 (Base de datos Neon serverless por request)**: `backend/src/db/index.ts` usa `@neondatabase/serverless` + `drizzle-orm/neon-http` mediante `createDb(databaseUrl)` instanciado desde el `env` del handler `fetch(request, env, ctx)`, sin leer `process.env` en top-level y manteniendo `backend/drizzle.config.ts` operativo para migraciones locales.
- [ ] **CA-06 (Configuración e inyección de entorno sin `fs`/`path`/`dotenv`)**: `backend/src/config/env.ts` valida el entorno vía `validateEnv(rawEnv, options)` sin dependencias de Node (`fs`, `path`, `dotenv`) en el runtime del Worker ni lectura top-level de `process.env` en `phrase.schemas.ts`.
- [ ] **CA-07 (Soporte dual de Workers AI: binding `env.AI` + REST)**: `CloudflareEmbeddingProvider` soporta el binding nativo `env.AI` con AI Gateway (`gateway: { id }`) como vía principal en el Worker, manteniendo la vía REST (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_GATEWAY_ID`) como fallback y para `npm run test:cf`.
- [ ] **CA-08 (Unificación Frontend + API en `wrangler.jsonc`)**: Existe `wrangler.jsonc` en la raíz con `main: "backend/src/worker.ts"`, `assets` (`directory: "frontend/dist"`, `binding: "ASSETS"`, `not_found_handling: "single-page-application"`, `run_worker_first: ["/api/*"]`), `observability` (logs + traces), `ai`, `ratelimits` y custom domain `semantic-phrase-validator.harima.top`.
- [ ] **CA-09 (Same-origin en Frontend)**: `frontend/src/config/env.ts` y `frontend/.env.example` soportan `VITE_API_BASE_URL=""` en producción resolviendo a `"/api"` (same-origin `/api/...`) sin depender de `semantic-phrase-validator-api.harima.top`, y `frontend/vite.config.ts` provee proxy `/api` en desarrollo local.
- [ ] **CA-10 (Preservación temporal de Fly.io y verificación integral)**: Se conservan `backend/fly.toml` y `.github/workflows/fly-deploy.yml` hasta validar el despliegue en Cloudflare; pasan `vitest` (`backend/tests/unit`, `frontend/tests`, tests HTTP Hono), `typecheck`, `wrangler deploy --dry-run`, `validate_sdd.py` y `check_constitution.py`.

## Requisitos funcionales
- **RF-1**: Refactorizar `backend/src/app.ts` a una factoría `createApp(options)` sobre `Hono` reutilizable tanto por `backend/src/worker.ts` (recibiendo `env` y `executionCtx` por petición o configuración) como por los tests automatizados con `app.request(...)`.
- **RF-2**: Implementar `backend/src/worker.ts` como entrypoint `ExportedHandler<Env>` con tipos generados por `wrangler types`, delegando `/api/*` a Hono y sirviendo estáticos con `env.ASSETS.fetch(request)` como respaldo.
- **RF-3**: Adaptar `backend/src/db/index.ts` con `createDb(databaseUrl)` basado en `neon()` + `drizzle-orm/neon-http`, pasando la instancia `db` a `PhraseRepository` sin singleton global ligado a `process.env`.
- **RF-4**: Parametrizar los esquemas de `backend/src/controllers/phrase.schemas.ts` para aceptar modelos permitidos desde la configuración resuelta del entorno en lugar de leer `process.env` al importar el módulo.
- **RF-5**: Implementar soporte opcional de `Ai` binding en `CloudflareEmbeddingProvider` manteniendo normalización, validación estricta de 1024 dimensiones, reintentos y errores tipados (`EmptyTextError`, `InvalidEmbeddingResponseError`, `ExternalAIProviderError`).
- **RF-6**: Configurar `wrangler.jsonc` y scripts de monorepo para desarrollo local (`wrangler dev` + Vite), generación de tipos (`wrangler types`) y verificación de empaquetado (`wrangler deploy --dry-run`).

## Requisitos no funcionales
- **RNF-1 (Cero Cold Start y Costo \$0)**: Ejecución 100% sobre Cloudflare Workers Free / Workers Static Assets y Neon HTTP sin contenedores persistentes ni máquinas Fly.io.
- **RNF-2 (Aislamiento por Request / Sin Estado Mutable Global)**: Ningún dato dependiente de request ni `process.env` en ámbito de módulo dentro del Worker; caché LRU de embeddings segura por isolate y determinista por clave `modelo:texto`.
- **RNF-3 (Observabilidad y Seguridad)**: `observability.enabled` y `observability.traces.enabled` activos en `wrangler.jsonc`; cero credenciales en `wrangler.jsonc` o código fuente; cero `console.log(`.
- **RNF-4 (Modo Estricto y Calidad SDD)**: Compilación TypeScript limpia (`"strict": true`, cero `any`), 100% de tests unitarios y de componentes pasando, y cumplimiento total de `validate_sdd.py` y `check_constitution.py`.

## Casos extremos
- **CE-1 (Body > 10 KB o JSON malformado en Workers)**: El middleware de Hono debe rechazar payloads mayores a 10 KB con `413 PAYLOAD_TOO_LARGE` (tanto con `Content-Length` presente como al leer el cuerpo en streaming) y JSON inválido con `400 BAD_REQUEST`.
- **CE-2 (Falta de `env.AI` y de tokens REST simultáneamente)**: `validateEnv` debe fallar explícitamente en runtime con un mensaje claro indicando los secretos o bindings faltantes cuando `EMBEDDING_PROVIDER=cloudflare`.
- **CE-3 (Ausencia de bindings `ratelimits` en Vitest o dev local)**: El middleware de rate limiting debe caer limpiamente al limitador en memoria por isolate manteniendo el formato `429 RATE_LIMIT_EXCEEDED` y header `Retry-After`.
- **CE-4 (`VITE_API_BASE_URL=""` en build de producción)**: El cliente HTTP del frontend debe resolver `API_BASE_URL` a `"/api"` para no enviar peticiones a `/phrases` sin prefijo `/api` ni caer en `http://localhost:3000/api`.
- **CE-5 (Rutas SPA cliente vs `/api/*`)**: Cualquier ruta del frontend (p. ej. `/catalogo`) debe servir `index.html` vía `ASSETS` sin invocar al Worker de API gracias a `run_worker_first: ["/api/*"]` y `not_found_handling: "single-page-application"`.

## Changelog de la Especificación
- **2026-12-13**: Eliminado el workflow `.github/workflows/fly-deploy.yml` a solicitud del usuario (se conserva `backend/fly.toml`).
- **2026-12-13**: Creación inicial de la especificación para la migración a Cloudflare Workers + Hono + Static Assets.
