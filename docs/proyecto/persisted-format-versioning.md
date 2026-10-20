# Versionado de formatos persistidos

## Objetivo

Permitir que editor, niveles y campañas evolucionen después del release sin interpretar silenciosamente datos futuros con reglas antiguas.

Cada formato persistido debe distinguir entre:

- versión actual, validada directamente;
- versión anterior soportada, migrada de forma explícita;
- versión futura desconocida, rechazada con error;
- payload sin versión previo al release, tratado mediante una migración documentada.

## Contratos actuales

| Formato | Campo | Versión actual | Propietario | Estado |
|---|---|---:|---|---|
| Documento del editor | `version` | 3 | `program-editor-core` | Implementado; solo v3 antes del primer release |
| Nivel | `schemaVersion` | 1 | `game-system` + `storage` | Implementado |
| Mundo de campaña | `schemaVersion` | 1 | `storage` | Implementado |
| Borradores del editor | — | — | `level-editor-drafts` | Pendiente |
| Progreso local | — | — | `storage` | Pendiente |
| Preferencias UI | — | — | `storage` | Pendiente; bajo riesgo |
| Backup local | `version` | 1 | `SettingsScreen` | Implementado |

## Nivel v1

Fuente del tipo:

- `game-system/src/index.ts`
- `LEVEL_FORMAT_VERSION`
- `LevelDefinition.schemaVersion`

Responsabilidades:

- Todo nivel creado por la aplicación incluye `schemaVersion: 1`.
- El parser canónico exige `schemaVersion: 1`.
- El parser rechaza números distintos de la versión soportada.
- Niveles importados pasan por normalización antes de entrar al sistema.
- Niveles recuperados desde Supabase pasan por el mismo parser.

El importador de niveles externos acepta ausencia de versión y normaliza el contenido a v1; el parser canónico no la acepta.

## Mundo de campaña v1

Fuente del tipo:

- `storage/src/index.ts`
- `CAMPAIGN_WORLD_FORMAT_VERSION`
- `CampaignWorldDefinition.schemaVersion`

Responsabilidades:

- El parser exige `schemaVersion: 1`.
- Versiones futuras desconocidas se rechazan.
- Validación de nodos, edges, límites de grid y reglas de ramas ocurre después de parsear versión.

## Documento del editor v3

El formato vigente usa múltiples rutinas y `activeRoutineId`. Serialización nueva siempre produce v3. Como no existen usuarios ni contenido publicado, los lectores de v2 y del arreglo de bloques sin versión se retiraron antes del primer release. Cualquier versión distinta falla explícitamente.

## Regla para nuevas versiones

Para introducir versión siguiente:

1. conservar tipo de versión anterior;
2. crear función pura `migrateVnToVnPlus1`;
3. validar payload anterior antes de migrar;
4. validar resultado contra esquema nuevo;
5. añadir fixtures de ambas versiones;
6. probar migración y rechazo de versión futura;
7. serializar únicamente versión más reciente;
8. documentar pérdida o transformación de información.

No aplicar migraciones basadas únicamente en presencia accidental de campos cuando exista `schemaVersion`.

## Compatibilidad antes y después del release

Antes del primer release, los fixtures controlados del repositorio fueron convertidos para declarar su versión explícitamente. Solo el importador de niveles externos normaliza entradas sin versión.

Después del primer release:

- contenido nuevo debe incluir versión explícita;
- datos persistidos de usuario no deben descartarse silenciosamente;
- una versión soportada requiere migración antes de retirarse;
- una versión futura debe producir error descriptivo, nunca fallback;
- cambios de forma sin incremento de versión solo se permiten si son totalmente compatibles.

## Trabajo pendiente

- Versionar contenedor de borradores del editor.
- Versionar progreso local.
- Añadir fixtures automatizados de nivel v1 y campaña v1.
- Añadir pruebas de rechazo de versiones futuras.
