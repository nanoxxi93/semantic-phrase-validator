# Hoja de ruta (Roadmap)

> **Versión publicada:** Ninguna  
> **Estado actual:** Fase 6 (006-cloudflare-workers-hono-migration) en curso — Migración del backend a Cloudflare Workers + Hono y unificación con Static Assets

---

## Fase 0: Inicialización del Proyecto y Constitución (Completada)
Establecimiento de las bases metodológicas, arquitectura técnica y gobernanza bajo Spec-Driven Development (SDD).
- [x] Inicialización del repositorio y eliminación de placeholders en documentos de gobernanza.
- [x] Definición de la visión de producto y flujo de valor en `specs/mission.md`.
- [x] Selección del stack tecnológico y decisiones de ingeniería en `specs/tech-stack.md`.
- [x] Redacción de estándares innegociables y reglas arquitectónicas en `specs/constitution.md` y `specs/constitution.rules.json`.
- [x] Verificación de cumplimiento automatizado mediante scripts de auditoría (`check_constitution.py` y `validate_sdd.py`).

---

## Fase 1: `001-core-semantic-engine` (Motor Semántico y Persistencia Base - Completada)
Construcción del núcleo matemático, la capa de persistencia en PostgreSQL con Drizzle ORM y la integración de embeddings con Hugging Face.
- [x] Configuración del entorno de base de datos PostgreSQL local con Docker Compose.
- [x] Definición del esquema Drizzle ORM para la tabla `phrases` (`id`, `text`, `embedding` en `JSONB`, `similarity_score`, `similar_to_id`, `validation_status`, `created_at`).
- [x] Generación y ejecución de migraciones iniciales con `drizzle-kit`.
- [x] Implementación de la utilidad pura de cálculo de similitud coseno (`calculateCosineSimilarity`) en `utils/`.
- [x] Definición de la interfaz abstracta `EmbeddingProvider`.
- [x] Implementación del proveedor concreto `HuggingFaceEmbeddingProvider` utilizando `@huggingface/inference` y el modelo `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`.
- [x] Pruebas unitarias completas con Vitest para el cálculo de similitud coseno (casos límite: ortogonalidad, coincidencia idéntica, vectores nulos) y mock determinista del proveedor.

---

## Fase 2: `002-phrase-validation-api` (API REST y Lógica de Negocio - Completada)
Implementación de la capa de servicios, validación de esquemas Zod, endpoints HTTP en Express y manejo centralizado de errores.
- [x] Configuración de variables de entorno con esquema de validación Zod (`DATABASE_URL`, `HF_TOKEN`, `HF_MODEL`, `SIMILARITY_THRESHOLD`, `PORT`, `TRUST_PROXY`, `EMBEDDING_CACHE_TTL_SECONDS`, `RATE_LIMIT_*`, `CORS_ORIGINS`).
- [x] Implementación de `PhraseRepository` con Drizzle para operaciones CRUD de frases, ordenamiento determinista, lectura de vectores y resolución de auto-joins.
- [x] Implementación de `PhraseService` con la lógica de negocio:
  - Cortocircuito exacto de texto con 0 llamadas a IA (score 1.0000).
  - Consulta y almacenamiento en caché LRU de embeddings (`lru-cache`).
  - Inferencia con Hugging Face y cálculo de similitud coseno contra catálogo.
  - Determinación de duplicados y asociación de metadatos (`similar_to_id`, `similarity_score`).
- [x] Creación de endpoints REST con validación Zod y arquitectura modular:
  - `POST /api/phrases/validate`: pre-validación informativa con score más afín y frase causante.
  - `POST /api/phrases`: persistencia como `UNIQUE` o `CONFIRMED_DUPLICATE` (bloqueo 409 si no confirmada).
  - `GET /api/phrases`: consulta paginada determinista (`created_at DESC, id DESC`) con filtro de estado y exclusión del vector.
  - `GET /api/health`: sonda ultraligera de salud para Fly.io y Docker.
- [x] Middlewares de hardening (`helmet`, `cors`), rate limiting por IP real (`trust proxy`), Content-Type validator (415) y manejo canónico de errores.
- [x] Pruebas de integración automatizadas con Vitest y `supertest` cubriendo el flujo completo de validación y persistencia.

---

## Fase 2.1: `002-1-app-composition-root` (Refactorización de Ensamblaje en app.ts y Pureza de Rutas - Completada)
Refactorización de la arquitectura de ensamblaje (Composition Root) del backend, centralizando la instanciación de dependencias en `createApp()` de `src/app.ts` y purificando `src/routes/phraseRoutes.ts`.
- [x] [`002.1-app-composition-root`](2026-10-21-002-1-app-composition-root/) — Centralización del Composition Root en Express Core (`app.ts`) y pureza de rutas.

---

## Fase 3: `003-phrase-validator-ui` (Interfaz de Usuario Reactiva - Completada)
Construcción de la interfaz SPA con Vue 3, Vite y Tailwind CSS, implementando la máquina de estados de validación y la experiencia de usuario completa.
- [x] Inicialización del frontend con Vue 3 (Composition API, `<script setup>`, TypeScript) y Tailwind CSS.
- [x] Creación del composable `usePhraseValidation` para gestionar el ciclo de estados:
  - Estados: *idle*, *validating*, *unique_approved*, *duplicate_informative*, *duplicate_warning*, *saving*, *error*.
- [x] Creación del composable `usePhraseCatalog` para consultar y sincronizar el listado histórico de frases.
- [x] Componente `PhraseForm`: campo de entrada para oraciones cortas con botón de acción interactivo.
- [x] Componente `DuplicateAlertCard`: alerta visual que informa la detección de duplicado potencial, mostrando la frase más similar encontrada, el puntaje porcentual de afinidad y botones de acción ("Confirmar Guardado" / "Cancelar") según el estado.
- [x] Componente `PhraseList`: listado de frases guardadas con badges visuales de estado (`UNIQUE` en verde, `CONFIRMED_DUPLICATE` en ámbar), fecha y puntaje de similitud asociado.
- [x] Manejo de feedback visual: estados de carga con debounce de 150 ms para evitar FLS, deshabilitación de botones durante inferencia y mensajes de error amigables si falla el servicio de IA.

---

## Fase 4: `004-documentation-and-evidence` (Documentación, Script SQL y Evidencia de IA - Completada)
Consolidación final del proyecto, verificación integral de calidad, arquitectura documental modular y evidencias reproducibles.
- [x] Documentación jerárquica en 3 portales: `README.md` en raíz, `backend/README.md` y `frontend/README.md`.
- [x] Diagramas de arquitectura en ASCII y justificación de decisiones de ingeniería (cálculo en memoria, proyección SQL sin vectores, caché LRU de embeddings).
- [x] Script SQL consolidado e idempotente `scripts/schema.sql` con soporte para ejecución nativa o vía `docker exec`.
- [x] Registro y verificación de evidencias de inferencia con Hugging Face (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`) con comando ejecutable `npm run test:hf`.
- [x] Comandos unificados de ciclo de vida en monorepo (`test:monorepo`, `typecheck`, `db:migrate`, `test:hf`).
- [x] Auditoría de cierre: verificación de cero infracciones constitucionales y pase de la suite completa de tests automatizados (101 tests).

---

## Tareas Sueltas

### En curso
- [006-cloudflare-workers-hono-migration](2026-12-13-006-cloudflare-workers-hono-migration/) — Migración del backend de Fly.io (Express + Node) a Cloudflare Workers (Hono + `@neondatabase/serverless` + `env.AI`), unificando SPA y API bajo `semantic-phrase-validator.harima.top`.

### Completadas
- [005-cloudflare-workers-ai-embeddings](2026-11-10-005-cloudflare-workers-ai-embeddings/) — Integración de Cloudflare Workers AI con modelo BGE-M3 (`@cf/baai/bge-m3`) como proveedor de embeddings de capa gratuita, soporte para 1024 dimensiones, similitud dinámica y refinamiento de frontend.
- [004-documentation-and-evidence](2026-10-21-004-documentation-and-evidence/) — Documentación integral del monorepo, guía de ejecución local, script SQL consolidado, evidencia de inferencia con Hugging Face y auditoría de cierre para el despliegue del sistema (Fase 4).
- [003-phrase-validator-ui](2026-10-21-003-phrase-validator-ui/) — Interfaz de usuario reactiva con Vue 3, Vite y Tailwind CSS, implementando la máquina de estados de validación semántica, alertas de duplicados y catálogo paginado (Fase 3).
- [002.1-app-composition-root](2026-10-21-002-1-app-composition-root/) — Centralización del Composition Root en Express Core (`app.ts`) y pureza de rutas.
- [002-phrase-validation-api](2026-10-21-002-phrase-validation-api/) — API REST con Express, servicios de validación semántica, persistencia relacional paginada, caché LRU, rate limiting y manejo centralizado de errores (Fase 2).
- [001-core-semantic-engine](2026-10-20-001-core-semantic-engine/) — Motor semántico de cálculo de similitud coseno, abstracción de embeddings con Hugging Face y persistencia base en PostgreSQL (Fase 1).

### En main, sin versión todavía
- Gobernanza fundacional (`specs/mission.md`, `specs/tech-stack.md`, `specs/constitution.md`, `specs/constitution.rules.json`, `specs/roadmap.md`).

### Después de la 1.0.0
- Migración a extensión `pgvector` en PostgreSQL para búsqueda vectorial indexada mediante HNSW / IVFFlat en catálogos de alta escala.
- Soporte para ajuste dinámico del umbral de similitud directamente desde un panel de ajustes en la interfaz de usuario.
