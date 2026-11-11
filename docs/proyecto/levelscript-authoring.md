# LevelScript level documents

A `.levelscript` file contains a `level` declaration followed by an optional
validator. The level declaration is a JSON object: use double-quoted property
names and strings. The validator uses the restricted LevelScript syntax; it is
not JavaScript. The player solves the imported level in visual mode.

```text
level {
  "id": "limited-stack",
  "title": "Limited stack",
  "initialState": [{ "id": "A", "kind": "stack", "values": [3, 2] }],
  "goalState": [{ "id": "A", "kind": "stack", "values": [3, 2, 1] }],
  "constraints": {
    "allowedOperations": ["PUSH"],
    "maxSteps": 8,
    "maxBlocksGlobal": 8
  }
}

validator LimitedStack {
  rules {
    sizeBound(A, max: 3);
    descendingStack(A);
  }
  onComplete {
    assert(count(state.A.values) == 3, "validation.expectedThree");
  }
}
```

Use **Paste level text** in the community catalog or import a `.levelscript`
file. Authors can export a complete LevelScript document from the level editor.
The level object can contain all fields accepted by the JSON level format,
including `tooling.starterDocument`: a version 3 visual program document object.
`tooling.starterDocumentJson`, a JSON string containing the same document, is
also accepted. Supply only one. Export an existing level to obtain the exact
shape for its starter blocks, routines, metadata and layout.

An explicit `rules` block is authoritative, including `rules {}`. A LevelScript
export omits the duplicate `constraints.rules` array when the validator declares
rules. Imports reject conflicts when both sections declare different rules.
The currently supported rules are `sizeBound`, `valueRange`, and
`descendingStack`; quote structure IDs that are not identifiers, for example
`sizeBound("stack-one", max: 3)`.

`afterStep` runs after each visible instruction; `onComplete` runs after the
base visual goal matches. Available functions: `empty`, `equals`, `descending`,
`contains`, and `count`. The interpreter is bounded and cannot access host
APIs. Author diagnostics check names, properties, function signatures and
expression types throughout the supported grammar, including loop variables
and nested arrays. They reject operations whose possible types cannot work.
Structure values may contain numbers, strings or booleans, so operations on
mixed or otherwise dynamic values are also checked during execution. A type
check cannot predict which values the player will insert.

`event` may be `null`; use `if (event != null)` before reading its `type`,
`structureId` or `value`. The latter two fields may be absent for some events;
reading an absent property raises a validator error. An operation counter is
available in `metrics.operationUsage` only after that operation has occurred.

In the visual editor, open **Complete LevelScript** in the board settings to edit
the whole document. Valid edits update the visual draft; incomplete text remains
available for correction and is saved with the draft. Visual changes update the
document when the source is valid. A valid rules block and its visual controls
also update each other. Code-only hook text is preserved when visual rules change;
comments in a rules block remain but may move above the generated rules.

Open a structure's settings and choose **Add rule** to add a size bound,
value range, or descending-stack rule. Only configured rules are shown; remove
one to remove it from the visual level and from any LevelScript rules block.
Saved drafts using earlier global settings are converted to explicit rules on
each affected structure when opened.

Imported levels appear in the catalog. **Edit as draft** creates a separate
editable copy. Its source definition preserves fields without visual controls,
such as teaching information, node properties and locked starter block IDs.
Goal-only structures and goal structures with different kinds are preserved in
the complete source, even where they have no dedicated visual editing control.
