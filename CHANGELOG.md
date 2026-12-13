# Changelog

Registro de cambios de Semantic Phrase Validator. Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); el proyecto usa [Versionado Semántico](https://semver.org/lang/es/) desde la primera versión publicada.

Mientras no haya versiones, todo va en **Sin publicar**, agrupado por fecha (la más reciente arriba).

Categorías: **Añadido** (algo nuevo) · **Cambiado** (algo existente se comporta distinto) · **Obsoleto** (se eliminará pronto) · **Eliminado** · **Corregido** (bugs) · **Seguridad**.

## [Sin publicar]

### 2026-12-13

#### Añadido
- Migración del backend a **Cloudflare Workers** con **Hono** y unificación con el frontend bajo **Workers Static Assets** en `semantic-phrase-validator.harima.top` ([spec](specs/2026-12-13-006-cloudflare-workers-hono-migration/spec.md)):
  - Entrypoint `backend/src/worker.ts` (`ExportedHandler<Env>`) con caché LRU por isolate, logs/traces estructurados (`observability`) y fallback a `env.ASSETS`.
  - Configuración unificada en `wrangler.jsonc` (`run_worker_first: ["/api/*"]`, `single-page-application`, `custom_domain`, bindings `AI`, `ASSETS`, `INFERENCE_RATE_LIMITER` y `READ_RATE_LIMITER`) y tipos generados en `backend/worker-configuration.d.ts`.
  - Soporte dual en `CloudflareEmbeddingProvider` para el binding nativo `env.AI` con AI Gateway (`gateway: { id }`), manteniendo el cliente REST para `npm run test:cf`.
  - Suite unitaria HTTP Web Standard del Worker y Hono (`backend/tests/unit/app.test.ts`) y pruebas de resolución same-origin en frontend (`frontend/tests/unit/config/env.spec.ts`).
  - Proxy `/api` en `frontend/vite.config.ts` y scripts de monorepo para desarrollo con `wrangler dev` + Vite (`dev`, `dev:worker`, `cf:types`, `cf:deploy:dry`).

#### Cambiado
- Reemplazo de Express (`express`, `helmet`, `cors`, `express-rate-limit`, `supertest`) por Hono (`hono`, `hono/secure-headers`, `hono/cors`, `hono/body-limit`) preservando exactamente rutas, validaciones Zod, códigos HTTP (`200/201/400/409/413/415/429/500/503`) y respuestas JSON canónicas.
- Migración de `backend/src/db/index.ts` desde `pg` / `drizzle-orm/node-postgres` a `@neondatabase/serverless` + `drizzle-orm/neon-http` mediante `createDb(databaseUrl)` instanciado por request, manteniendo `pg` y `dotenv` en `devDependencies` para `drizzle-kit`, `migrate.ts` y tests locales.
- Refactorización de `backend/src/config/env.ts` y `backend/src/controllers/phrase.schemas.ts` para validar el `env` del Worker sin `fs`, `path`, `dotenv` ni lecturas top-level de `process.env`.
- Actualización de `frontend/src/config/env.ts` y `frontend/.env.example` para resolver `VITE_API_BASE_URL=""` o ausente a `"/api"` (same-origin).
- Actualización de la documentación de gobernanza (`specs/constitution.md`, `specs/tech-stack.md`, `specs/roadmap.md`) y portales raíz (`README.md`, `CLAUDE.md`).

#### Eliminado
- Workflow de autodeploy a Fly.io (`.github/workflows/fly-deploy.yml`).
- Entrypoint Node/Express `backend/src/index.ts` y dependencias de producción Node (`express`, `helmet`, `cors`, `express-rate-limit`, `supertest`).

### 2026-11-10

#### Añadido
- Integración completa de Cloudflare Workers AI con modelo BGE-M3 (`@cf/baai/bge-m3`) como proveedor de inferencia de embeddings en capa gratuita ([spec](specs/2026-11-10-005-cloudflare-workers-ai-embeddings/spec.md)):
  - Clase `CloudflareEmbeddingProvider` con soporte para timeout de 8000 ms, reintentos defensivos ante HTTP 429/500/503 y compatibilidad con Cloudflare AI Gateway.
  - Script de validación de inferencia en caliente `npm run test:cf` (`backend/src/scripts/testCloudflareAI.ts`) con calibración de umbral y tiempos de respuesta.
  - Columna `embedding_model` e índice compuesto en PostgreSQL con migración Drizzle `0002_flawless_morph.sql` y script `scripts/schema.sql`.
  - Configuración dinámica con Zod en `env.ts` para alternar entre `cloudflare` y `huggingface`.
- Especificación formal para la integración de Cloudflare Workers AI con modelo BGE-M3 (`@cf/baai/bge-m3`) como alternativa de capa gratuita a Hugging Face ([spec](specs/2026-11-10-005-cloudflare-workers-ai-embeddings/spec.md)).

#### Cambiado
- Generalización de la función matemática pura `calculateCosineSimilarity` para soportar dimensiones arbitrarias ($N > 0$) como 384d y 1024d.
- Aislamiento estricto de catálogo y detección de duplicados en `PhraseService` y `PhraseRepository` restringidos al modelo activo (`embedding_model`), evitando contaminación de espacios vectoriales incompatibles.
- Refinamiento de la especificación `005-cloudflare-workers-ai-embeddings` incorporando columna `embedding_model`, filtrado de catálogo en `GET /api/phrases` y supresión de fallback automático ([spec](specs/2026-11-10-005-cloudflare-workers-ai-embeddings/spec.md)).

### 2026-10-22

#### Añadido
- Implementación completa de `004-documentation-and-evidence` (Fase 4 del roadmap):
  - Arquitectura documental modular en 3 niveles: portal unificado en raíz (`README.md`), manual técnico de la API (`backend/README.md`) y manual técnico de la SPA (`frontend/README.md`).
  - Script SQL consolidado e idempotente (`scripts/schema.sql`) para inicialización directa en PostgreSQL 17 sin herramientas de build, con extensión `pgcrypto`, tabla `phrases`, auto-referencia foránea e índice compuesto descendente.
  - Comandos unificados de ciclo de vida en `package.json`: `npm run test:monorepo` (101 tests), `npm run typecheck`, `npm run test:hf` y `npm run db:migrate`.
  - Diagnóstico preventivo en `backend/src/scripts/testHuggingFace.ts` ante tokens placeholder o cuentas sin saldo de inferencia.
  - Informe de evidencia experimental reproducible con Hugging Face (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`) con métricas comprobadas: idéntica `0.9993`, paráfrasis `0.8390` y no relacionada `0.1014`.
  - Guía de resolución de problemas (Troubleshooting) cubriendo colisiones de puertos (5432/3000), CORS ante puerto dinámico de Vite (`5174`) y despliegue sin Docker.
- Implementación completa de `003-phrase-validator-ui` (Fase 3 del roadmap):
  - SPA reactiva desarrollada con Vue 3 (Composition API, `<script setup>`), Tailwind CSS v3 y Vite.
  - Máquina de estados de validación semántica en `usePhraseValidation` con 7 estados deterministas (`IDLE`, `VALIDATING`, `UNIQUE_APPROVED`, `DUPLICATE_INFORMATIVE`, `DUPLICATE_WARNING`, `SAVING`, `ERROR`).
  - Catálogo reactivo paginado en `usePhraseCatalog` con selector de filtros por estado y reseteo automático de visualización.
  - Componentes accesibles (`PhraseForm`, `DuplicateAlertCard`, `ValidationResultCard`, `ErrorAlertBanner`, `PhraseCard`, `PaginationBar`).
  - Suite de 35 pruebas automatizadas con Vitest, `@vue/test-utils` y `happy-dom`.

### 2026-10-21

#### Cambiado
- Refactorización de la arquitectura de ensamblaje (`002.1-app-composition-root`):
  - Centralización del Composition Root en `createApp(options?: AppOptions)` de `src/app.ts`, con soporte para inyección de dependencias en tests y resolución productiva por defecto.
  - Purificación estricta de la capa de transporte en `src/routes/phraseRoutes.ts`, exportando exclusivamente la interfaz `PhraseRoutesOptions` y la factoría `createPhraseRoutes(options)`, erradicando sentencias `new` e importaciones de base de datos.
  - Supresión de la exportación ansiosa de singleton (`export const app = createApp()`) en `app.ts` para evitar efectos colaterales al importar en tests.
  - Simplificación del setup de pruebas de integración en `tests/integration/phrases.api.integration.test.ts` delegando el ensamblaje directamente en `createApp`.

#### Añadido
- Implementación completa de `002-phrase-validation-api` (Fase 2 del roadmap):
  - Endpoints REST en Express (`POST /api/phrases/validate`, `POST /api/phrases`, `GET /api/phrases`, `GET /api/health`).
  - Pre-validación informativa con score exacto y frase más cercana sin consumir cuota externa en coincidencias exactas (cortocircuito a 1.0000).
  - Persistencia condicionada con bloqueo `409 Conflict` (`DUPLICATE_PHRASE_DETECTED`) ante duplicados no confirmados y guardado de `CONFIRMED_DUPLICATE` con trazabilidad al confirmar.
  - Paginación determinista en catálogo con índice compuesto `(created_at DESC, id DESC)`, exclusión del vector `embedding` y filtros por estado.
  - Capa de acceso a datos `PhraseRepository` con Drizzle ORM, casting numérico de `similarityScore` y resolución de auto-joins.
  - Capa de caché LRU en memoria con `lru-cache` y TTL de 1 hora para reutilización transparente de vectores.
  - Arquitectura modular de rutas donde `phraseRoutes.ts` ensambla su cadena de dependencias con pool singleton de base de datos (`db`).
  - Middlewares de seguridad: `helmet`, `cors`, `contentTypeValidator` (HTTP 415), `rateLimiter` (30 req/min inferencia, 100 req/min lectura con soporte para `trust proxy` en Fly.io) y manejador canónico de errores (`errorHandler`).
  - Suite de integración E2E con `supertest` y Vitest, alcanzando 66 pruebas automatizadas con 100% de éxito.
- Implementación completa de `001-core-semantic-engine` (Fase 1 del roadmap).
- Estructura monorepo con `backend/` en TypeScript estricto (`"strict": true`, `"moduleResolution": "node16"`).
- Entorno de base de datos PostgreSQL 17 (`postgres:17-alpine`) en `docker-compose.yml`.
- Esquema Drizzle ORM para tabla `phrases` con columna `embedding` vectorial en `JSONB`, clave foránea auto-referencial `similar_to_id` (`ON DELETE SET NULL`) y precisión `NUMERIC(5,4)` para `similarity_score`.
- Migración SQL inicial generada mediante Drizzle Kit (`backend/src/db/migrations/0000_lush_proteus.sql`).
- Validación estricta de variables de entorno en arranque con Zod (`DATABASE_URL`, `HF_TOKEN`, `HF_MODEL`).
- Función matemática pura de similitud coseno (`calculateCosineSimilarity`) en $O(N)$, con acotación a `[0.0000, 1.0000]` y redondeo a 4 decimales.
- Interfaz `EmbeddingProvider` y dos implementaciones:
  - `MockEmbeddingProvider`: determinista mediante algoritmo de hash y fixtures inyectables para pruebas sin red.
  - `HuggingFaceEmbeddingProvider`: con reintentos progresivos ante cold-start (HTTP 503), desempaquetado tolerante de tensores 2D y sanitización estricta de tokens en errores.
- Script de diagnóstico y validación semántica real en vivo `backend/src/scripts/testHuggingFace.ts`.
- Suite automatizada con 21 pruebas unitarias y de integración pasando al 100% en Vitest.

### 2026-10-20

#### Añadido
- Inicialización del proyecto y configuración de gobernanza base SDD (Fase 0).
- Definición de documentos fundacionales en `specs/`: misión del producto, stack tecnológico (Node.js v24+, Express, TypeScript, Vue 3, Drizzle ORM, PostgreSQL y Hugging Face Inference), constitución del software y roadmap de desarrollo.
- Reglas automatizadas de cumplimiento de la constitución (`specs/constitution.rules.json`) para escaneo de secretos y logs.
