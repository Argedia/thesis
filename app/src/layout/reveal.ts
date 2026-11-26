/**
 * Layout containers that can hide part of their content (for example the
 * compact Workspace showing one pane at a time) listen for this event and make
 * the requesting element visible. Code that needs an element on screen, such as
 * a tutorial step, dispatches it without knowing which container owns it.
 */
export const REVEAL_REQUEST_EVENT = "app:reveal-request";

export const requestReveal = (element: Element): void => {
  element.dispatchEvent(new CustomEvent(REVEAL_REQUEST_EVENT, { bubbles: true }));
};
