import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { isAllowedExternalUrl } = require("../app/electron/external-navigation.cjs") as {
	isAllowedExternalUrl: (value: string) => boolean;
};

describe("Electron external navigation policy", () => {
	it.each([
		"https://example.com/levels/1",
		"http://localhost:54323/confirm"
	])("allows browser-safe URL %s", (url) => {
		expect(isAllowedExternalUrl(url)).toBe(true);
	});

	it.each([
		"javascript:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"file:///C:/Users/example/secret.txt",
		"mailto:user@example.com",
		"app://local/index.html",
		"not a URL"
	])("rejects URL %s", (url) => {
		expect(isAllowedExternalUrl(url)).toBe(false);
	});
});
