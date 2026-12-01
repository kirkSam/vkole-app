import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { VEKOLE_SETTINGS } from "@kirkpatrick/vekole-engine";
import { anySightAlternativeMatches } from "@kirkpatrick/vekole-engine/server";
import { sightAlternatives } from "./alternatives.ts";
import { sightServerCheck } from "./check.ts";
import { capSightAlternatives, matchSightHearing, scoreSightHearing, SIGHT_ALTERNATIVE_CHARS } from "./hear.server.ts";
import { PARENT_NEEDS_VOICE, VOICE_NOT_ASKED, type VoiceConsent } from "@/lib/voice-consent";

describe("sight hearing", () => {
  it("accepts a Southern form from a later alternative on the current list", () => {
    assert.equal(matchSightHearing("again", "D-1", ["hello", "nope", "agin"]), true);
    assert.equal(matchSightHearing("any", "D-1", ["inny"]), true);
    assert.equal(matchSightHearing("an", "D-1", ["un"]), true);
    assert.equal(matchSightHearing("an", "D-1", ["xx", "and", "an"]), true);
  });

  it("rejects a different word, including ran for run", () => {
    assert.equal(matchSightHearing("run", "D-PP", ["ran"]), false);
    assert.equal(matchSightHearing("to", "D-PP", ["go"]), false);
    assert.equal(anySightAlternativeMatches("an", ["in"], ["an", "in", "and", "on"]), false);
    assert.equal(matchSightHearing("to", "D-PP", ["two"]), true);
    assert.equal(matchSightHearing("two", "D-PP", ["too"]), true);
  });

  it("checks the server once on the final result, not on each guess", () => {
    const first = sightServerCheck({ sent: false, heard: [], alternatives: ["agi"], final: false, windowEnded: false });
    assert.equal(first.send, false);
    const second = sightServerCheck({ sent: first.sent, heard: first.heard, alternatives: ["agin"], final: false, windowEnded: false });
    assert.equal(second.send, false);
    const final = sightServerCheck({
      sent: second.sent,
      heard: second.heard,
      alternatives: ["agin", "again"],
      final: true,
      windowEnded: false,
    });
    assert.equal(final.send, true);
    assert.equal(final.reason, "final");
    assert.deepEqual(final.heard, ["agin", "again"]);
    assert.equal(matchSightHearing("again", "D-1", final.heard), true);
    const extra = sightServerCheck({ sent: final.sent, heard: final.heard, alternatives: ["again"], final: true, windowEnded: true });
    assert.equal(extra.send, false);
  });

  it("checks the last guess once when the window ends without a final", () => {
    const partial = sightServerCheck({ sent: false, heard: [], alternatives: ["un"], final: false, windowEnded: false });
    const ended = sightServerCheck({ sent: partial.sent, heard: partial.heard, alternatives: [], final: false, windowEnded: true });
    assert.equal(ended.send, true);
    assert.equal(ended.reason, "window");
    assert.deepEqual(ended.heard, ["un"]);
    assert.equal(matchSightHearing("an", "D-1", ended.heard), true);
    const again = sightServerCheck({ sent: ended.sent, heard: ended.heard, alternatives: ["an"], final: true, windowEnded: true });
    assert.equal(again.send, false);
    const silence = sightServerCheck({ sent: false, heard: [], alternatives: [], final: false, windowEnded: true });
    assert.equal(silence.send, false);
  });

  it("keeps five alternatives and does not import the dictionary into the screen", () => {
    assert.equal(VEKOLE_SETTINGS.recognitionAlternatives, 5);
    const heard = sightAlternatives(
      [{ transcript: " one " }, { transcript: "" }, { transcript: "two" }, { transcript: "three" }, { transcript: "four" }, { transcript: "five" }, { transcript: "six" }],
      VEKOLE_SETTINGS.recognitionAlternatives,
    );
    assert.deepEqual(heard, ["one", "two", "three", "four", "five"]);
    const stage = readFileSync(new URL("../../../components/sight-word-stage.tsx", import.meta.url), "utf8");
    assert.equal(stage.includes("hearSightWord"), true);
    assert.equal(stage.includes("sightServerCheck"), true);
    assert.equal(stage.includes("windowEnded: true"), true);
    assert.equal(stage.includes("recognitionAlternatives"), true);
    assert.equal(stage.includes("@kirkpatrick/vekole-engine/server"), false);
    assert.equal(stage.includes("cmudict"), false);
    const hear = readFileSync(new URL("./hear.ts", import.meta.url), "utf8");
    assert.equal(hear.includes("@kirkpatrick/vekole-engine/server"), false);
    const server = readFileSync(new URL("./hear.server.ts", import.meta.url), "utf8");
    assert.equal(server.includes("server-only"), true);
    assert.equal(server.includes("@kirkpatrick/vekole-engine/server"), true);
    assert.equal(hear.includes("schoolMiddleware"), true);
    assert.equal(hear.includes("scoreSightHearing"), true);
  });

  it("biases Android 13+ on-device recognition toward the expected word", () => {
    execFileSync(process.execPath, ["scripts/patch-speech-bias.mjs"], { cwd: fileURLToPath(new URL("../../../../", import.meta.url)) });
    const java = readFileSync(
      new URL("../../../../node_modules/@capgo/capacitor-speech-recognition/android/src/main/java/app/capgo/speechrecognition/SpeechRecognitionPlugin.java", import.meta.url),
      "utf8",
    );
    assert.equal(java.includes("VEKOLE biasing strings"), true);
    assert.equal(java.includes("android.speech.extra.BIASING_STRINGS"), true);
    assert.equal(java.includes("Build.VERSION.SDK_INT >= 33"), true);
    const listener = readFileSync(new URL("../../speech/listener.ts", import.meta.url), "utf8");
    assert.equal(listener.includes("biasingStrings"), true);
    assert.equal(listener.includes("recognitionAlternatives"), true);
    assert.equal(listener.includes("|| 5"), false);
    const stage = readFileSync(new URL("../../../components/sight-word-stage.tsx", import.meta.url), "utf8");
    assert.equal(stage.includes("biasingStrings = [word]"), true);
  });
});

const allowed: VoiceConsent = {
  status: "allowed",
  decidedAt: "2026-11-01T00:00:00.000Z",
  wordingVersion: "v2",
};

const declined: VoiceConsent = {
  status: "declined",
  decidedAt: "2026-11-01T00:00:00.000Z",
  wordingVersion: "v2",
};

describe("sight hearing session and caps", () => {
  it("rejects a listen that was never allowed or was declined", () => {
    assert.throws(() => scoreSightHearing(VOICE_NOT_ASKED, "again", "D-1", ["again"]), /parent needs to turn on voice/i);
    assert.throws(() => scoreSightHearing(null, "again", "D-1", ["again"]), /parent needs to turn on voice/i);
    assert.throws(() => scoreSightHearing(declined, "again", "D-1", ["again"]), new RegExp(PARENT_NEEDS_VOICE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });

  it("matches a known word and rejects a different one when voice is allowed", () => {
    assert.deepEqual(scoreSightHearing(allowed, "again", "D-1", ["agin"]), { match: true });
    assert.deepEqual(scoreSightHearing(allowed, "again", "D-1", ["hello"]), { match: false });
  });

  it("gives the matcher at most five alternatives, cut to 200 characters first", () => {
    const fifth = Array.from({ length: 50 }, () => "nope");
    fifth[4] = "agin";
    assert.equal(scoreSightHearing(allowed, "again", "D-1", fifth).match, true);
    const sixth = Array.from({ length: 50 }, () => "nope");
    sixth[5] = "agin";
    assert.equal(scoreSightHearing(allowed, "again", "D-1", sixth).match, false);
    const noisy = `agin${" ".repeat(400)}`;
    const late = `${"x".repeat(SIGHT_ALTERNATIVE_CHARS)} agin`;
    assert.equal(capSightAlternatives([noisy, late]).every((item) => item.length === SIGHT_ALTERNATIVE_CHARS), true);
    assert.equal(scoreSightHearing(allowed, "again", "D-1", [noisy]).match, true);
    assert.equal(scoreSightHearing(allowed, "again", "D-1", [late]).match, false);
  });

  it("builds hearSightWord with the same school middleware markSightWord uses", () => {
    const hear = readFileSync(new URL("./hear.ts", import.meta.url), "utf8");
    const climbs = readFileSync(new URL("../../climbs.ts", import.meta.url), "utf8");
    const schoolImport = 'import { schoolMiddleware } from "@/lib/school-middleware";';
    assert.equal(hear.includes(schoolImport), true);
    assert.equal(climbs.includes(schoolImport), true);
    const attached = (source: string, name: string) => {
      const start = source.indexOf(`export const ${name} = createServerFn({ method: "POST" })`);
      const handler = source.indexOf(".handler(", start);
      return start >= 0 && handler > start && source.slice(start, handler).includes(".middleware([schoolMiddleware])");
    };
    assert.equal(attached(hear, "hearSightWord"), true);
    assert.equal(attached(climbs, "markSightWord"), true);
  });
});
