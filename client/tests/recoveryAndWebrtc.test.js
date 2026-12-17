import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluatePasswordStrength } from "../src/features/auth/passwordStrength.js";
import { getIceServersConfig } from "../src/features/meetings/webrtcConfig.js";
import { isValidEmail } from "../src/utils/validators.js";

describe("Frontend password recovery validation and WebRTC ICE configuration", () => {
  it("validates email formatting and strong password requirements accurately", () => {
    assert.equal(isValidEmail("learner@example.com"), true);
    assert.equal(isValidEmail("invalid-email"), false);

    assert.equal(evaluatePasswordStrength("weak").isValid, false);
    assert.equal(evaluatePasswordStrength("alllowercase1").isValid, false);
    assert.equal(evaluatePasswordStrength("NoNumbersHere").isValid, false);

    const strong = evaluatePasswordStrength("RecoveredPass1");
    assert.equal(strong.isValid, true);
    assert.equal(strong.score, 4);
    assert.equal(strong.label, "Strong");
  });

  it("provides default STUN servers, parses custom TURN configuration, and falls back on malformed JSON", () => {
    const defaults = getIceServersConfig("");
    assert.ok(Array.isArray(defaults));
    assert.ok(defaults.length >= 2);
    assert.ok(defaults.every((entry) => typeof entry.urls === "string" && entry.urls.startsWith("stun:")));

    const customTurnJson = JSON.stringify([
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "turn:turn.example.com:3478", username: "turnuser", credential: "turnsecret" },
    ]);
    const parsedTurn = getIceServersConfig(customTurnJson);
    assert.equal(parsedTurn.length, 2);
    assert.equal(parsedTurn[1].urls, "turn:turn.example.com:3478");

    const fallbackFromMalformed = getIceServersConfig("{not-valid-json");
    assert.deepEqual(fallbackFromMalformed, defaults);
  });
});
