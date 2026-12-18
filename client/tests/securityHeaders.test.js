import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, "..");

describe("Cloudflare Pages CSP, external theme-init script, and Razorpay policy", () => {
  it("loads /theme-init.js externally without inline scripts in client/index.html", () => {
    const html = fs.readFileSync(path.join(clientRoot, "index.html"), "utf8");
    const themeScriptPath = path.join(clientRoot, "public", "theme-init.js");

    assert.equal(fs.existsSync(themeScriptPath), true);
    assert.match(html, /<script\s+src="\/theme-init\.js"\s*><\/script>/);

    // Ensure no inline script code blocks remain inside index.html
    const scriptTags = Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi));
    assert.equal(scriptTags.length, 2);
    for (const [, attrs, body] of scriptTags) {
      assert.match(attrs, /\bsrc=/i);
      assert.equal(body.trim(), "");
    }
  });

  it("executes public/theme-init.js synchronously to apply manual and IST theme preferences", () => {
    const scriptSource = fs.readFileSync(path.join(clientRoot, "public", "theme-init.js"), "utf8");

    function runWithPref(storedPref) {
      const classes = new Set();
      const rootEl = {
        dataset: {},
        style: {},
        classList: {
          toggle(name, force) {
            if (force) classes.add(name);
            else classes.delete(name);
          },
          add(name) {
            classes.add(name);
          },
        },
      };

      const context = {
        Date,
        Intl,
        Number,
        window: {
          localStorage: {
            getItem: () => storedPref,
          },
        },
        document: {
          documentElement: rootEl,
        },
      };

      vm.runInNewContext(scriptSource, context);
      return { rootEl, classes };
    }

    const manualLight = runWithPref("light");
    assert.equal(manualLight.rootEl.dataset.theme, "light");
    assert.equal(manualLight.classes.has("dark"), false);

    const manualDark = runWithPref("dark");
    assert.equal(manualDark.rootEl.dataset.theme, "dark");
    assert.equal(manualDark.classes.has("dark"), true);

    const autoMode = runWithPref(null);
    assert.ok(["light", "dark"].includes(autoMode.rootEl.dataset.theme));
  });

  it("enforces strict production CSP and includes both Razorpay origins in Permissions-Policy", () => {
    const headersFile = fs.readFileSync(path.join(clientRoot, "public", "_headers"), "utf8");

    assert.match(
      headersFile,
      /Permissions-Policy:[^\n]*payment=\(self "https:\/\/checkout\.razorpay\.com" "https:\/\/api\.razorpay\.com"\)/
    );

    const cspMatch = /Content-Security-Policy:\s*([^\n]+)/.exec(headersFile);
    assert.ok(cspMatch);
    const csp = cspMatch[1];

    const scriptSrc = /script-src\s+([^;]+)/.exec(csp)?.[1] || "";
    assert.ok(scriptSrc.includes("'self'"));
    assert.ok(scriptSrc.includes("https://checkout.razorpay.com"));
    assert.equal(scriptSrc.includes("'unsafe-inline'"), false);

    const connectSrc = /connect-src\s+([^;]+)/.exec(csp)?.[1] || "";
    assert.equal(connectSrc.includes("localhost"), false);
    assert.equal(connectSrc.includes("127.0.0.1"), false);
    assert.ok(connectSrc.includes("https://*.onrender.com"));
    assert.ok(connectSrc.includes("wss://*.onrender.com"));
    assert.ok(connectSrc.includes("https://api.razorpay.com"));
    assert.ok(connectSrc.includes("https://lumberjack.razorpay.com"));
    assert.ok(connectSrc.includes("https://*.r2.cloudflarestorage.com"));
    assert.ok(connectSrc.includes("https://*.amazonaws.com"));
  });
});
