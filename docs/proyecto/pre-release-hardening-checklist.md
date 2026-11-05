# Checklist de estabilización previa al release

## Propósito

Este documento organiza el trabajo de estabilización antes del primer release público.

El proyecto todavía no tiene usuarios reales ni datos de producción que deban conservar compatibilidad histórica. Esto permite corregir formatos, configuraciones y contratos internos ahora, antes de que cualquier cambio requiera migraciones para usuarios existentes.

La prioridad es reducir riesgo verificable y preparar una base segura para nuevas funcionalidades. El release no representa congelamiento arquitectónico. No se eliminará código solo por llamarse `legacy`, ni se harán refactors grandes sin pruebas que protejan el comportamiento actual y los puntos de extensión previstos.

## Principios de trabajo

- Mantener `EditorDocument.program` como fuente de verdad semántica.
- Tratar los bloques visuales como proyección o modelo de vista, no como segundo estado independiente.
- Confirmar intención y uso antes de eliminar compatibilidad.
- Hacer cambios pequeños y verificables.
- Ejecutar build y pruebas después de cada grupo de cambios.
- No modificar migraciones de Supabase que puedan haber sido aplicadas; crear migraciones nuevas.
- Mantener soporte web, GitHub Pages y Electron.
- Actualizar documentación cuando cambie un contrato o una fuente de verdad.
- Favorecer arquitectura evolutiva: contratos estables, implementaciones reemplazables y formatos versionados.
- No convertir comportamiento incidental en contrato mediante pruebas demasiado rígidas.
- Separar deuda que bloquea funcionalidades de limpieza puramente cosmética.
- Evaluar eliminaciones por impacto sobre funcionalidades futuras, no solo por uso actual.

## Desarrollo futuro y extensibilidad

### Motivo

Después del primer release seguirán apareciendo nuevos bloques, expresiones, estructuras, tipos, mecánicas de nivel, campañas y capacidades backend. La estabilización debe reducir incertidumbre sin cerrar esas rutas de crecimiento.

### Contratos que deben permanecer extensibles

- `EditorDocument.program` debe admitir nuevos nodos mediante cambios explícitos y tipados.
- Proyección visual debe poder incorporar nuevos bloques sin duplicar reglas semánticas.
- Compilador y runtime deben reportar nodos desconocidos de forma clara durante desarrollo.
- Modelo de nivel debe evolucionar sin depender de detalles visuales del editor.
- Repositorios deben conservar interfaces que permitan almacenamiento local y remoto.
- Eventos analíticos deben aceptar evolución controlada sin romper análisis histórico.
- Workspaces deben exponer APIs intencionales; imports internos profundos deben evitarse.

### Tareas transversales

- [x] Definir versión de formato para `EditorDocument` persistido.
- [x] Definir versión de formato para niveles.
- [x] Definir versión de formato para campañas si evolucionan independientemente.
- [x] Añadir estrategia de migración entre versiones consecutivas.
- [x] Unificar IDs y nombres de archivo de niveles por función y posición pedagógica.
- [x] Propagar renames de nivel a Supabase mediante migración acumulativa.
- [ ] Documentar cómo añadir nuevo tipo de bloque.
- [ ] Documentar cómo añadir nueva estructura de datos.
- [ ] Documentar cómo añadir nueva operación al compilador y runtime.
- [ ] Documentar cómo añadir nueva mecánica o restricción de nivel.
- [ ] Identificar APIs públicas entre workspaces.
- [ ] Evitar que nuevas features dependan directamente del DOM o de clases CSS.
- [ ] Mantener fixtures representativos de versiones soportadas.

### Política de compatibilidad

Antes del primer release:

- se puede eliminar un formato no publicado si todos los fixtures y consumidores se migran;
- se puede cambiar una API interna si todos los workspaces se actualizan juntos;
- se deben registrar decisiones que afectarán contenido futuro.

Después del primer release:

- todo formato persistido debe tener versión;
- una versión soportada no se elimina sin migración o periodo de deprecación;
- cambios de base de datos se realizan con migraciones acumulativas;
- cambios incompatibles deben incluir notas de migración y pruebas con fixtures anteriores.

### Criterios para aceptar una abstracción

- [ ] Resuelve al menos un caso actual concreto.
- [ ] Tiene responsabilidad y propietario claros.
- [ ] Reduce acoplamiento entre semántica y presentación.
- [ ] Puede probarse sin depender de detalles del DOM.
- [ ] No intenta anticipar variantes sin requisitos conocidos.
- [ ] Facilita una funcionalidad prevista o reduce costo de cambio medible.

---

## 1. Estabilizar el build

### Motivo

Los paquetes `core-engine`, `game-system`, `storage` y `ui-editor` pasan TypeScript. La aplicación también pasa el chequeo de tipos, pero el bundle de Vite no pudo verificarse en el entorno de análisis debido a un error de acceso a directorios padre.

Además, existen dos configuraciones:

- `app/vite.config.ts`
- `app/vite.config.js`

Ambas se han mantenido históricamente. La versión JavaScript incluye `cacheDir: "/tmp/vite-cache"`; la versión TypeScript no. No debe asumirse que una sobra hasta probar los tres destinos de ejecución.

### Tareas

- [x] Ejecutar `npm run build` en entorno local normal.
- [x] Registrar cuál archivo de configuración carga Vite por defecto.
- [x] Ejecutar build usando explícitamente `vite.config.ts`.
- [x] Ejecutar build usando explícitamente `vite.config.js`.
- [x] Comparar base URL, aliases, salida y cache de ambos builds.
- [x] Verificar build para GitHub Pages con `VITE_BASE_PATH`.
- [x] Verificar renderer de Electron con base relativa `./`.
- [x] Verificar inicio de Electron en modo desarrollo.
- [x] Determinar por historial o pruebas por qué existe `cacheDir: "/tmp/vite-cache"`.
- [x] Unificar configuraciones solamente si todos los destinos mantienen comportamiento.
- [x] Confirmar que cache personalizada no es necesaria; usar cache estándar de Vite.
- [x] Eliminar archivo duplicado solamente después de confirmar cuál será la única fuente de verdad.

### Riesgos secundarios

- Romper assets en GitHub Pages por una base URL incorrecta.
- Romper Electron empaquetado si deja de usar rutas relativas.
- Cambiar silenciosamente aliases de workspaces.
- Introducir cache compartida o fuera del proyecto.

### Criterios de cierre

- [x] Existe una única configuración efectiva o la duplicación queda justificada y documentada.
- [x] `npm run build` termina correctamente.
- [x] Build de GitHub Pages conserva rutas correctas.
- [x] Build del renderer Electron conserva rutas correctas.
- [x] No aparecen archivos generados dentro de `src`.

---

## 2. Corregir y verificar Supabase

### Motivo

`supabase/schema.sql` se documenta como bootstrap seguro para proyectos nuevos, pero actualmente presenta dos problemas confirmados:

1. crea `levels_set_updated_at` sin eliminar primero un trigger existente, por lo que una segunda ejecución puede fallar;
2. no contiene los grants y cambios de políticas añadidos posteriormente a la migración inicial para resolver errores 403.

También existe una decisión pendiente sobre `level_public_stats`. La vista produce estadísticas globales. Agregar `security_invoker = true` sin revisar el requisito haría que cada usuario solo agregue sus propias filas y cambiaría la semántica.

### Tareas de bootstrap

- [x] Añadir `drop trigger if exists levels_set_updated_at on public.levels` antes de crear el trigger.
- [x] Comparar `schema.sql` contra estado final esperado tras migraciones.
- [x] Incorporar al bootstrap los grants necesarios para proyectos nuevos.
- [x] Mantener migraciones históricas intactas.
- [x] Crear migración `20261020160611_offline_first_accounts.sql` mediante Supabase CLI.
- [x] Ejecutar bootstrap dos veces sobre una base limpia.
- [x] Confirmar que segunda ejecución termina sin errores.

### Tareas de roles y RLS

- [x] Documentar diferencia entre rol PostgreSQL `anon` y usuario anónimo autenticado de Supabase.
- [x] Confirmar catálogo legible antes de `signInAnonymously()`; lectura publicada es pública.
- [x] Conceder a `anon` únicamente lectura de niveles publicados.
- [x] Conceder a `authenticated` únicamente operaciones usadas por aplicación.
- [x] Verificar que usuario solo pueda actualizar o eliminar niveles propios.
- [x] Verificar que usuario solo pueda leer y actualizar intentos propios.
- [x] Verificar que usuario solo pueda leer e insertar logs propios.
- [x] Proteger `owner_user_id` y `user_id` con `USING` y `WITH CHECK` por `auth.uid()`.
- [x] Agregar pruebas SQL de casos permitidos y denegados.

### Decisión sobre estadísticas públicas

- [x] Confirmar semántica para este release: estadísticas no expuestas hasta definir si serán globales, personales o administrativas.
- [ ] Si son globales, documentar explícitamente que agregación cruza filas protegidas por RLS.
- [ ] Si son globales, evaluar umbral mínimo de intentos para evitar inferencias con muestras pequeñas.
- [ ] Si son personales, aplicar `security_invoker = true` y verificar resultado por usuario.
- [x] Como estadísticas todavía no se consumen, revocar acceso a `level_public_stats` hasta definir requisito.
- [x] Verificar que vista solo proyecta agregados y no identificadores, sesiones ni payloads.

### Offline-first, cuenta y sincronización

- [x] Eliminar autenticación anónima automática durante arranque.
- [x] Mantener progreso local como escritura primaria.
- [x] Combinar progreso local y cloud por unión de niveles completados.
- [x] Tratar timeout o fallo remoto como no bloqueante.
- [x] Añadir login opcional mediante OTP de email.
- [x] Exigir cuenta permanente para publicar y sincronizar progreso.
- [x] Permitir lectura pública de niveles publicados sin sesión.
- [x] Impedir mediante RLS que usuario anónimo autenticado publique o sincronice progreso.
- [x] Documentar matriz de capacidades offline, visitante y cuenta permanente.
- [x] Probar localmente OTP, publicación, dos sesiones, analítica anónima y rechazos RLS mediante Mailpit.
- [ ] Probar OTP real con plantilla `{{ .Token }}` configurada.
- [ ] Probar sincronización real entre dos dispositivos.
- [ ] Probar publicación real con cuenta permanente y rechazo de cuenta anónima.

### Riesgos secundarios

- `security_invoker = true` puede destruir semántica de estadísticas globales.
- Grants demasiado amplios pueden abrir Data API aunque RLS limite filas.
- Grants faltantes pueden producir errores 403 en proyectos nuevos.
- Editar migración aplicada puede desalinear historial local y remoto.
- Cambios de política pueden bloquear analítica silenciosamente porque repositorio trata errores como best-effort.

### Criterios de cierre

- [x] Bootstrap funciona dos veces.
- [x] Proyecto limpio creado desde bootstrap tiene mismo contrato que proyecto migrado.
- [x] Matriz de acceso por rol está documentada.
- [x] Pruebas RLS cubren `select`, `insert`, `update` y `delete` relevantes.
- [x] Semántica de `level_public_stats` está decidida y documentada para este release: sin acceso cliente.
- [ ] Aplicación puede publicar con cuenta permanente y registrar intento con usuario anónimo autenticado.

Evidencia parcial (2026-10-20): suite total 42/42 y build raíz pasan. Base local reconstruida desde las cuatro migraciones; suite pgTAP 30/30; `schema.sql` ejecutado dos veces consecutivas y RLS revalidado después. La migración de IDs fue probada desde la versión anterior con fixtures en las cinco tablas afectadas, incluyendo fusión de progreso duplicado. Supabase advisors termina sin avisos. `supabase db push --dry-run` se intentó dos veces contra proyecto enlazado y falló antes de validar SQL con estado 544 por timeout al crear rol de conexión. Ninguna migración remota fue aplicada. Pruebas reales de OTP, publicación y sincronización entre dos dispositivos permanecen abiertas.

Evidencia adicional (2026-11-04): el proyecto remoto enlazado `dtiwrcvnaargqgdjaifz` fue reanudado desde Dashboard. Se aplicaron las tres migraciones pendientes (`offline_first_accounts`, `rename_level_ids` y `harden_database_functions_and_rls`); un dry-run posterior confirma que el remoto está al día. `supabase db lint --remote --schema public` no reporta errores y la Data API permite leer el catálogo público con la publishable key. El catálogo remoto está vacío. No se cambió al otro proyecto activo de la cuenta. El flujo local completo pasa mediante Mailpit y dos sesiones independientes. OTP remoto se pospone hasta contar con proveedor transaccional y dominio remitente; no se utilizará una cuenta personal como SMTP de producción.

---

## 3. Crear base mínima de pruebas

### Motivo

No se detectó framework ni suite automatizada. El proyecto contiene compilador, AST, runtime, adaptadores, validación y persistencia. Modificaciones de limpieza sin pruebas pueden producir regresiones difíciles de observar visualmente.

Las primeras pruebas deben proteger lógica determinista y contratos públicos. E2E completo queda después. Las pruebas no deben fijar detalles cosméticos, orden incidental del DOM ni estructura interna reemplazable.

### Configuración

- [x] Elegir runner compatible con Vite y TypeScript; preferencia inicial: Vitest.
- [x] Añadir scripts `test`, `test:run` y, si aporta valor, `test:coverage`.
- [x] Mantener dependencias de prueba en `devDependencies` con lockfile actualizado.
- [x] Añadir ejecución no interactiva a CI.
- [x] Distinguir pruebas de contrato, integración e implementación.
- [x] Evitar snapshots grandes que bloqueen cambios legítimos.
- [x] Reutilizar factories de bloques y helpers pequeños de documentos/expresiones para evitar duplicación.

### Pruebas de dominio

- [x] Probar operaciones de stack.
- [x] Probar operaciones de queue.
- [x] Probar operaciones de list.
- [x] Probar errores y límites de operaciones inválidas.
- [x] Probar normalización de snapshots.

### Pruebas de niveles y almacenamiento

- [x] Probar nivel válido mínimo.
- [x] Probar rechazo de nivel inválido.
- [x] Probar restricciones y valores por defecto.
- [x] Probar serialización y deserialización de progreso.
- [x] Probar persistencia del documento del editor.

### Pruebas de AST, compilador y runtime

- [x] Probar asignaciones y expresiones.
- [x] Probar `if` y `else`.
- [x] Probar ciclos.
- [x] Probar llamadas a funciones y retornos.
- [x] Probar operaciones sobre estructuras.
- [x] Probar tipos definidos por usuario.
- [x] Probar diagnósticos de programa incompleto o inválido.
- [x] Probar ejecución completa hasta estado objetivo.
- [x] Probar `step`, pausa, reset y breakpoints por `nodeId`.

### Pruebas de proyección y roundtrip

- [x] Proyectar AST a bloques visuales y verificar estructura.
- [x] Aplicar una edición visual y verificar AST resultante.
- [x] Confirmar conservación de ids, tipos y metadata.
- [x] Confirmar cuerpos anidados de `if`, `while` y `for-each`.
- [x] Confirmar slots de expresiones y argumentos.
- [x] Confirmar funciones y tipos definidos por usuario.
- [x] Confirmar persistencia y recarga sin pérdida semántica.

### Smoke tests posteriores

- [x] Abrir catálogo.
- [x] Abrir un nivel.
- [x] Insertar bloque mediante drag/drop.
- [ ] Mover bloque existente.
- [x] Ejecutar nivel.
- [x] Reiniciar sesión.
- [x] Cambiar idioma.
- [x] Abrir editor de niveles.

### Criterios de cierre

- [x] CI ejecuta pruebas automáticamente.
- [x] Compilador y runtime tienen cobertura sobre flujos principales.
- [x] Roundtrip del editor está protegido.
- [x] Fallo de prueba bloquea release mediante el workflow de Pages.

Evidencia de cierre (2026-10-14): 6 archivos y 30 pruebas pasan con `npm run test:run`. La cobertura incluye contratos de dominio y formatos, compilador/runtime, roundtrip del editor e integración del controlador de sesión. Los smoke tests siguientes son deliberadamente manuales y no forman parte de este hito automatizado.

---

## 4. Auditar elementos llamados `legacy`

### Motivo

El término `legacy` mezcla tres realidades diferentes:

1. compatibilidad con formatos anteriores;
2. modelos de vista todavía necesarios;
3. nombres antiguos que ya no describen arquitectura actual.

Eliminar todo lo llamado `legacy` sería peligroso. Como todavía no existen usuarios reales, existe margen para retirar compatibilidad innecesaria antes del release. Sin embargo, una capa activa puede ser un punto de extensión válido aunque conserve un nombre histórico.

### Clasificación obligatoria

Para cada uso encontrado, asignar una categoría:

- **A. Compatibilidad eliminable:** solo carga o transforma formato antiguo.
- **B. Proyección activa:** necesaria para render, drag/drop, slots o interacción.
- **C. Nombre anticuado:** código vigente con nombre confuso.
- **D. Artefacto histórico:** archivo o CSS sin consumidores.
- **E. Extensión prevista:** código sin consumidor actual inmediato, pero asociado a una funcionalidad aprobada y documentada.

### Tareas

- [x] Buscar `legacy`, adaptadores antiguos y rutas de deserialización compatibles.
- [x] Enumerar archivos y consumidores.
- [x] Clasificar cada caso como A, B, C, D o E.
- [x] Confirmar usos mediante búsqueda estática, pruebas y build.
- [x] Eliminar categoría A después de confirmar que fixtures incluidos usan formato actual.
- [x] Mantener categoría B; documentarla como proyección visual o normalización activa.
- [x] Renombrar categoría C donde el nombre confundía conversión activa con migración histórica.
- [x] Eliminar categoría D después de comprobar consumidores y build.
- [x] Confirmar que no existen casos E; futuras extensiones requerirán caso y propietario concretos.
- [x] Revisar `campaign-worlds.legacy.json`: no tenía fallback ni consumidor y fue eliminado.
- [x] Revisar clases CSS marcadas como compatibilidad: no tenían consumidores y fueron eliminadas.
- [x] Revisar importación de payloads antiguos del editor: v2 y payload sin versión fueron retirados.
- [x] Cambiar borradores locales de `visual-data-structures-editor-drafts-v1` a `-v2`.

### Regla arquitectónica objetivo

```text
Interacción del usuario
        ↓
Comando semántico
        ↓
EditorDocument.program
        ↓
Proyección visual
        ↓
Bloques, slots y DOM
```

### Riesgos secundarios

- Romper drag/drop al eliminar un modelo de vista activo.
- Perder ids usados por breakpoints.
- Perder metadata de tipos o rutinas en roundtrip.
- Romper borradores locales de desarrollo.
- Romper campañas o niveles incluidos que todavía usen formato anterior.

### Criterios de cierre

- [x] Cada uso de compatibilidad encontrado queda clasificado en `legacy-audit.md`.
- [x] No existe compatibilidad histórica sin consumidor o justificación.
- [x] No se conservaron puntos de extensión especulativos bajo categoría E.
- [x] Modelos visuales activos tienen nombres y documentación claros.
- [x] Fixtures incluidos usan formato elegido para release.
- [x] Pruebas de roundtrip siguen pasando.

---

## 5. Reducir responsabilidades de `PlayLevelScreen`

### Motivo

`PlayLevelScreen` supera mil líneas y coordina nivel, sesión, editor, tablero, tutoriales, diálogos y layout. Ya existen extracciones importantes (`BoardPanel`, `IdePanel`, `AppDialogs`, `useDialogManager`, `usePanelResize`). Esto indica refactor gradual en curso.

Reducir líneas no es objetivo por sí mismo. Objetivo: aislar reglas puras, disminuir dependencias de estado y facilitar nuevas mecánicas sin alterar lifecycle de ejecución.

### Orden seguro

- [ ] Identificar constantes de tutorial sin dependencia React.
- [ ] Extraer selección de tutorial por `levelId`.
- [ ] Extraer análisis puro de documento para tutoriales.
- [ ] Añadir pruebas a funciones extraídas.
- [ ] Identificar efectos relacionados exclusivamente con tutorial.
- [ ] Evaluar hook `useGuidedTutorialProgress`.
- [ ] Mantener integración de sesión en pantalla hasta tener pruebas suficientes.
- [ ] Definir puntos de extensión para nuevos modos de juego y tutoriales sin añadir condiciones dispersas.
- [ ] Evitar hook genérico hasta tener al menos dos consumidores o variantes reales.
- [ ] Revisar dependencias de cada `useEffect` antes y después.
- [ ] Verificar que callbacks no capturen estado obsoleto.
- [ ] Evitar duplicar estado entre hook, controlador y pantalla.

### No hacer todavía

- [ ] No mover runtime completo a nuevo hook sin pruebas de caracterización.
- [ ] No dividir componentes solo para cumplir límite de líneas.
- [ ] No cambiar simultáneamente tutoriales, runtime y layout.
- [ ] No mezclar este refactor con cambios visuales grandes.

### Riesgos secundarios

- Efectos ejecutados dos veces o en orden distinto.
- Closures con estado obsoleto.
- Reinicios inesperados de sesión.
- Tutorial desincronizado del editor.
- Eventos analíticos duplicados.

### Criterios de cierre

- [ ] Reglas puras de tutorial viven fuera de pantalla.
- [ ] Reglas extraídas tienen pruebas.
- [ ] Pantalla conserva una sola fuente de estado por concepto.
- [ ] Run, step, pause, reset y tutoriales conservan comportamiento.
- [ ] Tamaño y complejidad disminuyen sin añadir capas vacías.
- [ ] Nueva mecánica de tutorial o sesión puede añadirse sin modificar múltiples responsabilidades no relacionadas.

---

## 6. Validación final

### Build y calidad

- [x] `npm run check:generated-src`
- [x] `npm run build -w core-engine`
- [x] `npm run build -w game-system`
- [x] `npm run build -w storage`
- [x] `npm run build -w ui-editor`
- [x] `npm run build -w app`
- [x] `npm run build`
- [x] Suite completa de pruebas.
- [x] `git diff --check`
- [x] `git status --short` revisado.

### Verificación manual web

- [x] Menú principal.
- [x] Catálogo comunitario.
- [x] Campaña.
- [x] Carga de nivel.
- [x] Drag/drop top-level.
- [x] Movimiento/reordenamiento de bloque existente.
- [x] Inserción y edición de slots.
- [x] Paleta.
- [x] Wheel contextual.
- [x] Run, step, pause y reset.
- [x] Breakpoints.
- [x] Tablero y preview de objetivo.
- [x] Animaciones del tablero.
- [x] Diálogos de entrada.
- [x] Cambio ES/EN.
- [x] Editor de niveles.
- [ ] Publicación con Supabase configurado.
- [x] Funcionamiento local sin Supabase configurado.

### Verificación Electron

- [x] Desarrollo abre ventana y carga Vite.
- [x] Producción carga mediante protocolo `app://`.
- [x] Assets funcionan con base relativa.
- [x] Navegación del renderer se bloquea y sólo HTTP/HTTPS puede delegarse al navegador externo.
- [ ] Un enlace externo real abre fuera de la aplicación (sin consumidor actual en la UI).
- [x] Empaquetado encuentra icono y archivos de `dist`.

Evidencia (2026-11-04): smoke automatizado por CDP recorrió menú, campaña, nivel W1-L1, juego libre y ajustes tanto en desarrollo como usando el protocolo de producción. También comprobó `campaign-worlds.json` e `index.json`. El paquete Windows inició desde `app.asar`; la interacción completa dentro del ejecutable empaquetado y los enlaces externos siguen pendientes.

Evidencia (2026-11-05): `smoke-electron-interactions.mjs` usa eventos reales de puntero y controles visibles en Electron. Valida ES/EN, catálogo, apertura de nivel, inserción top-level por drag/drop, breakpoint, run/step/stop/clear/reset, preview del tablero, diálogo de entrada y apertura del editor. Restaura `localStorage` al finalizar. Drop dentro de slots, movimiento de un bloque existente, wheel, animaciones y enlace externo permanecen pendientes; no se infieren desde pruebas unitarias.

Evidencia (2026-11-05): el paquete reconstruido inició mediante `app://` y repitió el smoke de assets y rutas. Electron ahora deniega toda navegación dentro del renderer y sólo entrega URLs `http:`/`https:` a `shell.openExternal`; 8 casos unitarios cubren protocolos permitidos y rechazados. No existe todavía un enlace externo en la UI, por lo que la apertura del navegador queda pendiente hasta incorporar un consumidor real. Los intentos CDP de drop en slot y reordenamiento no fueron deterministas y no se contabilizan como aprobados.

Evidencia de cierre (2026-11-05): `npm run test:electron-e2e` reemplaza esos intentos CDP por cuatro casos Playwright sobre Electron real, con sesiones limpias y eventos de puntero. Verifica movimiento de un bloque existente, inserción y edición de un literal dentro de un slot, apertura/uso del wheel contextual y al menos tres frames de canvas distintos durante una operación válida. La inserción conserva intencionalmente el valor inicial `item`; la edición se abre como una segunda interacción. Los cuatro recorridos pasan y la documentación de `play-editor` registra el comando y la arquitectura vigente.

Evidencia adicional (2026-11-05): `maxBlocksGlobal` dejó de heredar `maxSteps`. El presupuesto de complejidad editorial y el límite de ejecución ahora son contratos independientes; todos los niveles canónicos declaran ambos valores y las importaciones sin presupuesto reciben `99`.

### Verificación Supabase

- [x] Sesión anónima autenticada se crea correctamente en integración local.
- [x] Usuario puede publicar nivel propio en integración local.
- [x] Usuario no puede modificar nivel ajeno.
- [x] Intento comienza y termina en integración local.
- [x] Logs se insertan en integración local.
- [x] Fallo de analítica no bloquea juego.
- [x] Estadísticas respetan semántica acordada: acceso cliente revocado.

Evidencia (2026-11-04): `npm run test:supabase-local` valida OTP numérico desde Mailpit, publicación permanente, lectura pública, sincronización entre dos sesiones, intento y log de usuario anónimo, rechazo de publicación/progreso anónimo y revocación de la vista de estadísticas. La prueba limpia sus filas y usuarios al terminar.

---

## Orden de ejecución

1. Estabilizar build.
2. Definir contratos y versionado de formatos persistidos.
3. Crear base mínima de pruebas extensibles.
4. Corregir bootstrap y contrato Supabase.
5. Continuar features sobre contratos protegidos.
6. Auditar compatibilidad legacy y puntos de extensión.
7. Refactorizar `PlayLevelScreen` cuando habilite features o reduzca riesgo concreto.
8. Ejecutar validación final.

## Criterio de release

Release queda listo cuando:

- [x] build web es reproducible;
- [x] build Electron está verificado;
- [x] bootstrap Supabase es idempotente;
- [x] permisos y estadísticas tienen comportamiento explícito;
- [x] lógica crítica tiene pruebas automatizadas;
- [x] no queda compatibilidad histórica sin justificar;
- [x] formatos persistidos tienen versión o decisión documentada de introducirla antes de persistencia pública;
- [x] rutas previstas de extensión están documentadas sin abstracciones especulativas;
- [x] flujo principal pasa smoke de interacción real en Electron;
- [x] documentación coincide con arquitectura entregada.

## Registro de decisiones

Usar esta sección durante trabajo para decisiones que afecten arquitectura o compatibilidad.

| Fecha | Tema | Decisión | Motivo | Consecuencias |
|---|---|---|---|---|
| 2026-10-14 | Configuración Vite | Conservar `vite.config.ts` como única fuente y eliminar `vite.config.js` | Ambas configuraciones produjeron artefactos idénticos; Vite priorizaba JS y la ruta de cache absoluta no era portable | Electron fija `VITE_BASE_PATH=./` desde su script; web y Pages conservan bases explícitas |
| 2026-10-14 | Formatos persistidos | Nivel y campaña comienzan en `schemaVersion: 1`; documento del editor conserva versión 3 | Permitir evolución explícita antes de persistencia pública | Fixtures canónicos declaran versión; importador externo normaliza niveles sin versión; versiones desconocidas se rechazan |
| 2026-10-14 | Compatibilidad pre-release | Retirar lectores de editor v2/sin versión, `forbiddenBlocks`, campaña histórica, CSS muerto y fallback de anon key | No hay usuarios reales ni fixtures vigentes que dependan de ellos | Borradores pasan a clave v2; editor acepta solo v3; niveles usan `blockLimits`; Supabase exige publishable key |
| 2026-10-20 | Identidad de niveles | Usar `campaign-w{mundo}-l{nivel}-{slug}` y prefijos `demo`, `sandbox`, `challenge` o `prototype` fuera de campaña | Los IDs anteriores mezclaban numeración global, mundos técnicos y coordenadas incompletas | Archivos, manifiestos, tutoriales y referencias se renombran juntos; migración SQL actualiza datos remotos |
| 2026-11-04 | Correo de autenticación | Validar OTP con Mailpit y posponer correo remoto hasta tener SMTP transaccional y dominio dedicado | El SMTP compartido no sirve para usuarios reales y una cuenta personal no debe actuar como infraestructura de producción | Auth/RLS quedan probados localmente; la entrega remota sigue siendo requisito previo al release público |
| | | | | |

## Riesgos pendientes después del release

Registrar aquí riesgos aceptados conscientemente.

| Riesgo | Impacto | Probabilidad | Mitigación actual | Trabajo futuro |
|---|---|---|---|---|
| Dependencias npm con avisos de seguridad | Medio | Medio | `npm audit --omit=dev` separa 3 avisos moderados de producción; no se aplicó actualización automática con cambios potencialmente incompatibles | Revisar actualización de React Router y cadena Electron antes del release |
| | | | | |
