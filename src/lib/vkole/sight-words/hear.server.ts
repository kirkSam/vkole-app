import "@tanstack/react-start/server-only";
import { VEKOLE_SETTINGS } from "@kirkpatrick/vekole-engine";
import { anySightAlternativeMatches } from "@kirkpatrick/vekole-engine/server";
import { isSightBand } from "@/lib/vkole/constants";
import { PARENT_NEEDS_VOICE, voiceAnswersAllowed, type VoiceConsent } from "@/lib/voice-consent";
import { bandWords, entryFor } from "@/lib/vkole/sight-words/words";

/** A spoken alternative is cut here, before any cleaning. The package answer limit is 500. */
export const SIGHT_ALTERNATIVE_CHARS = 200;

/** At most five alternatives, each cut to 200 characters, before the matcher trims them. */
export function capSightAlternatives(alternatives: readonly string[]): string[] {
  return alternatives
    .slice(0, VEKOLE_SETTINGS.recognitionAlternatives)
    .map((item) => item.slice(0, SIGHT_ALTERNATIVE_CHARS));
}

/** Pronunciation matching stays on the server. The dictionary is not for the phone bundle. */
export function matchSightHearing(word: string, band: string, alternatives: readonly string[]): boolean {
  const heard = capSightAlternatives(alternatives);
  if (!isSightBand(band)) return false;
  const list = bandWords(band).map((item) => item.trim()).filter(Boolean);
  const wanted = word.trim();
  if (!list.some((item) => item.toLowerCase() === wanted.toLowerCase())) return false;
  const also = entryFor(band, 0, wanted).also;
  return anySightAlternativeMatches(wanted, heard, list, also);
}

/**
 * Voice must already be allowed. A missing or declined answer throws.
 * It does not return a miss. The signed-in check is schoolMiddleware.
 */
export function scoreSightHearing(
  voice: VoiceConsent | null | undefined,
  word: string,
  band: string,
  alternatives: readonly string[],
): { match: boolean } {
  if (!voiceAnswersAllowed(voice)) throw new Error(PARENT_NEEDS_VOICE);
  return { match: matchSightHearing(word, band, alternatives) };
}
