import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveAutomaticIstTheme, resolveUserTheme } from "../../src/utils/theme.js";
import { updateThemePreferenceSchema } from "../../src/validators/auth.validator.js";

describe("IST theme resolution utilities", () => {
  it("applies light theme from 5:00 AM to 11:59 AM IST and dark theme from 12:00 PM to 4:59 AM IST", () => {
    // IST is UTC+05:30:
    // 23:29 UTC prev day = 04:59 AM IST -> dark
    assert.equal(resolveAutomaticIstTheme(new Date("2026-06-15T23:29:00.000Z")), "dark");
    // 23:30 UTC prev day = 05:00 AM IST -> light
    assert.equal(resolveAutomaticIstTheme(new Date("2026-06-15T23:30:00.000Z")), "light");
    // 06:29 UTC = 11:59 AM IST -> light
    assert.equal(resolveAutomaticIstTheme(new Date("2026-06-16T06:29:00.000Z")), "light");
    // 06:30 UTC = 12:00 PM IST -> dark
    assert.equal(resolveAutomaticIstTheme(new Date("2026-06-16T06:30:00.000Z")), "dark");
    // 18:30 UTC = 00:00 AM IST -> dark
    assert.equal(resolveAutomaticIstTheme(new Date("2026-06-16T18:30:00.000Z")), "dark");
  });

  it("allows manual light and dark preferences to override automatic IST scheduling", () => {
    const nightIst = new Date("2026-06-16T15:30:00.000Z"); // 21:00 IST (night)
    const morningIst = new Date("2026-06-16T03:00:00.000Z"); // 08:30 IST (morning)

    const forcedLight = resolveUserTheme("light", nightIst);
    assert.equal(forcedLight.preference, "light");
    assert.equal(forcedLight.resolvedTheme, "light");
    assert.equal(forcedLight.source, "manual");
    assert.equal(forcedLight.scheduledTheme, "dark");

    const forcedDark = resolveUserTheme("dark", morningIst);
    assert.equal(forcedDark.preference, "dark");
    assert.equal(forcedDark.resolvedTheme, "dark");
    assert.equal(forcedDark.source, "manual");
    assert.equal(forcedDark.scheduledTheme, "light");
  });

  it("defaults missing or unknown preferences to automatic IST scheduling", () => {
    const morningIst = new Date("2026-06-16T02:00:00.000Z"); // 07:30 IST

    const missingPref = resolveUserTheme(undefined, morningIst);
    assert.equal(missingPref.preference, "auto");
    assert.equal(missingPref.resolvedTheme, "light");
    assert.equal(missingPref.source, "ist_schedule");
    assert.equal(missingPref.timeZone, "Asia/Kolkata");
  });

  it("validates theme preference updates with Zod", () => {
    assert.equal(updateThemePreferenceSchema.safeParse({ themePreference: "auto" }).success, true);
    assert.equal(updateThemePreferenceSchema.safeParse({ themePreference: "light" }).success, true);
    assert.equal(updateThemePreferenceSchema.safeParse({ themePreference: "dark" }).success, true);
    assert.equal(updateThemePreferenceSchema.safeParse({ themePreference: "sepia" }).success, false);
  });
});
