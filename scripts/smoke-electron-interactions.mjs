const endpoint = process.argv[2] ?? "http://127.0.0.1:9222";
const targets = await fetch(`${endpoint}/json/list`).then((response) => {
  if (!response.ok) throw new Error(`Could not list Electron targets: ${response.status}`);
  return response.json();
});
const page = targets.find((target) => target.type === "page" && !target.url.startsWith("devtools://"));
if (!page?.webSocketDebuggerUrl) throw new Error("Electron renderer target not found.");

const socket = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
const exceptions = [];
let requestId = 0;

socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.method === "Runtime.exceptionThrown") {
    exceptions.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    return;
  }
  if (!message.id) return;
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  clearTimeout(request.timeoutId);
  if (message.error) request.reject(new Error(message.error.message));
  else request.resolve(message.result);
});

await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++requestId;
    const timeoutId = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP request timed out: ${method}`));
    }, 15000);
    pending.set(id, { resolve, reject, timeoutId });
    socket.send(JSON.stringify({ id, method, params }));
  });

const evaluate = async (expression) => {
  const response = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  }
  return response.result.value;
};

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const waitFor = async (expression, label, timeoutMs = 8000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await wait(100);
  }
  throw new Error(`Timed out waiting for ${label}.`);
};
const click = async (selector) => {
  const clicked = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return false;
    element.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Element not found: ${selector}`);
};
const clickButtonText = async (text) => {
  const clicked = await evaluate(`(() => {
    const element = [...document.querySelectorAll("button, a")]
      .find((candidate) => candidate.textContent?.trim() === ${JSON.stringify(text)});
    if (!element) return false;
    element.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Control not found: ${text}`);
};
const navigate = async (hash, expectedText) => {
  await evaluate(`location.hash = ${JSON.stringify(hash)}; true`);
  await waitFor(
    `location.hash === ${JSON.stringify(hash)} && document.body.innerText.includes(${JSON.stringify(expectedText)})`,
    hash
  );
  await evaluate(`document.querySelector(".driver-popover-close-btn")?.click(); true`);
};
const rectFor = async (selector, index = 0) => {
  const rect = await evaluate(`(() => {
    const rects = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    const rect = rects[${index}];
    return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
  })()`);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    throw new Error(`Element has no usable rectangle: ${selector}[${index}]`);
  }
  return rect;
};
const pointerClick = async (selector, index = 0) => {
  const rect = await rectFor(selector, index);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
};
const drag = async (sourceSelector, targetSelector, targetIndex = 0) => {
  const source = await rectFor(sourceSelector);
  const target = await rectFor(targetSelector, targetIndex);
  const start = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const hit = await evaluate(`(() => {
    const sourceHit = document.elementFromPoint(${start.x}, ${start.y});
    return {
      matches: Boolean(sourceHit?.closest(${JSON.stringify(sourceSelector)})),
      topClass: typeof sourceHit?.className === "string" ? sourceHit.className : sourceHit?.tagName ?? null
    };
  })()`);
  if (!hit.matches) {
    throw new Error(`Drag source is covered: ${sourceSelector}; top=${hit.topClass}`);
  }
  const targetsSlot = targetSelector.includes("editor-block-instance-cavity");
  const end = targetsSlot
    ? { x: target.x + 20, y: target.y + 14 }
    : { x: target.x + target.width / 2, y: target.y + Math.min(target.height / 2, 32) };
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...start });
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    ...start,
    button: "left",
    buttons: 1,
    clickCount: 1
  });
  for (let step = 1; step <= 8; step += 1) {
    await send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: start.x + ((end.x - start.x) * step) / 8,
      y: start.y + ((end.y - start.y) * step) / 8,
      button: "left",
      buttons: 1
    });
    await wait(25);
  }
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...end,
    button: "left",
    buttons: 0,
    clickCount: 1
  });
};
const fillTextDialog = async (value) => {
  await waitFor(`Boolean(document.querySelector(".app-dialog .app-text-dialog-input"))`, "text dialog");
  await evaluate(`(() => {
    const input = document.querySelector(".app-dialog .app-text-dialog-input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  await click(".app-dialog .app-dialog-button:not(.secondary)");
  await waitFor(`!document.querySelector(".app-dialog")`, "dialog close");
};

await send("Runtime.enable");
await send("Input.setIgnoreInputEvents", { ignore: false });

const originalState = await evaluate(`({
  hash: location.hash,
  storage: Object.fromEntries(Object.entries(localStorage))
})`);
const results = {};

try {
  await navigate("#/settings", "");
  await clickButtonText("EN");
  await waitFor(
    `document.querySelector(".app-language-button.active")?.textContent?.trim() === "EN"`,
    "English language baseline"
  );
  const englishText = await evaluate(`document.body.innerText`);
  await clickButtonText("ES");
  await waitFor(
    `document.querySelector(".app-language-button.active")?.textContent?.trim() === "ES"`,
    "Spanish language"
  );
  const spanishText = await evaluate(`document.body.innerText`);
  if (spanishText === englishText) throw new Error("Language switch did not update visible text.");
  await clickButtonText("EN");
  await waitFor(
    `document.querySelector(".app-language-button.active")?.textContent?.trim() === "EN"`,
    "English language"
  );
  results.languageSwitch = "passed";

  await navigate("#/play", "Mixed Playground");
  await click(".preview-play-link");
  await waitFor(
    `location.hash === "#/play/sandbox-mixed-structures" && document.body.innerText.includes("Mixed Playground")`,
    "catalog level navigation"
  );
  await evaluate(`document.querySelector(".driver-popover-close-btn")?.click(); true`);
  await wait(200);
  results.catalogOpen = "passed";

  await waitFor(
    `Boolean(document.querySelector(".accent-expression-arithmetic")) && Boolean(document.querySelector(".editor-program-body"))`,
    "play editor surface"
  );
  await wait(500);
  const paletteVisible = await evaluate(`(() => {
    const rect = document.querySelector(".accent-expression-arithmetic")?.getBoundingClientRect();
    return Boolean(rect && rect.width > 0 && rect.height > 0);
  })()`);
  if (!paletteVisible) {
    const paletteCollapsed = await evaluate(
      `document.querySelector(".scratch-palette-left")?.classList.contains("collapsed") === true`
    );
    if (paletteCollapsed) await click(".scratch-palette-left .palette-panel-toggle");
    const expressionsCollapsed = await evaluate(
      `document.querySelector('[data-tutorial-anchor="editor-palette-group-expressions"]')?.getAttribute("aria-expanded") === "false"`
    );
    if (expressionsCollapsed) {
      await click('[data-tutorial-anchor="editor-palette-group-expressions"]');
    }
    await waitFor(
      `document.querySelector(".accent-expression-arithmetic")?.getBoundingClientRect().width > 0`,
      "expanded expression palette"
    );
  }

  await drag(".accent-expression-arithmetic", ".editor-program-body");
  await waitFor(
    `document.querySelectorAll(".editor-line-number[data-block-id]").length === 1`,
    "persisted operator insertion"
  );
  await waitFor(
    `document.querySelectorAll(".editor-block-instance-cavity:not(.filled)").length === 2`,
    "operator slots"
  );
  results.dragDrop = "passed";

  await click(".editor-line-number[data-block-id]");
  await waitFor(`Boolean(document.querySelector(".editor-line-number.breakpoint"))`, "breakpoint toggle");
  results.breakpoint = "passed";

  await click('[aria-label="Step"]');
  await wait(250);
  await click('[aria-label="Play"]');
  await wait(250);
  await click('[aria-label="Stop"]');
  await click('[aria-label="Clear"]');
  await click('[data-tutorial-anchor="play-reset-button"]');
  const statusText = await evaluate(
    `document.querySelector('[data-tutorial-anchor="play-output-status"]')?.textContent?.trim() ?? ""`
  );
  if (!statusText) throw new Error("Run controls did not render an output status.");
  results.runStepStopClearReset = "passed";

  const previewLabelBefore = await evaluate(
    `document.querySelector('[data-tutorial-anchor="play-preview-goal"]')?.getAttribute("aria-label")`
  );
  await click('[data-tutorial-anchor="play-preview-goal"]');
  await waitFor(
    `document.querySelector('[data-tutorial-anchor="play-preview-goal"]')?.getAttribute("aria-label") !== ${JSON.stringify(previewLabelBefore)}`,
    "goal preview"
  );
  await click('[data-tutorial-anchor="play-preview-goal"]');
  results.boardPreview = "passed";

  await navigate("#/editor", "New level");
  await clickButtonText("New level");
  await fillTextDialog("Smoke interaction level");
  await waitFor(
    `location.hash.startsWith("#/editor/") && Boolean(document.querySelector('[data-tutorial-anchor="editor-actions"]'))`,
    "editor shell"
  );
  const editorPartsPresent = await evaluate(`[
    '[data-tutorial-anchor="editor-palette-base"]',
    '[data-tutorial-anchor="editor-program-body"]',
    '[data-tutorial-anchor="editor-board-config-button"]'
  ].every((selector) => Boolean(document.querySelector(selector)))`);
  if (!editorPartsPresent) throw new Error("Editor shell is missing a required extension surface.");
  results.inputDialog = "passed";
  results.levelEditor = "passed";

  if (exceptions.length > 0) {
    throw new Error(`Renderer exceptions: ${exceptions.join(" | ")}`);
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await evaluate(`(() => {
    localStorage.clear();
    for (const [key, value] of Object.entries(${JSON.stringify(originalState.storage)})) {
      localStorage.setItem(key, value);
    }
    location.hash = ${JSON.stringify(originalState.hash || "#/")};
    return true;
  })()`).catch(() => undefined);
  socket.close();
}
