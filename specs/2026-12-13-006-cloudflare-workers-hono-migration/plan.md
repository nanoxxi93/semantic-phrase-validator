# Plan de Implementación Técnico: Migración a Cloudflare Workers + Hono

## Información general sobre la arquitectura
La arquitectura pasa de dos despliegues separados (Cloudflare Worker estático para SPA + contenedor Node/Express en Fly.io) a un **único Cloudflare Worker (`semantic-phrase-validator`)** con **Workers Static Assets**:
- Las peticiones que coinciden con `/api/*` ejecutan primero el entrypoint del Worker (`backend/src/worker.ts`) mediante `run_worker_first: ["/api/*"]`.
- `worker.ts` valida el `env` de Cloudflare por request/configuración, instancia el cliente HTTP serverless de Neon (`drizzle-orm/neon-http`) y delega en la aplicación **Hono** (`backend/src/app.ts`), reutilizando por isolate el caché LRU de embeddings.
- El proveedor de Cloudflare (`CloudflareEmbeddingProvider`) usa el binding nativo `env.AI` con `gateway: { id: env.CLOUDFLARE_GATEWAY_ID }` cuando está disponible, y conserva el modo REST para scripts CLI (`npm run test:cf`).
- El resto de rutas sirven los archivos estáticos de `frontend/dist` mediante `ASSETS` con `not_found_handling: "single-page-application"`, permitiendo al frontend operar en same-origin (`"/api"`).

## Pila tecnológica y decisiones clave
- **Hono como framework HTTP Web Standard:**
  - **Por qué:** Cero dependencias Node, soporte nativo para `fetch(request, env, ctx)`, middlewares oficiales (`hono/secure-headers`, `hono/cors`, `hono/body-limit`) y testing directo con `app.request(...)`.
  - **Alternativas consideradas:** `itty-router` (menos ergonomía de middlewares/headers) o `nodejs_compat` con Express (sobrecarga innecesaria y acoplamiento a Node).
  - **Requisitos No Funcionales cubiertos:** RNF-1, RNF-2, RNF-4.
- **Neon HTTP (`@neondatabase/serverless` + `drizzle-orm/neon-http`):**
  - **Por qué:** Consultas SQL sin estado vía HTTPS compatibles con el ciclo de vida efímero de cada request en Workers sin pools TCP. `pg` y `dotenv` quedan únicamente en `devDependencies` para `drizzle-kit`, `migrate.ts` y tests locales con Docker.
  - **Alternativas consideradas:** `pg` + `nodejs_compat` + Hyperdrive (requiere aprovisionar Hyperdrive adicional; `neon-http` funciona directo a costo \$0).
  - **Requisitos No Funcionales cubiertos:** RNF-1, RNF-2.
- **Rate Limiting dual (`ratelimits` binding GA + fallback por isolate):**
  - **Por qué:** Los bindings `ratelimits` de Cloudflare aplican cuotas en el edge a costo \$0; el fallback en memoria por isolate garantiza pruebas deterministas en Vitest y compatibilidad si el binding no está definido.
  - **Alternativas consideradas:** Solo mapa en memoria (no protege entre PoPs/isolates distintos) o Durable Objects (mayor complejidad para el MVP).
  - **Requisitos No Funcionales cubiertos:** RNF-1, RNF-3, RNF-4.
- **Workers AI binding `env.AI` + AI Gateway + fallback REST:**
  - **Por qué:** Elimina saltos de autenticación REST en producción aprovechando el binding directo `env.AI.run(..., { gateway: { id } })`, manteniendo compatibilidad con `npm run test:cf` en Node.
  - **Alternativas consideradas:** Solo REST (requiere secretos extra y latencia de auth en cada llamada) o solo binding (rompería los scripts CLI locales).
  - **Requisitos No Funcionales cubiertos:** RNF-1, RNF-3.

## Secuencia de implementación
1. Actualizar gobernanza SDD (`specs/constitution.md`, `specs/tech-stack.md`, `specs/roadmap.md`) y crear los artefactos de la spec `006`.
2. Instalar dependencias (`hono`, `@neondatabase/serverless`, `wrangler`, `@cloudflare/workers-types`) y mover dependencias Node solo-CLI (`pg`, `dotenv`) a `devDependencies`, eliminando `express`, `helmet`, `cors`, `express-rate-limit` y `supertest`.
3. Refactorizar `config/env.ts`, `db/index.ts`, `controllers/phrase.schemas.ts` y `providers/cloudflareEmbeddingProvider.ts` eliminando lecturas top-level de `process.env` y dependencias de `fs`/`path`/`dotenv` en el runtime.
4. Migrar la capa HTTP (`middlewares/*`, `controllers/*`, `routes/phraseRoutes.ts`, `app.ts`) a Hono e implementar `backend/src/worker.ts`.
5. Crear `wrangler.jsonc`, generar tipos con `wrangler types`, ajustar `frontend/src/config/env.ts`, `frontend/.env.example`, `frontend/vite.config.ts` y los scripts de `package.json`.
6. Migrar tests de integración HTTP a `app.request(...)`, agregar pruebas unitarias del Worker/Hono/env/AI binding, ejecutar suites completas, `typecheck`, `wrangler deploy --dry-run`, `validate_sdd.py` y `check_constitution.py`.

## Comprobación de la Constitución
- [x] **Estándares Tecnológicos:** Cumplido — Constitución y `tech-stack.md` actualizados previamente conforme a la Sección 5; arquitectura en capas preservada.
- [x] **Seguridad y Privacidad:** Cumplido — Secretos fuera de `wrangler.jsonc` y código fuente (`wrangler secret put` / `.dev.vars`); `secureHeaders` y CORS estricto; cero `console.log(`.
- [x] **Principios de UX y Rendimiento:** Cumplido — Eliminación de cold start en Worker edge y operación same-origin `/api` en el frontend.
- [x] **Estándares de Codificación y TDD:** Cumplido — TypeScript `"strict": true` sin `any`, pruebas unitarias y de integración HTTP deterministas con `MockEmbeddingProvider`.

## Suposiciones y preguntas abiertas
- **Suposición 1**: La base de datos Neon en `sa-east-1` tiene accesible su endpoint HTTP serverless estándar para `@neondatabase/serverless` con la `DATABASE_URL` actual.
- **Suposición 2**: El dominio `semantic-phrase-validator.harima.top` pertenece a la misma cuenta/zona de Cloudflare donde se ejecutará `wrangler deploy`.
- **Pregunta abierta 1**: Al ejecutar `wrangler deploy` por primera vez tras esta migración, si `semantic-phrase-validator.harima.top` ya tenía un Worker/ruta previo de solo assets, habrá que confirmar que el despliegue reemplaza o actualiza el Worker `semantic-phrase-validator` existente sin conflictos DNS.
