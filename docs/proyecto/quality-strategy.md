# Quality strategy

## Constraint

One maintainer. Quality checks must catch high-risk regressions without creating a daily review queue.

## Pull requests

`Pull Request Quality` runs:

- unit tests;
- UI responsive and shared-color contracts;
- production build.

It does not install a browser or run screenshots. Fast feedback wins on a one-person project.

## Main branch

`Deploy GitHub Pages` runs the full browser suite after unit tests. Chromium is cached. Responsive screenshots remain CI evidence for menu, catalog, campaign, drafts, editor, and play. Evidence expires after seven days.

## Visual regression decision

No pixel-baseline comparison yet. Baselines require a pinned container, reviewed image updates, and cross-platform generation rules. That maintenance cost is not justified while screens and backend data flows are still moving.

Use the main-branch screenshot artifact for deliberate visual review. Add `toHaveScreenshot` baselines only after a screen is stable for a full release cycle or after a recurring visual regression.

## Accessibility decision

Automated browser tests cover keyboard state changes and ARIA contracts for custom controls. Manual release checks remain: keyboard-only flow, 200% zoom, Windows high contrast, and one screen-reader pass. No new axe dependency until those checks find a gap automated rules would catch.

## Color governance

`npm run check:ui-contract` rejects raw hexadecimal colors in shared primitives and base styles. Scoped palette colors remain allowed only in their documented owner stylesheets. See [ui-color-system.md](ui-color-system.md).
