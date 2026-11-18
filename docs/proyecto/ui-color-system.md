# UI color system

## Rule

Every new application color has one owner:

1. a global semantic token in `app/src/styles/tokens.css`; or
2. a documented, feature-scoped palette in its owner stylesheet.

Do not add an unscoped hexadecimal value to a shared component or layout file. Use a global token for reusable meaning. Use a scoped palette only when color communicates the feature itself, such as a stack block, map route, code syntax, or tutorial spotlight.

## Global semantic tokens

| Meaning | Token | Variants |
| --- | --- | --- |
| Page and surfaces | `--color-page`, `--color-surface`, `--color-surface-muted`, `--color-surface-selected`, `--color-surface-hover` | Default, muted, selected, hover |
| Text | `--color-text`, `--color-text-strong`, `--color-text-muted`, `--color-text-secondary`, `--color-text-subtle` | Primary through supporting metadata |
| Borders | `--color-border`, `--color-border-strong`, `--color-border-interactive`, `--color-border-hover`, `--color-border-subtle`, `--color-border-field`, `--color-border-quiet`, `--color-border-overlay` | Surface, action, selected, preview, field, divider, overlay |
| Actions | `--color-accent`, `--color-accent-border`, `--color-control-active` | Primary, primary edge, persistent control state |
| Feedback | `--color-success`, `--color-danger`, `--color-danger-surface`, `--color-danger-border`, `--color-focus` | Success, failure, focus |

## Scoped palettes

| Owner stylesheet | Palette owns | Allowed variants |
| --- | --- | --- |
| `app-layout.css` | Home navigation, help, feature-chip accents | Entry-card, help, category accents. Never use for errors or editor controls. |
| `community-levels.css` | Level difficulty, completion, preview board, catalog filters | Difficulty, selected card, pending/completed, preview canvas. |
| `campaign.css` | World-map terrain, routes, node locks/progress, celebration | Locked/unlocked/current/completed/invalid nodes; route and confetti states. |
| `editor-shell.css` | Editor primary action and draft/status feedback | Control accent, draft, published, validation status. |
| `editor-board.css` | Board configuration and structure-preview controls | Board accent, configuration hover/selected, structure affordances. |
| `editor-authoring.css` | Authoring policy, validation, toggle states | Permitted/required/forbidden, diagnostic, toggle off/on. |
| `editor-ide.css` | Code workbench, syntax, block categories, runtime output | Syntax categories, block kinds, selection, execution, diagnostics. These values are intentionally not global. |
| `tutorial.css` | Guided-tour spotlight and callout | Overlay, target highlight, arrow, progress accent. |

## Maintenance

- Promote a scoped color to `tokens.css` only after it appears in more than one feature with the same meaning.
- Do not promote data-structure colors, code syntax, campaign map art, or tutorial effects.
- Add a row above when creating a new scoped palette or variant family.
- Prefer `color-mix()` from an existing token for translucent variants.
