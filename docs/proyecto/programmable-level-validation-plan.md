# Plan de validación programable de niveles

## Objetivo

Permitir que quien crea un nivel defina condiciones de éxito e invariantes de
ejecución con código seguro. El jugador sigue resolviendo niveles únicamente
con el editor visual.

```text
Autor
  editor visual de nivel + editor de LevelScript
                      ↓
             AST tipado y persistido
                      ↓
          runtime restringido de validación
                      ↓
Jugador
  bloques visuales + tablero + mensajes pedagógicos
```

No se ejecutará JavaScript, TypeScript, Python o Lua arbitrario enviado por un
autor. El host se implementa en TypeScript, pero `LevelScript` es un lenguaje
propio con parser, AST, comprobación de tipos e intérprete acotado.

## Decisiones de contrato

1. `LevelDefinition.goalState` conserva su función: condición final base por
   igualdad de estructuras.
2. `validatorProgram` será opcional en la primera versión para no invalidar
   niveles publicados. Contendrá código fuente y versión de lenguaje; el parser
   producirá el AST tipado antes de ejecutar. Contenido nuevo se serializará con
   versión explícita.
3. Un validador tiene dos hooks:
   - `afterStep`: invariante; un fallo detiene la ejecución inmediatamente.
   - `onComplete`: objetivo adicional; un fallo deja el nivel sin resolver.
4. El contexto es inmutable: snapshot actual y anterior, evento recién
   ejecutado, métricas y metadatos del programa del jugador.
5. La única salida válida es `pass` o `fail(messageKey, params?)`. Mensajes
   visibles se resuelven mediante i18n; los niveles no inyectan HTML.
6. Cada invocación tiene presupuesto independiente de instrucciones. Nunca se
   comparte con `maxSteps`, que sigue siendo presupuesto del jugador.
7. El validador no puede mutar estructuras, acceder al DOM, red, storage,
   Electron, reloj, aleatoriedad ni APIs globales.

## Lenguaje inicial

Sintaxis textual similar a JavaScript, pero no JavaScript:

```txt
validator Hanoi {
  afterStep {
    for (stack of state.stacks) {
      assert(descending(stack.values), "hanoi.invalidOrder");
    }
  }

  onComplete {
    assert(empty(state.A));
    assert(empty(state.B));
    assert(equals(state.C.values, [3, 2, 1]));
  }
}
```

MVP de expresiones: literales, arreglos, variables locales, propiedades,
comparaciones booleanas, `if`, `for ... of`, `assert`, `pass` y `fail`.
MVP de API: `state`, `previousState`, `event`, `metrics`, `empty`, `equals`,
`descending`, `every`, `some`, `count` y `contains`.

El parser produce el AST usado para comprobar y ejecutar el texto. Los cambios
visuales actualizan el bloque de reglas representables, preservando hooks y
comentarios; los fragmentos sin control visual permanecen en el código.

## Proyección visual de reglas

La semántica no debe quedar escondida en texto si ya existe una representación
clara en el tablero. Las reglas declarativas del código se proyectan a
`constraints.rules` y el jugador ve su efecto, nunca el código del autor.

La primera proyección es `constraints.rules` con `kind: "size-bound"`. Cada
estructura puede declarar `min` y/o `max`; el runtime impide inserciones por
encima del máximo y extracciones que dejen menos del mínimo. El tablero muestra
un medidor vivo con el tamaño actual y ambos límites, también durante la vista
previa de meta.

También se proyectan sólo cuando están activos: `value-range` como guía de
rango y `descending-stack` como marcador de orden descendente. No se reserva
espacio ni se muestran propiedades sin regla asociada. Siguiente: reglas de
pertenencia como resaltado de nodos. Una regla sin representación honesta
seguirá siendo una tarjeta de código avanzada, no una frase que pretenda ser
visual.

## Plan de ejecución

### Reflejo texto ↔ visual

- [x] T1. Añadir bloque `rules` a LevelScript, AST y formatter. Reglas:
      `sizeBound`, `valueRange`, `descendingStack`.
- [x] T2. Comprobar semántica contra estructuras del nivel: existencia, tipo de
      pila y rangos válidos; devolver línea/columna. Se infieren tipos para toda
      la gramática admitida, incluidos arreglos y variables de bucles. Los
      valores dinámicos se comprueban también durante la ejecución.
- [x] T3. Convertir AST `rules` a `constraints.rules` al guardar, exportar y
      probar un borrador; rechazar divergencias al importar y al cargar.
- [x] T4. Sincronizar reglas y controles en ambas direcciones cuando el código
      es válido; preservar hooks y comentarios al cambiar reglas visuales.
- [x] T5. Tarjetas de autor enfocan su línea fuente y reflejan la selección en
      el editor; las reglas representables se editan con controles visuales.
- [x] T6. Admitir archivos de nivel completos: `level` con objeto JSON y bloque
      opcional de validación; importar/exportar programa inicial y metadatos,
      editar código completo y abrir importaciones como borradores visuales.
      Las estructuras presentes sólo en la meta se preservan en el código.
- [x] T7. Verificar autoría, importación y juego: pruebas web headless cubren
      sincronización, programa inicial, validador code-only y mensaje en español;
      una prueba Electron aislada comprueba la importación y edición de reglas.

- [x] 1. Definir arquitectura, límites de seguridad y contratos de ejecución.
- [x] 2. Añadir tipos serializables y esquema de `validatorProgram` sin cambiar
      todavía el comportamiento del jugador.
- [x] 3. Implementar lexer, parser, AST, formatter y diagnósticos con pruebas
      puras para el subconjunto MVP.
- [x] 4. Implementar intérprete puro y acotado con snapshots inmutables.
- [x] 5. Integrar hooks en `play-session`; diferenciar fallo de invariante,
      objetivo adicional no cumplido y error de validador.
- [x] 6. Añadir editor de código exclusivo de autor y vista de errores; bloquear
      prueba, exportación y publicación mientras el código sea inválido.
- [~] 6b. Añadir resumen visual y localizado de reglas para el jugador, sin
      revelar código fuente. Hecho para límites de tamaño; ampliar a reglas
      declarativas restantes.
- [ ] 7. Migrar la regla especial de Hanoi a un validador de referencia y
      retirar el camino especial sólo después de cobertura equivalente.
- [ ] 8. Añadir proyección visual para nodos soportados; conservar nodos
      code-only como tarjetas avanzadas.
- [ ] 9. Introducir casos ocultos, puntuación y validación de grafos/punteros
      sólo después de validar el MVP con niveles reales.

## Criterios de aceptación del MVP

- Un autor puede guardar, exportar e importar un validador textual.
- El parser señala línea y columna para sintaxis o tipos inválidos.
- Un `afterStep` fallido no deja estado mutado sin explicación.
- Un `onComplete` fallido no marca progreso como completado.
- El jugador recibe mensaje localizado, nunca código fuente.
- La misma entrada produce el mismo resultado en web y Electron.
- Una ejecución maliciosa o infinita termina por presupuesto, sin bloquear UI.
