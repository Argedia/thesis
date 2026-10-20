# Contrato offline-first y cloud opcional

## Fuente de verdad operativa

Juego, campaña, editor, borradores y progreso funcionan con datos locales. Supabase amplía capacidades; no habilita funcionamiento básico.

## Capacidades

| Capacidad | Sin configuración cloud | Sin login, con cloud | Cuenta permanente |
|---|---:|---:|---:|
| Jugar niveles incluidos | Sí | Sí | Sí |
| Crear y probar borradores | Sí | Sí | Sí |
| Guardar progreso local | Sí | Sí | Sí |
| Leer niveles publicados | No remoto | Sí | Sí |
| Enviar métricas | No | Best-effort | Best-effort |
| Publicar niveles | No | No | Sí |
| Sincronizar progreso | No | No | Sí |

## Conflictos de progreso

- `completedLevelIds`: unión entre dispositivo y cloud.
- Completado nunca se revierte mediante sincronización automática.
- `lastPlayedLevelId`: valor cloud gana cuando existe durante carga; sesión local siguiente vuelve a publicarlo.
- Escritura local termina antes de intentar red.
- Timeout o error remoto devuelve progreso local.

## Identidad

- Login mínimo: OTP de email.
- Sesión anónima: métricas solamente.
- Cuenta permanente: email verificado, publicación y progreso cloud.
- Publicación requiere `auth.uid()` propietario y JWT no anónimo.
- Progreso cloud requiere `auth.uid()` propietario y JWT no anónimo.

## Límites deliberados

- Borradores completos no se sincronizan todavía.
- Importaciones locales no se publican automáticamente.
- Cerrar sesión no borra información local.
- Borrar progreso local no borra progreso cloud.
- Estadísticas públicas permanecen sin grants hasta definir privacidad y umbral mínimo.
