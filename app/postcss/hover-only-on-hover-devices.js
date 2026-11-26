/**
 * Scopes every `:hover` rule to devices that can actually hover.
 *
 * Touch browsers apply `:hover` on tap and keep it until the next tap
 * elsewhere, which leaves buttons looking pressed or lifted. Writing each
 * hover rule inside `@media (hover: hover)` by hand is easy to forget, so this
 * plugin does it at build time. In a rule that mixes selectors, only the
 * `:hover` ones move, so shared `:focus-visible` styles keep working on touch.
 */
const HOVER_MEDIA = "(hover: hover)";

const isInsideHoverMedia = (node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "atrule" && parent.name === "media" && parent.params === HOVER_MEDIA) {
      return true;
    }
  }
  return false;
};

/** @type {import("postcss").PluginCreator<void>} */
const hoverOnlyOnHoverDevices = () => ({
  postcssPlugin: "hover-only-on-hover-devices",
  Rule(rule, { AtRule }) {
    if (isInsideHoverMedia(rule)) return;
    const hoverSelectors = rule.selectors.filter((selector) => selector.includes(":hover"));
    if (hoverSelectors.length === 0) return;

    const media = new AtRule({ name: "media", params: HOVER_MEDIA });
    media.append(rule.clone({ selectors: hoverSelectors }));
    rule.after(media);

    const otherSelectors = rule.selectors.filter((selector) => !selector.includes(":hover"));
    if (otherSelectors.length > 0) {
      rule.selectors = otherSelectors;
    } else {
      rule.remove();
    }
  }
});
hoverOnlyOnHoverDevices.postcss = true;

export default hoverOnlyOnHoverDevices;
