# Lista de Tareas: Migración a Cloudflare Workers + Hono

## Fase 1: Gobernanza SDD y Especificación
- [x] 1.1 Actualizar `specs/constitution.md`, `specs/tech-stack.md` y `specs/roadmap.md` según la Sección 5 de la Constitución
- [x] 1.2 Crear `spec.md`, `plan.md`, `tasks.md` y `checklist.md` en `specs/2026-12-13-006-cloudflare-workers-hono-migration/`

## Fase 2: Dependencias y Configuración Wrangler
- [x] 2.1 Instalar `hono` y `@neondatabase/serverless` en `backend`, `wrangler` y `@cloudflare/workers-types` en devDependencies; eliminar `express`, `helmet`, `cors`, `express-rate-limit`, `supertest` y sus `@types/*` (manteniendo `pg` y `dotenv` en `devDependencies` para `drizzle-kit` y `migrate.ts`)
- [x] 2.2 Crear `wrangler.jsonc` en raíz con `main`, `compatibility_date`, `observability`, `ai`, `ratelimits`, `assets` (`run_worker_first: ["/api/*"]`, `single-page-application`), `vars` y `routes` (`semantic-phrase-validator.harima.top`)
- [x] 2.3 Generar tipos de bindings con `npx wrangler types` y configurar `backend/tsconfig.json` para Web Standard + Workers types

## Fase 3: Núcleo Runtime (Entorno, DB y Proveedor Workers AI)
- [x] 3.1 Refactorizar `backend/src/config/env.ts` eliminando `fs`/`path`/`dotenv` y la evaluación top-level; soportar `hasAiBinding` en `validateEnv`
- [x] 3.2 Refactorizar `backend/src/db/index.ts` a `@neondatabase/serverless` + `drizzle-orm/neon-http` mediante `createDb(databaseUrl)` sin leer `process.env` en top-level; mantener `backend/drizzle.config.ts` y `backend/src/db/migrate.ts` funcionales para CLI local
- [x] 3.3 Actualizar `backend/src/controllers/phrase.schemas.ts` con `createPhraseSchemas(allowedModels)` sin leer `process.env` en top-level
- [x] 3.4 Extender `CloudflareEmbeddingProvider` para soportar el binding nativo `env.AI` con `gateway: { id }` manteniendo el modo REST para CLI y pruebas

## Fase 4: Capa HTTP Hono y Entrypoint Worker
- [x] 4.1 Migrar `middlewares/` (`contentTypeValidator.ts`, `bodyLimit`, `rateLimiter.ts` con `ratelimits` + fallback por isolate, `errorHandler.ts`) a Hono
- [x] 4.2 Migrar `controllers/` (`healthController.ts`, `modelController.ts`, `phraseController.ts`) y `routes/phraseRoutes.ts` a Hono preservando contratos JSON y códigos HTTP
- [x] 4.3 Migrar `backend/src/app.ts` a Hono (`secureHeaders`, `cors`, rutas, `onError`) e implementar `backend/src/worker.ts` (`ExportedHandler<Env>`)
- [x] 4.4 Actualizar `backend/src/scripts/*` y `backend/.env.example` para mantener operativos los scripts CLI locales (`test:cf`, `test:hf`, `db:migrate`)

## Fase 5: Frontend Same-Origin y Scripts Locales
- [x] 5.1 Actualizar `frontend/src/config/env.ts` y `frontend/.env.example` para soportar `VITE_API_BASE_URL=""` → `"/api"` en producción same-origin
- [x] 5.2 Configurar proxy `/api` en `frontend/vite.config.ts` y scripts de desarrollo/deploy en `package.json` (`dev`, `dev:worker`, `cf:types`, `cf:deploy:dry`)

## Fase 6: Pruebas, Auditoría SDD y Validación Final
- [x] 6.1 Actualizar y ampliar tests en `backend/tests/unit/` (Hono HTTP contract, `env.ts`, `CloudflareEmbeddingProvider` con binding `AI`, `rateLimiter`) y `backend/tests/integration/` (migrar `supertest` → `app.request()`, ajustar `db` tests)
- [x] 6.2 Verificar `frontend/tests`, `npm run typecheck`, `npm run build:frontend` y `npx wrangler deploy --dry-run`
- [x] 6.3 Ejecutar `python scripts/validate_sdd.py` y `python scripts/check_constitution.py` y actualizar `checklist.md`
