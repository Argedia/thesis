import postcss from "postcss";
import { describe, expect, it } from "vitest";
import hoverOnlyOnHoverDevices from "../app/postcss/hover-only-on-hover-devices.js";

/** Collapses formatting so assertions compare structure, not whitespace. */
const normalize = (css: string): string => css.replace(/\s+/g, " ").replace(/\s*([{};,])\s*/g, "$1").trim();

const transform = async (css: string): Promise<string> =>
  normalize((await postcss([hoverOnlyOnHoverDevices()]).process(css, { from: undefined })).css);

describe("hover-only-on-hover-devices", () => {
  it("moves hover rules into a hover-capable media query", async () => {
    expect(await transform(".a:hover { color: red; }")).toBe(normalize("@media (hover: hover) { .a:hover { color: red; } }"));
  });

  it("keeps non-hover selectors of a mixed rule unconditional", async () => {
    expect(await transform(".a:hover, .a:focus-visible { color: red; }")).toBe(
      normalize(".a:focus-visible { color: red; } @media (hover: hover) { .a:hover { color: red; } }")
    );
  });

  it("nests inside existing media queries and leaves other rules alone", async () => {
    expect(await transform("@media (max-width: 640px) { .a:hover { color: red; } .b { color: blue; } }")).toBe(
      normalize("@media (max-width: 640px) { @media (hover: hover) { .a:hover { color: red; } } .b { color: blue; } }")
    );
  });

  it("does not wrap rules that are already scoped to hover devices", async () => {
    const css = "@media (hover: hover) { .a:hover { color: red; } }";
    expect(await transform(css)).toBe(normalize(css));
  });
});
