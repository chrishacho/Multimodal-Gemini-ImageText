# DocTrace RAG

Aplicacion full-stack (sin Docker) para analisis de PDFs con RAG multimodal, trazabilidad completa del pipeline y respuestas estrictamente grounded en evidencia documental.

## Funcionalidades principales
- Subida de PDF (`/upload`) con validacion de tipo y tamano.
- Procesamiento asincrono del documento (`/processing`) con estados por fase.
- Extraccion de texto por pagina y referencias visuales por pagina.
- Chunking semantico con metadatos (paginas, orden, seccion, posicion aproximada).
- Embeddings con `gemini-embedding-2-preview` (adapter desacoplado) + fallback determinista local.
- Retrieval con top-k configurable, score hibrido (vectorial + lexico), umbral minimo y fallback automatico cuando `sqlite-vec` no esta disponible.
- Respuesta grounded (`/ask`) con `answer`, `evidence`, `pages`, `chunkIds`, `relatedImages`, `confidence`, `notFoundInDocument`.
- Vistas tecnicas para auditoria: `/document/[id]/chunks` y `/document/[id]/debug`.

## Arquitectura
Arquitectura por capas en una unica app Next.js App Router:
- UI: rutas, componentes, hooks, cliente API.
- Application: casos de uso (`upload`, `start processing`, `ask`, queries debug/chunks).
- Domain: contratos, tipos, reglas de chunking/retrieval/grounding.
- Infrastructure: Prisma, parser PDF, adapters IA, index vectorial, storage local, pipeline tracker.

Flujo general:
1. Upload (persistencia archivo + registro DB).
2. Parse PDF por pagina + referencias visuales.
3. Chunking semantico.
4. Embeddings por chunk.
5. Indexacion vectorial (`sqlite-vec`) o fallback.
6. Retrieval.
7. Grounded answer con validacion server-side.
8. Persistencia de trazabilidad (pasos, tiempos, errores, hits, evidencia).

## Stack tecnico y justificacion
- Next.js App Router + React + TypeScript strict: backend y frontend en un solo runtime local con tipado end-to-end.
- SQLite + Prisma: esquema reproducible y mantenimiento sencillo en local.
- Zod: validacion estricta de contratos API.
- `pdfjs-dist`: extraccion real de texto por pagina.
- `@google/genai`: integracion directa con Gemini.
- `sqlite-vec` (con fallback): vector search local cuando la extension esta disponible.
- Vitest: tests unitarios e integracion rapidos.

## Por que SQLite es buena eleccion aqui
- Cero infraestructura adicional en desarrollo.
- Persistencia transaccional suficiente para v1.
- Encaja muy bien con trazabilidad completa.
- Portabilidad simple (archivo unico).

## Estructura de carpetas
```text
app/
  api/documents/*
  page.tsx
  upload/page.tsx
  processing/page.tsx
  ask/page.tsx
  document/[id]/chunks/page.tsx
  document/[id]/debug/page.tsx

src/
  config/env.ts
  server/{prisma,http,storage}.ts
  modules/
    document/{application,infrastructure}
    pipeline/{domain,application,infrastructure}
    retrieval/{domain,application,infrastructure}
    qa/{domain,application,infrastructure}
    shared/domain/contracts.ts
  ui/{components,hooks,api-client,types}

prisma/
  schema.prisma
  migrations/*
  seed.ts
  sqlite-vec-optional.sql

tests/
  unit/*
  integration/*
  fixtures/*
```

## Variables de entorno
Usa `.env.example` como plantilla.

- `DATABASE_URL`
- `GEMINI_API_KEY`
- `EMBEDDING_PROVIDER`
- `EMBEDDING_MODEL`
- `EMBEDDING_DIMENSIONS`
- `NORMALIZE_EMBEDDINGS`
- `EMBEDDING_NORMALIZATION_MODE`
- `GEMINI_EMBED_MODEL` (alias legacy opcional)
- `GEMINI_GENERATION_MODEL`
- `STORAGE_ROOT`
- `MAX_UPLOAD_MB`
- `RETRIEVAL_TOP_K_DEFAULT`
- `RETRIEVAL_TOP_K_MAX`
- `RETRIEVAL_MIN_SCORE`
- `RETRIEVAL_LEXICAL_WEIGHT`
- `VISUAL_RERANK_TOP_K`
- `VISUAL_RERANK_MIN_SCORE`
- `VISUAL_RERANK_NON_VISUAL_BONUS`
- `VISUAL_RERANK_VISUAL_INTENT_DISCOUNT`
- `VISUAL_VERIFY_STRICT`
- `VISUAL_VERIFY_MIN_CONFIDENCE`
- `VISUAL_VERIFY_MAX_IMAGES`
- `EMBEDDING_CONCURRENCY`
- `ENABLE_SQLITE_VEC`
- `ALLOW_VECTOR_FALLBACK`

## Instalacion y ejecucion local
1. Instalar dependencias:
```bash
npm install
```
2. Copiar entorno:
```bash
cp .env.example .env
```
3. Generar cliente Prisma:
```bash
npm run prisma:generate
```
4. Sincronizar base SQLite local:
```bash
npx prisma db push
```
5. Ejecutar app:
```bash
npm run dev
```

## Migraciones
- Esquema principal: `prisma/migrations/20260324160000_init/migration.sql`
- Aplicar migraciones versionadas:
```bash
npm run prisma:deploy
```
- Alternativa local rapida:
```bash
npx prisma db push
```

## Pipeline del documento
Fases persistidas:
- `UPLOAD`
- `PARSE`
- `CHUNK`
- `EMBED`
- `INDEX`
- `READY`

Cada fase guarda estado, tiempos, metadata y errores controlados.

## Chunking strategy
- Segmentacion por parrafos y deteccion de encabezados.
- Tamano objetivo por tokens con solape corto.
- Metadatos por chunk: orden, paginas, seccion, position hint y estado de embedding.

## Retrieval strategy
- Embedding de pregunta.
- Top-k configurable.
- Scoring hibrido: similitud vectorial + cobertura lexica.
- Umbral minimo para rechazar evidencia debil.
- Persistencia de retrieval hits por consulta.
- Reranking visual posterior al retrieval textual:
  - Se evalua intencion visual de la pregunta.
  - Se puntuan imagenes candidatas con mezcla de:
    - similitud query<->embedding de imagen,
    - score del chunk recuperado,
    - score de asociacion chunk-imagen.
  - Solo se exponen `relatedImages` por encima de umbral.
- Verificacion visual estricta (segunda etapa):
  - Validacion imagen-a-imagen con Gemini usando pregunta + contexto de chunk.
  - En modo estricto (`VISUAL_VERIFY_STRICT=true`), solo pasan imagenes con `supported=true` y confianza >= `VISUAL_VERIFY_MIN_CONFIDENCE`.
  - Se guarda trazabilidad en debug dentro de `rawJson._debug.visualVerify`.
- Formato de embedding retrieval (sin `task_type`):
  - Query: `task: search result | query: {content}`
  - Documento: `title: {title} | text: {content}` (si no hay titulo: `title: none`)

## Migracion de embeddings (v2)
- Modelo objetivo: `gemini-embedding-2-preview`.
- La app guarda para cada embedding:
  - `model`
  - `dimension`
  - `version` (incluye hash de estrategia)
  - `createdAt`
- Si hay embeddings antiguos (`gemini-embedding-001` u otra dimension/version), la app detecta incompatibilidad y exige reprocesar el documento para evitar mezclar indices.
- Reindexado recomendado tras cambiar:
  - `EMBEDDING_MODEL`
  - `EMBEDDING_DIMENSIONS`
  - `EMBEDDING_NORMALIZATION_MODE`

## Anti-hallucination strategy
- Prompt con restriccion explicita al contexto recuperado.
- Respuesta estructurada validada con Zod.
- Validacion server-side de `chunkIds` y `pages` devueltos.
- Fallback explicito `notFoundInDocument=true` cuando la evidencia no alcanza.

## Como se muestran chunks y evidencias
- `/ask`: respuesta, evidencia, paginas, chunks y score.
- `/document/[id]/chunks`: lista navegable de chunks y metadatos.
- `/document/[id]/debug`: trazabilidad tecnica completa (pipeline, retrieval y salida persistida).

## Manejo de imagenes del PDF
- Registro de referencias visuales por pagina.
- Deteccion de referencias de imagen embebida cuando es viable.
- Referencia de contexto visual por pagina (`PAGE_SNAPSHOT` logico).
- Asociacion chunk-imagen por rango de paginas con score y razon.
- Embedding por imagen persistido en `VisualAssetEmbedding` para reranking por consulta.
- Si una pregunta no tiene intencion visual o no hay evidencia visual fuerte, no se fuerzan imagenes en la respuesta.

## API principal
- `POST /api/documents/upload`
- `POST /api/documents/{id}/process`
- `GET /api/documents/{id}/status`
- `GET /api/documents/{id}/chunks`
- `GET /api/documents/{id}/debug`
- `POST /api/documents/{id}/ask`
- `GET /api/documents/{id}/questions`

## Testing
Incluye:
- Unit tests de validacion.
- Unit tests de chunking.
- Unit tests de retrieval/ranking.
- Integration test del flujo principal (upload -> process -> ask).

Comandos:
```bash
npm run test
npm run lint
npm run typecheck
```

## Limitaciones actuales
- No hay OCR en esta version.
- La extraccion visual esta orientada a referencias y trazabilidad.
- `sqlite-vec` depende de soporte local (hay fallback automatico).
- El job runner es in-process (single-node), optimizado para local.

## Roadmap
1. Worker persistente y cola externa.
2. Snapshot/render visual real + OCR opcional.
3. Reranker dedicado.
4. Auth y multitenancy.
5. Export de auditoria por consulta.
