# UI system standard

## Purpose

Keep visual-data-structures-editor recognisable, accessible, and maintainable while allowing campaign, catalog, and editor experiences to serve different tasks.

## Use existing stack

- React Aria: accessible overlays, focus management, menus, and complex controls.
- Lucide: icons only; icon-only actions require an accessible label.
- `app/src/components/ui`: application primitives.
- `app/src/styles/tokens.css`: visual decisions. Do not introduce a second component framework.

## Tokens

Use semantic tokens instead of raw values for new shared UI.

Color ownership and permitted scoped palettes: [ui-color-system.md](ui-color-system.md).

| Need | Token family |
| --- | --- |
| Page, surface, selected surface | `--color-page`, `--color-surface*` |
| Text | `--color-text*` |
| Borders and focus | `--color-border*`, `--color-focus` |
| Primary, dangerous, success states | `--color-accent`, `--color-danger`, `--color-success` |
| Spacing | `--space-1` through `--space-6` |
| Shape | `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-xl` |
| Elevation | `--shadow-sm`, `--shadow-md` |

New responsive work uses `--breakpoint-sm` (640px), `--breakpoint-md` (960px), and `--breakpoint-lg` (1280px) as the design reference. CSS media queries still require literal values until custom-media support is adopted. Do not add one-off viewport breakpoints without a documented component constraint.

`npm run check:ui-contract` enforces this breakpoint contract. It runs in the production build.

## Primitives

| Need | Use |
| --- | --- |
| Normal action | `Button` |
| Icon-only action | `IconButton` |
| Text entry | `TextInput` |
| Multi-line text entry | `TextArea` |
| Native choice list | `Select` |
| Bordered content group | `Surface` or product-specific panel |
| Loading, success, or failure feedback | `StatusMessage` |
| Modal workflow | `AppModal` + `AppDialog` |
| Small anchored choice UI | `AppPopover` |
| Page title and return path | `ScreenHeader` |

`Button` variants:

- `primary`: one main action in a local scope.
- `secondary`: ordinary supporting action.
- `ghost`: contextual, low-emphasis action.
- `danger`: destructive action.

Avoid styling a link as a button unless navigation is the action. Avoid a raw `button` for a generic action.

Raw buttons remain valid only for specialised controls: map nodes, editor blocks, segmented selections, toggles, drag/drop affordances, and selectable cards. Those controls must expose their semantic state (`aria-pressed`, `aria-checked`, or `aria-expanded`) where applicable.

## Layout contract

1. A screen owns one main scroll region.
2. Fixed or sticky elements declare their owner and z-index layer.
3. Headers use `ScreenHeader` unless a task-specific game/editor shell requires richer controls.
4. One primary action per panel. Secondary actions group together.
5. Containers represent hierarchy, not decoration. Do not wrap every section in a rounded border.

### Scroll ownership

One screen-level owner scrolls normal content. Do not place an independently scrolling list inside a scrolling page merely to keep a header visible.

| Surface | Scroll owner | Exception |
| --- | --- | --- |
| Menu, settings, catalog, campaign, draft list | Screen shell | Modal bodies only when content exceeds the viewport. |
| Level player, editor | Fixed workspace shell | Independent IDE/output panes, logs, and canvases may scroll because they are concurrent work surfaces. |

Sticky headers belong to their screen scroll owner. On mobile, expandable panels grow into the screen scroll region; never cap them with a fixed height that hides controls.

### Editor CSS ownership

| File | Owns |
| --- | --- |
| `editor-shell.css` | Editor page header, stage layout, draft list. |
| `editor-board.css` | Board configuration, structure preview, board-specific controls. |
| `editor-ide.css` | Program workbench, palettes, blocks, command palette, output. |
| `editor-authoring.css` | Metadata, restrictions, validation, authoring form controls. |

## Accessibility acceptance

- Keyboard focus visible for every action.
- Icon-only controls include a translated label.
- Dialogs use shared modal primitives.
- Expand/collapse works with keyboard and exposes state.
- Controls meet 44px touch target where practical.
- Important status, failure, and loading states remain visible without hover.

## State feedback

- Use `StatusMessage` for standalone loading, completion, and failure feedback.
- Use `tone="error"` for blocking or recoverable failures; it announces with `role="alert"`.
- Empty states explain the absence and present the next meaningful action. Task-specific canvases may use a specialised empty state when it explains the workspace.
- Do not rely on color alone for status or completion.

## Screen migration checklist

- [ ] No new raw color or radius values in shared UI.
- [ ] Shared action uses a project primitive.
- [ ] Title/back behavior uses `ScreenHeader` where appropriate.
- [ ] One scroll owner verified at desktop, tablet, mobile.
- [ ] Empty, loading, error, disabled, and focused states checked.
- [ ] Spanish and English copy reviewed.
- [ ] Visual review at 640px, 960px, and 1280px.

## Exceptions

Campaign map nodes, block-editor controls, puzzle structures, and drag/drop affordances may use specialised visual components. They still use token colors, visible focus, translated labels, and shared overlays where applicable.
