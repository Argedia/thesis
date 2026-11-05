import process from "node:process";

const endpoint = process.argv[2] ?? "http://127.0.0.1:9222";
const includeControls = process.argv.includes("--controls");
const controlsRoute = process.argv.find((argument) => argument.startsWith("--controls-route="))?.split("=")[1];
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
    exceptions.push(message.params.exceptionDetails.text);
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

await send("Runtime.enable");

const assetProbes = await evaluate(`
  Promise.all(["levels/campaign-worlds.json", "levels/index.json"].map(async (assetPath) => {
    try {
      const response = await fetch(new URL(assetPath, document.baseURI));
      return {
        assetPath,
        url: response.url,
        status: response.status,
        ok: response.ok,
        contentType: response.headers.get("content-type"),
        bodyStart: (await response.text()).slice(0, 120)
      };
    } catch (error) {
      return { assetPath, error: String(error), stack: error.stack };
    }
  }))
`);
if (assetProbes.some((probe) => !probe.ok)) {
  throw new Error(`Bundled asset fetch failed: ${JSON.stringify(assetProbes)}`);
}

const routes = [
  { hash: "#/", expectedTexts: [] },
  { hash: "#/campaign", expectedTexts: ["Mundo 1", "World 1"] },
  { hash: "#/play/campaign-w1-l1-first-contact", expectedTexts: ["W1-L1"] },
  { hash: "#/play", expectedTexts: ["Mixed Playground"] },
  { hash: "#/play/sandbox-mixed-structures", expectedTexts: ["Mixed Playground"] },
  { hash: "#/editor", expectedTexts: [] },
  { hash: "#/settings", expectedTexts: [] }
];
const snapshots = [];
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

for (const route of routes) {
  await evaluate(`location.hash = ${JSON.stringify(route.hash)}; true`);
  let snapshot;
  for (let attempt = 0; attempt < 35; attempt += 1) {
    await wait(200);
    snapshot = await evaluate(`({
      hash: location.hash,
      title: document.title,
      text: document.body.innerText.slice(0, 6000),
      rootChildren: document.querySelector("#root")?.childElementCount ?? 0
    })`);
    const ready = snapshot.rootChildren > 0
      && snapshot.text.trim().length >= 20
      && (route.expectedTexts.length === 0
        || route.expectedTexts.some((expectedText) => snapshot.text.includes(expectedText)));
    if (ready) break;
  }
  if (!snapshot) throw new Error(`No renderer snapshot for route: ${route.hash}`);
  if (snapshot.hash !== route.hash) throw new Error(`Route mismatch: ${route.hash}`);
  if (snapshot.rootChildren === 0 || snapshot.text.trim().length < 20) {
    throw new Error(`Empty renderer for route: ${route.hash}`);
  }
  if (
    route.expectedTexts.length > 0
    && !route.expectedTexts.some((expectedText) => snapshot.text.includes(expectedText))
  ) {
    throw new Error(
      `Expected text not rendered for route ${route.hash}: ${route.expectedTexts.join(" or ")}\n${snapshot.text.slice(0, 800)}`
        + `\nAsset probes: ${JSON.stringify(assetProbes)}`
    );
  }
  const routeSnapshot = { hash: snapshot.hash, title: snapshot.title, textLength: snapshot.text.length };
  if (includeControls && (!controlsRoute || controlsRoute === route.hash)) {
    routeSnapshot.controls = await evaluate(`
      [...document.querySelectorAll("button, input, select, textarea, [role='button']")].map((element, index) => ({
        index,
        tag: element.tagName.toLowerCase(),
        text: (element.innerText || element.value || "").trim().slice(0, 120),
        ariaLabel: element.getAttribute("aria-label"),
        title: element.getAttribute("title"),
        type: element.getAttribute("type"),
        disabled: element.disabled === true,
        className: typeof element.className === "string" ? element.className.slice(0, 160) : ""
      }))
    `);
  }
  snapshots.push(routeSnapshot);
  console.log(`smoke route ok: ${snapshot.hash}`);
}

socket.close();

if (exceptions.length > 0) {
  throw new Error(`Renderer exceptions: ${exceptions.join(" | ")}`);
}

console.log(JSON.stringify({ assetProbes, routes: snapshots }, null, 2));
