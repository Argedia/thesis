const { app, BrowserWindow, protocol, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { isAllowedExternalUrl } = require("./external-navigation.cjs");

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const isDebug = process.env.ELECTRON_DEBUG === "1";
const appIconPath = path.join(__dirname, "..", "build", "icon.ico");

// Keep automated desktop checks isolated from the user's saved levels.
if (process.env.THESIS_E2E_USER_DATA) app.setPath("userData", process.env.THESIS_E2E_USER_DATA);

protocol.registerSchemesAsPrivileged([
	{
		scheme: "app",
		privileges: {
			standard: true,
			secure: true,
			corsEnabled: true,
			supportFetchAPI: true,
			stream: true
		}
	}
]);

function log(...args) {
	console.log("[electron]", ...args);
}

function openExternalUrl(url) {
	if (!isAllowedExternalUrl(url)) {
		log("blocked external URL", url);
		return;
	}

	void shell.openExternal(url).catch((error) => {
		log("failed to open external URL", { url, error: String(error) });
	});
}

function registerAppProtocol() {
	protocol.handle("app", (request) => {
		const url = new URL(request.url);
		const relativePath = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
		const distRoot = path.resolve(__dirname, "..", "dist");
		const filePath = path.resolve(distRoot, relativePath);
		const pathFromDist = path.relative(distRoot, filePath);

		if (pathFromDist.startsWith("..") || path.isAbsolute(pathFromDist)) {
			return new Response("Not found", { status: 404 });
		}

		if (!fs.existsSync(filePath)) {
			return new Response("Not found", { status: 404 });
		}

		const contentTypes = {
			".css": "text/css; charset=utf-8",
			".html": "text/html; charset=utf-8",
			".ico": "image/x-icon",
			".js": "text/javascript; charset=utf-8",
			".json": "application/json; charset=utf-8",
			".png": "image/png",
			".svg": "image/svg+xml"
		};
		const contentType = contentTypes[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";

		return new Response(fs.readFileSync(filePath), {
			status: 200,
			headers: { "Content-Type": contentType }
		});
	});
}

function createWindow() {
	const win = new BrowserWindow({
		show: process.env.THESIS_E2E_HIDDEN !== "1",
		width: 1440,
		height: 960,
		minWidth: 1100,
		minHeight: 720,
		icon: fs.existsSync(appIconPath) ? appIconPath : undefined,
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(__dirname, "preload.cjs"),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: false
		}
	});

	win.webContents.setWindowOpenHandler(({ url }) => {
		openExternalUrl(url);
		return { action: "deny" };
	});

	win.webContents.on("will-navigate", (event, url) => {
		event.preventDefault();
		openExternalUrl(url);
	});

	win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
		log("did-fail-load", { errorCode, errorDescription, validatedURL });
	});

	win.webContents.on("render-process-gone", (_event, details) => {
		log("render-process-gone", details);
	});

	win.webContents.on("console-message", (_event, level, message, line, sourceId) => {
		log("renderer-console", { level, message, line, sourceId });
	});

	if (isDev) {
		log("loading dev server", process.env.VITE_DEV_SERVER_URL);
		win.loadURL(process.env.VITE_DEV_SERVER_URL);
		win.webContents.openDevTools({ mode: "detach" });
		return;
	}

	const indexPath = path.join(__dirname, "..", "dist", "index.html");
	if (!fs.existsSync(indexPath)) {
		throw new Error(`Desktop renderer build missing: ${indexPath}`);
	}
	log("loading app protocol", indexPath);
	win.loadURL("app://local/index.html");

	if (isDebug) {
		win.webContents.openDevTools({ mode: "detach" });
	}
}

app.whenReady().then(() => {
	log("app ready", { isDev, isDebug });
	if (process.platform === "win32") {
		app.setAppUserModelId("com.argedia.thesis");
	}
	if (!isDev) {
		registerAppProtocol();
	}
	createWindow();

	app.on("activate", () => {
		if (BrowserWindow.getAllWindows().length === 0) {
			createWindow();
		}
	});
});

app.on("window-all-closed", () => {
	if (process.platform !== "darwin") {
		app.quit();
	}
});
