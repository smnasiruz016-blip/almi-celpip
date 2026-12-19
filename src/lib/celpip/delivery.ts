// RR-475 · Speaking delivery metrics: words per minute, the longest pause, filler words and how much of the speaking time was used.
// No new paid API. Two sources only:
//   - the browser recording: while recording, a Web Audio AnalyserNode reads the loudness ~20 times a second; createPauseTracker()
//     (below, pure) turns those readings into the longest pause and the moment the learner last spoke. The client sends
//     durationSec, longestPauseSec and spokeUntilSec with the audio.
//   - the transcript the app already gets from Whisper.
// Everything is computed on the server by deliveryMetrics() and stored in the attempt's response, next to the transcript.
//
// These numbers are APPROXIMATE, and the result page says so:
//   - a pause is a stretch of quiet between two stretches of speech (quiet before the first word and after the last is not a pause);
//     "quiet" is a loudness under a fixed threshold, so a noisy room hides pauses and a very soft voice can create them;
//   - speech recognition often drops filler words, so the filler count is a floor, not an exact count;
//   - "like", "kind of" and "sort of" are also ordinary words; the rules below only count the filler uses we can spot from text.
import { countWords } from "@/lib/celpip/words";

/** single filler words, counted wherever they appear */
export const FILLER_WORDS: readonly string[] = ["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "hmm"];
/** filler phrases, counted wherever they appear, except "kind of" / "sort of" after a word like "what", "a" or "this"
 *  ("what kind of job", "a sort of tool" are not fillers) */
export const FILLER_PHRASES: readonly string[] = ["you know", "i mean", "sort of", "kind of"];
/** "like" counts only when it is set off by a comma (", like," / "like,") or doubled ("like like"): its filler use */
export const LIKE_RULE = '"like" is counted only when it is set off by a comma or said twice in a row';

const KIND_OF_NOT_FILLER = new Set(["what", "which", "the", "a", "an", "this", "that", "these", "those", "any", "some", "every", "one", "same", "different", "other", "another", "no", "all"]);

export type FillerCount = { total: number; byFiller: Record<string, number> };

/** filler words in a transcript, by the rules above (approximate) */
export function countFillers(transcript: string): FillerCount {
  const byFiller: Record<string, number> = {};
  const add = (k: string) => { byFiller[k] = (byFiller[k] ?? 0) + 1; };
  // tokens keep a trailing comma flag, so "like," and ", like" can be seen
  const raw = (transcript ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const tok = raw.map((t) => ({ w: t.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, ""), commaAfter: /,$/.test(t), commaBefore: /^,/.test(t) }));
  for (let i = 0; i < tok.length; i++) {
    const w = tok[i].w;
    if (!w) continue;
    if (FILLER_WORDS.includes(w)) { add(w); continue; }
    const next = tok[i + 1]?.w ?? "";
    const pair = `${w} ${next}`;
    if (FILLER_PHRASES.includes(pair)) {
      const prev = tok[i - 1]?.w ?? "";
      if ((pair === "kind of" || pair === "sort of") && KIND_OF_NOT_FILLER.has(prev)) continue;
      add(pair);
      i++;
      continue;
    }
    if (w === "like") {
      const prevComma = i > 0 && tok[i - 1].commaAfter;
      const doubled = next === "like";
      if (tok[i].commaAfter || tok[i].commaBefore || prevComma || doubled) add("like");
    }
  }
  return { total: Object.values(byFiller).reduce((s, n) => s + n, 0), byFiller };
}

export type DeliveryMetrics = {
  words: number;
  /** words per minute over the time the learner was speaking; null when there is no recording or it is too short to say */
  wpm: number | null;
  /** seconds, one decimal; null without a recording */
  longestPauseSec: number | null;
  fillers: number;
  fillersByWord: Record<string, number>;
  /** % of the task's speaking time used (up to the last moment speech was heard); null without a recording */
  timeUsedPct: number | null;
  /** the recording's length in seconds, capped at the task's speaking time; null without a recording */
  durationSec: number | null;
  speakSeconds: number;
  approximate: true;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const round1 = (v: number) => Math.round(v * 10) / 10;

/** the delivery metrics of one Speaking answer. `durationSec` etc. come from the browser and are clamped to the task's limits. */
export function deliveryMetrics(input: {
  transcript: string;
  speakSeconds: number;
  durationSec?: number | null;
  longestPauseSec?: number | null;
  spokeUntilSec?: number | null;
}): DeliveryMetrics {
  const words = countWords(input.transcript);
  const f = countFillers(input.transcript);
  const cap = input.speakSeconds > 0 ? input.speakSeconds : Infinity;
  const dur = num(input.durationSec);
  const duration = dur === null ? null : Math.min(dur, cap);
  const spoke = num(input.spokeUntilSec);
  // the speaking span: up to the last speech heard; the whole recording when the browser could not tell
  const span = duration === null ? null : spoke !== null && spoke > 0 ? Math.min(spoke, duration) : duration;
  const pause = num(input.longestPauseSec);
  return {
    words,
    wpm: span !== null && span >= 5 ? Math.round(words / (span / 60)) : null,
    longestPauseSec: duration === null ? null : round1(Math.min(pause ?? 0, duration)),
    fillers: f.total,
    fillersByWord: f.byFiller,
    timeUsedPct: span !== null && input.speakSeconds > 0 ? Math.min(100, Math.round((span / input.speakSeconds) * 100)) : null,
    durationSec: duration === null ? null : round1(duration),
    speakSeconds: input.speakSeconds,
    approximate: true,
  };
}

/** Loudness under this RMS (samples in -1..1) counts as quiet. */
export const SILENCE_RMS = 0.015;

/** Pure pause tracker for the browser: push one loudness reading at a time (RMS, time in ms); read the result at the end. */
export function createPauseTracker(threshold = SILENCE_RMS) {
  let t0: number | null = null;
  let speaking = false;
  let everSpoke = false;
  let quietFrom: number | null = null;
  let longest = 0;
  let lastSpeech = 0;
  return {
    push(rms: number, tMs: number) {
      if (t0 === null) t0 = tMs;
      if (rms >= threshold) {
        if (!speaking && everSpoke && quietFrom !== null) longest = Math.max(longest, tMs - quietFrom);
        speaking = true;
        everSpoke = true;
        quietFrom = null;
        lastSpeech = tMs;
      } else if (speaking) {
        speaking = false;
        quietFrom = tMs;
      }
    },
    /** longest quiet stretch between two stretches of speech, and when speech was last heard (seconds from the first reading) */
    result(): { longestPauseSec: number; spokeUntilSec: number } {
      return { longestPauseSec: round1(longest / 1000), spokeUntilSec: everSpoke && t0 !== null ? round1((lastSpeech - t0) / 1000) : 0 };
    },
  };
}

/** RMS loudness of one buffer of time-domain samples (-1..1) */
export function rmsOf(samples: ArrayLike<number>): number {
  if (!samples.length) return 0;
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return Math.sqrt(s / samples.length);
}
