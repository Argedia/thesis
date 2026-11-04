# Convención de IDs de nivel

## Regla

- Campaña activa: `campaign-w{mundo}-l{nivel}-{slug}`.
- Demostración guiada fuera de campaña: `demo-{slug}`.
- Entorno libre: `sandbox-{slug}`.
- Reto independiente: `challenge-{slug}`.
- Experimento no enlazado al catálogo: `prototype-{slug}`.
- Plantillas y contratos usan nombres de archivo descriptivos, pero no son IDs publicables.

El nombre del archivo de un nivel ejecutable debe ser exactamente `{id}.json`. Los manifiestos
`index.json` y `campaign-worlds.json` son las únicas excepciones operativas.

## Motivo

Los IDs anteriores mezclaban números globales (`campaign-01`), coordenadas incompletas
(`campaign-w2-1`) y un mundo técnico distinto al pedagógico (`campaign-w0-*`). La nueva regla:

- permite conocer posición y propósito desde el ID;
- evita colisiones entre campaña, demos y prototipos;
- mantiene rutas de carga predecibles;
- permite añadir niveles sin renumerar mundos anteriores.

## Persistencia

El ID aparece en archivos, rutas, progreso, analítica y niveles publicados. Por eso un rename debe:

1. actualizar archivo, `LevelDefinition.id`, índice y mapa de campaña;
2. actualizar referencias de UI y tutoriales;
3. crear una migración acumulativa para Supabase;
4. actualizar `levels.id` y `levels.definition.id`;
5. propagarlo a intentos, logs, progreso completado y último nivel jugado;
6. ejecutar pruebas de identidad, migración y RLS.

No se mantienen aliases runtime de IDs pre-release. La migración SQL conserva cualquier dato remoto
creado durante desarrollo y aborta si detecta dos niveles publicados que competirían por el mismo ID.
