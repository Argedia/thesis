/**
 * Single source of truth for layout breakpoints.
 *
 * CSS custom properties cannot be used inside `@media` conditions, so
 * stylesheets repeat these values as literals, e.g. `@media (max-width: 960px)`.
 * `scripts/check-ui-contract.mjs` rejects any other `max-width` value and checks
 * that this file and `--breakpoint-*` in `styles/tokens.css` agree.
 */
export const BREAKPOINTS = {
  /** Phones in portrait. */
  sm: 640,
  /** Phones in landscape and tablets in portrait. */
  md: 960,
  /** Small laptops and tablets in landscape. */
  lg: 1280
} as const;

export type BreakpointName = keyof typeof BREAKPOINTS;

/** Same condition as `@media (max-width: <breakpoint>px)` in the stylesheets. */
export const maxWidthQuery = (breakpoint: BreakpointName): string =>
  `(max-width: ${BREAKPOINTS[breakpoint]}px)`;

export const MEDIA_QUERIES = {
  /** Screens where side-by-side work panes no longer fit; panes become tabs. */
  compactLayout: maxWidthQuery("md"),
  /** Phone-sized screens. */
  phone: maxWidthQuery("sm"),
  /** Primary input is a finger rather than a mouse or pen. */
  coarsePointer: "(pointer: coarse)"
} as const;
