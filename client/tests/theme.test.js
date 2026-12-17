import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeThemePreference,
  resolveEffectiveTheme,
  resolveIstScheduledTheme,
} from "../src/utils/theme.js";

describe("Frontend IST theme scheduling and preference helpers", () => {
  it("resolves Light from 5:00 AM to 11:59 AM IST and Dark from 12:00 PM to 4:59 AM IST", () => {
    assert.equal(resolveIstScheduledTheme(new Date("2026-06-15T23:29:00.000Z")), "dark");
    assert.equal(resolveIstScheduledTheme(new Date("2026-06-15T23:30:00.000Z")), "light");
    assert.equal(resolveIstScheduledTheme(new Date("2026-06-16T06:29:00.000Z")), "light");
    assert.equal(resolveIstScheduledTheme(new Date("2026-06-16T06:30:00.000Z")), "dark");
  });

  it("overrides IST schedule when manual light or dark preference is chosen", () => {
    const morningIst = new Date("2026-06-16T03:30:00.000Z"); // 09:00 AM IST
    const nightIst = new Date("2026-06-16T16:30:00.000Z"); // 10:00 PM IST

    const manualDark = resolveEffectiveTheme("dark", morningIst);
    assert.equal(manualDark.resolvedTheme, "dark");
    assert.equal(manualDark.source, "manual");
    assert.equal(manualDark.scheduledTheme, "light");

    const manualLight = resolveEffectiveTheme("light", nightIst);
    assert.equal(manualLight.resolvedTheme, "light");
    assert.equal(manualLight.source, "manual");
    assert.equal(manualLight.scheduledTheme, "dark");
  });

  it("defaults invalid or missing preferences cleanly to auto", () => {
    assert.equal(normalizeThemePreference(null), "auto");
    assert.equal(normalizeThemePreference("midnight"), "auto");
    assert.equal(normalizeThemePreference("light"), "light");
  });
});
