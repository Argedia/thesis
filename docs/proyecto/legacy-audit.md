# Auditoría de compatibilidad pre-release

Fecha de cierre: 2026-10-14.

## Alcance y criterio

Se revisaron código de aplicación, workspaces, fixtures, estilos, documentación operativa, claves locales y rutas de deserialización. El repositorio aún no tiene usuarios ni datos publicados que obliguen a conservar formatos anteriores. La historia permanece disponible en Git; no se mantienen artefactos sin consumidor dentro del producto.

## Inventario y decisión

| Elemento encontrado | Categoría | Consumidor comprobado | Decisión |
|---|---|---|---|
| `campaign-worlds.legacy.json` | D, artefacto histórico | Ninguno; solo una nota documental | Eliminado. `campaign-worlds.json` es la única definición activa. |
| Documento de editor v2 y payload `{ blocks }` sin versión | A, compatibilidad eliminable | Ningún fixture ni contenido vigente; todos los starters usan v3 | Lectores eliminados. Formatos distintos de v3 fallan explícitamente. |
| `migrateEditorBlocksToProgram` | C, nombre anticuado | Conversión activa AST ↔ bloques | Renombrado a `editorBlocksToProgram`; no es migración histórica. |
| Bloques visuales del editor DOM | B, proyección activa | Render, drag/drop, slots, paleta y roundtrip | Conservados y documentados como proyección visual de `EditorDocument`. |
| `forbiddenBlocks` y conversión desde `blockLimits` | A, contrato duplicado | Todos los niveles actuales ya usan `blockLimits` | Eliminado de tipos, parser, UI, editor, contrato y fixtures. |
| Mapa `LEGACY_KIND_TO_LIMIT_KEYS` | C, nombre anticuado ligado al contrato anterior | Resolución activa de claves editoriales | Contrato anterior retirado; resolución actual queda basada en `BLOCK_LIMIT_KEYS`. |
| Alias de dificultad `easy`, `medium`, `hard` al importar | B, normalización activa de entrada | Importador de niveles externos | Conservado como interfaz de importación; renombrado sin término histórico. |
| `noLargerOnSmaller.structureIds` al importar | B, normalización activa de entrada | Importador convierte alcance por estructura | Conservado; expresa alcance, no una segunda versión persistida. |
| Migración automática de dos ejemplos antiguos del editor | A, compatibilidad eliminable | Solo almacenamiento local pre-release | Eliminada; clave de borradores cambia de v1 a v2 para comenzar limpia. |
| `.ide-output-line.primary` y `.muted` | D, CSS sin consumidor | Ninguna clase producida por TS/TSX | Eliminadas; siguen las clases `console-*` activas. |
| `VITE_SUPABASE_ANON_KEY` | A, fallback de configuración | Solo fallback; despliegue y ejemplo usan publishable key | Eliminado. Frontend acepta únicamente `VITE_SUPABASE_PUBLISHABLE_KEY`. |

No se encontraron casos de categoría E. Cualquier extensión futura deberá entrar con requisito, propietario y contrato propios.

## Efectos intencionales

- Borradores guardados bajo `visual-data-structures-editor-drafts-v1` dejan de cargarse. La aplicación usa `visual-data-structures-editor-drafts-v2`.
- Archivos de editor v2 o sin versión dejan de abrirse; producen error y el consumidor aplica su fallback seguro.
- Configuraciones que solo definan `VITE_SUPABASE_ANON_KEY` quedan no configuradas hasta adoptar publishable key.
- Niveles nuevos y incluidos expresan límites únicamente mediante `blockLimits`.

## Verificación

- búsquedas estáticas sin símbolos ni archivos retirados;
- 30 pruebas automatizadas pasan;
- roundtrip AST ↔ bloques permanece cubierto;
- build raíz y cinco workspaces pasan;
- todos los starters incluidos serializan documento v3;
- `campaign-worlds.json` es el único fixture de mundos consumido.
