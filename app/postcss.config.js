import purgecss from "@fullhuman/postcss-purgecss";
import hoverOnlyOnHoverDevices from "./postcss/hover-only-on-hover-devices.js";

export default {
  plugins: [
    hoverOnlyOnHoverDevices(),
    purgecss({
      content: [
        "./index.html",
        "./src/**/*.{ts,tsx}",
      ],
      defaultExtractor: (content) => content.match(/[\w-/:]+(?<!:)/g) || [],
      safelist: {
        standard: [/^:/],
      },
    }),
  ],
};
