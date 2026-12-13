# Semantic Phrase Validator

Aplicación web Fullstack AI tipo lista de oraciones cortas con detección proactiva de duplicados semánticos previos a la persistencia. La solución analiza el significado conceptual de cada frase mediante embeddings densos (**Cloudflare Workers AI BGE-M3** de 1024 dimensiones o **Hugging Face MiniLM-L12-v2** de 384 dimensiones) y cálculo de similitud coseno frente a un umbral configurable (`0.80`), permitiendo al usuario pre-validar oraciones, recibir alertas visuales y confirmar o cancelar el guardado de duplicados.

El proyecto está construido como un **monorepo unificado** bajo la metodología **Spec-Driven Development (SDD)**, desplegable en un único **Cloudflare Worker** (`https://semantic-phrase-validator.harima.top`) con **Workers Static Assets** y **Hono**, logrando cero cold start a costo \$0.

---

## 🧭 Navegación Rápida del Monorepo

Para documentación detallada y especializada por área, consulta:

- 🖥️ **[Portal Frontend (SPA en Vue 3)](./frontend/README.md):** Arquitectura de componentes, Tailwind CSS, máquina de estados (`usePhraseValidation`), selector multi-modelo, catálogo reactivo y pruebas con Vue Test Utils.
- ⚙️ **[Portal Backend (Hono en Cloudflare Workers)](./backend/README.md):** Catálogo de endpoints REST, validación Zod, persistencia con Drizzle ORM, caché LRU y scripts de prueba de IA.
- 📐 **[Especificaciones y Gobernanza SDD](./specs/README.md):** Metodología Spec-Driven Development, misión del producto, constitución, decisiones técnicas y hoja de ruta.

---

## 🛠️ Pila Tecnológica

| Capa | Tecnología | Justificación Técnica |
|---|---|---|
| **Plataforma Edge** | Cloudflare Workers + Workers Static Assets | Ejecución unificada (SPA + `/api/*`) bajo el mismo dominio sin cold starts ni costos fijos. |
| **Frontend** | Vue 3 (`<script setup>`, TypeScript) + Vite | Reactividad atómica, encapsulación de lógica en composables y build estático servido por `ASSETS`. |
| **Estilos UI** | Tailwind CSS v3 | Construcción declarativa con clases utilitarias y cero estilos CSS redundantes. |
| **Backend HTTP** | Hono + TypeScript (Web Standard) | Framework ultraligero nativo para `fetch(request, env, ctx)` con `secureHeaders`, `cors` y `bodyLimit` sin dependencias Node. |
| **Validación de Datos** | Zod | Esquemas tipados para runtime (payloads, query params y `validateEnv`) e inferencia estática en TypeScript (`"strict": true`). |
| **Base de Datos** | PostgreSQL 17 (Neon) + Drizzle ORM (`@neondatabase/serverless` + `drizzle-orm/neon-http`) | Driver HTTP serverless sin estado compatible con Workers; `drizzle-kit` y `pg` (solo dev) mantienen migraciones locales reproducibles. |
| **Motores de IA** | Cloudflare Workers AI (`@cf/baai/bge-m3`, 1024d) + AI Gateway y Hugging Face (`MiniLM-L12-v2`, 384d) | Binding nativo `env.AI` en producción con fallback REST para CLI y soporte multi-modelo aislado por columna `embedding_model`. |
| **Rate Limiting** | Cloudflare Rate Limiting bindings (`ratelimits`) + fallback en memoria | Cuotas por IP en el edge (`30 req/60s` inferencia, `100 req/60s` lectura) y limitador por isolate en Vitest/dev. |
| **Caché en Memoria** | `lru-cache` | Almacenamiento LRU por isolate para reutilizar vectores entre validación y guardado y ahorrar neuronas/cuota. |
| **Testing** | Vitest + `@vue/test-utils` + Hono `app.request()` | Pruebas unitarias, HTTP Web Standard y de componentes Vue sin llamadas de red externas. |
| **Contenedores (Local)** | Docker Compose | Contenedor local opcional de PostgreSQL 17 para desarrollo offline y pruebas de integración. |

---

## 📋 Prerrequisitos de Sistema

- **Node.js:** Versión LTS `>= 20.19.0` o `v24.x` ([nodejs.org](https://nodejs.org/)).
- **npm:** Versión `>= 10.x`.
- **Cuenta de Cloudflare (para `wrangler dev` con `env.AI` y `wrangler deploy`):** Autenticada con `npx wrangler login`.
- **Base de datos PostgreSQL:** Instancia en **Neon** (recomendado para Worker/HTTP) o contenedor local con **Docker Compose** para migraciones/tests locales.
  > *Nota:* Para ejecutar las suites unitarias y de frontend (`npm run test:unit` y `npm run test:frontend`), **no se requiere conexión a internet, base de datos ni credenciales de IA**, ya que se utilizan `MockEmbeddingProvider` y repositorios simulados.

---

## 🚀 Guía de Instalación y Puesta en Marcha Rápida

### 1. Clonar el repositorio e instalar dependencias
```bash
git clone <url-del-repositorio>
cd semantic-phrase-validator

npm install
```

### 2. Configurar variables de entorno

El Worker en Cloudflare **no usa `.env`**: recibe sus variables públicas desde [`wrangler.jsonc`](./wrangler.jsonc) y sus secretos desde **`.dev.vars`** (en local) o `wrangler secret put` (en producción). Los archivos `.env` solo se usan para scripts CLI en Node.js (`db:migrate`, `test:cf`, `test:hf`, tests de integración):

1. **Para el Worker local (`wrangler dev`):** crea `.dev.vars` en la raíz del proyecto:
   ```ini
   DATABASE_URL=postgresql://usuario:password@ep-xxx.sa-east-1.aws.neon.tech/neondb?sslmode=require
   # Opcional (solo si deseas habilitar también el modelo de Hugging Face):
   # HF_TOKEN=hf_tu_token
   ```
2. **Para migraciones y scripts CLI (`backend/.env`, opcional si usas Docker o CLI):**
   ```powershell
   # Windows PowerShell
   Copy-Item backend\.env.example backend\.env
   ```
   ```bash
   # Linux / macOS / Git Bash
   cp backend/.env.example backend/.env
   ```
3. **Frontend (`frontend/.env`, opcional):** en desarrollo y producción usa same-origin (`/api`) por defecto cuando `VITE_API_BASE_URL` está vacío o ausente.

### 3. Inicializar Base de Datos y Migraciones
- **Con Neon (remoto) o Postgres local:** asegúrate de tener `DATABASE_URL` en `backend/.env` (o en tu entorno) y ejecuta:
  ```bash
  npm run db:migrate
  ```
- **Opcional con Docker Compose local (PostgreSQL 17):**
  ```bash
  docker compose up -d
  npm run db:migrate
  # Alternativa SQL directa sin Node:
  # docker exec -i semantic_phrases_postgres psql -U postgres -d semantic_phrases < scripts/schema.sql
  ```

### 4. Iniciar la Aplicación en Modo Desarrollo
Ejecuta desde la raíz del monorepo:
```bash
npm run dev
```

Esto inicia en paralelo:
- 🌐 **Frontend (Vite + proxy `/api`):** [http://localhost:5173](http://localhost:5173)
- ⚙️ **Cloudflare Worker (`wrangler dev`):** [http://localhost:8787](http://localhost:8787) (Sonda de salud en `http://localhost:8787/api/health`)

---

## 🔐 Configuración y Variables de Entorno

### A. Cloudflare Worker ([`wrangler.jsonc`](./wrangler.jsonc) + `.dev.vars` / Secrets)

| Nombre | Origen | Valor por Defecto | Propósito |
|---|---|---|---|
| `DATABASE_URL` | Secreto (`wrangler secret put` / `.dev.vars`) | — (obligatorio) | Cadena de conexión PostgreSQL (Neon). |
| `AI` | Binding en `wrangler.jsonc` | `env.AI` | Binding nativo a Cloudflare Workers AI (no requiere API token en el Worker). |
| `ASSETS` | Binding en `wrangler.jsonc` | `frontend/dist` | Sirve la SPA Vue 3; `/api/*` ejecuta primero al Worker (`run_worker_first`). |
| `INFERENCE_RATE_LIMITER` / `READ_RATE_LIMITER` | Bindings `ratelimits` | `30/60s` y `100/60s` | Cuotas por IP en el edge. |
| `EMBEDDING_PROVIDER` | `vars` en `wrangler.jsonc` | `cloudflare` | Proveedor predeterminado (`cloudflare` o `huggingface`). |
| `CLOUDFLARE_MODEL` | `vars` en `wrangler.jsonc` | `@cf/baai/bge-m3` | Modelo Workers AI (1024 dimensiones). |
| `CLOUDFLARE_GATEWAY_ID` | `vars` en `wrangler.jsonc` | `semantic-phrase-validator` | ID de AI Gateway asociado a las llamadas `env.AI.run`. |
| `HF_MODEL` | `vars` en `wrangler.jsonc` | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | Modelo alternativo de Hugging Face (384 dimensiones). |
| `HF_TOKEN` | Secreto (opcional) | — | Requerido solo si `EMBEDDING_PROVIDER=huggingface` o si se habilita ese modelo. |
| `SIMILARITY_THRESHOLD` | `vars` en `wrangler.jsonc` | `0.80` | Umbral mínimo de similitud coseno para alertar duplicado. |
| `EMBEDDING_CACHE_TTL_SECONDS` | `vars` en `wrangler.jsonc` | `3600` | TTL de la caché LRU por isolate (1 hora). |
| `CORS_ORIGINS` | `vars` en `wrangler.jsonc` | `https://semantic-phrase-validator.harima.top,http://localhost:5173,http://localhost:8787` | Orígenes cross-origin permitidos (same-origin permitido automáticamente). |

### B. Scripts CLI (`backend/.env`)
Los comandos Node.js (`npm run db:migrate`, `npm run test:cf`, `npm run test:hf`, `npm run test:integration`) leen `backend/.env`. Para `npm run test:cf` fuera del Worker se requieren `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN` porque no hay binding `env.AI`.

### C. Frontend (`frontend/.env`)
| Variable | Valor Predeterminado | Propósito |
|---|---|---|
| `VITE_API_BASE_URL` | `""` → `/api` | En producción y con el proxy de Vite resuelve automáticamente a `/api` (same-origin). |

---

## 🏗️ Arquitectura del Sistema

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│              CLOUDFLARE WORKER UNIFICADO (semantic-phrase-validator.harima.top)        │
│                                                                                        │
│   Peticiones HTML / estáticos ──▶ Workers Static Assets (SPA Vue 3 + Tailwind CSS)     │
│   Peticiones /api/*           ──▶ backend/src/worker.ts (run_worker_first: ["/api/*"]) │
│                                        │                                               │
│                                        ▼                                               │
│                         Hono App (secureHeaders, cors, bodyLimit, rateLimiter)         │
│                                        │                                               │
│                                        ▼                                               │
│                       Controllers (Zod) ──▶ PhraseService (Caché LRU + Similitud)      │
│                                        │                                               │
│                    ┌───────────────────┴───────────────────┐                           │
│                    ▼                                       ▼                           │
│       PhraseRepository (Drizzle)              EmbeddingProvider                        │
│        (@neondatabase/serverless)        (env.AI + Gateway / Hugging Face)             │
└────────────────────┬───────────────────────────────────────┬───────────────────────────┘
                     ▼                                       ▼
          ┌─────────────────────┐                 ┌──────────────────────────┐
          │   PostgreSQL Neon   │                 │  Cloudflare Workers AI   │
          │     (sa-east-1)     │                 │  (@cf/baai/bge-m3 1024d) │
          └─────────────────────┘                 └──────────────────────────┘
```

### Decisiones de Ingeniería Destacadas
1. **Unificación Same-Origin en Workers Static Assets:** El frontend estático (`frontend/dist`) y la API Hono viven bajo el mismo Worker (`semantic-phrase-validator.harima.top`), eliminando preflights CORS en producción y cold starts de contenedores.
2. **Aislamiento de Catálogo por Modelo (`embedding_model`):** Permite alternar entre BGE-M3 (1024d) y MiniLM (384d) desde la UI sin mezclar vectores de distinta dimensionalidad.
3. **Optimización Dual: Cortocircuito Léxico y Caché LRU:** Coincidencias exactas normalizadas retornan `1.0000` sin llamadas a IA; consultas repetidas reutilizan la caché LRU en memoria del isolate.
4. **Hardening Web Standard:** Límite de payload de **10 KB** (`413 PAYLOAD_TOO_LARGE`), validación estricta `application/json` (`415`), cabeceras `secureHeaders` y rate limiting en el edge (`429`).

---

## 🧪 Pruebas Automatizadas, Auditoría SDD y Despliegue

```bash
# Pruebas unitarias del backend (66 tests: Hono, Worker, env, similitud, caché, providers)
npm run test:unit

# Pruebas unitarias y de componentes Vue 3 (52 tests)
npm run test:frontend

# Verificación estricta de tipos (backend + frontend)
npm run typecheck

# Validación de empaquetado de producción (build frontend + wrangler deploy --dry-run)
npm run cf:deploy:dry

# Auditorías SDD y constitucionales
npm run validate:sdd
npm run check:constitution
```

*(Adicionalmente, `npm run test:integration` ejecuta pruebas de integración HTTP + DB contra una base de datos Postgres de prueba configurada en `DATABASE_URL` y `NODE_ENV!=production`.)*

### Despliegue a Producción en Cloudflare

```bash
# 1. Cargar secretos (solo la primera vez o al rotarlos)
npx wrangler secret put DATABASE_URL
# Opcional si deseas usar también Hugging Face:
# npx wrangler secret put HF_TOKEN

# 2. Compilar frontend y desplegar Worker unificado
npm run build:frontend
npx wrangler deploy
```

---

## 🔧 Solución de Problemas (Troubleshooting)

- **`Service configuration error` (HTTP 500) en `wrangler dev` o producción:** Verifica que `DATABASE_URL` esté definido en `.dev.vars` (en local) o cargado con `npx wrangler secret put DATABASE_URL` (en producción).
- **`wrangler dev` no conecta con Workers AI (`env.AI`):** Ejecuta `npx wrangler login` para autenticar tu sesión local de Wrangler con tu cuenta de Cloudflare.
- **El frontend en build de producción sigue apuntando a `localhost:3000`:** Revisa si existe un archivo `frontend/.env` local con una URL antigua y déjalo con `VITE_API_BASE_URL=` vacío antes de correr `npm run build:frontend`.
- **Migraciones o `test:cf` no encuentran variables:** Estos comandos corren en Node.js fuera de Wrangler y leen `backend/.env` (ver [`backend/.env.example`](./backend/.env.example)).
