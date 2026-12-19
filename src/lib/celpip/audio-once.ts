// RR-475 · Listening audio plays ONCE, like the real test. Pure state machine, shared by every Listening player and proved offline.
//
//   idle ──press──▶ loading ──sound──▶ playing ──ended──▶ done
//                      │                   │
//                    error               error
//                      ▼                   ▼
//                   failed              stopped
//                 (press again:        (no replay: sound was heard)
//                  allowed)
//
// A retry is allowed ONLY when playback never started (a load error before any sound: "failed"). Once any sound has played, there is
// no replay: not after it ends ("done"), and not after an error part-way through ("stopped"). A page reload does not reset it either:
// the player stores that it started (onceStorageKey) and comes back as "done".

export type OnceState = "idle" | "loading" | "playing" | "done" | "failed" | "stopped";
export type OnceEvent = "press" | "sound" | "ended" | "error";

export function onceNext(state: OnceState, event: OnceEvent): OnceState {
  switch (state) {
    case "idle":
    case "failed":
      return event === "press" ? "loading" : state;
    case "loading":
      if (event === "sound") return "playing";
      if (event === "error") return "failed";
      if (event === "ended") return "done";
      return state;
    case "playing":
      if (event === "ended") return "done";
      if (event === "error") return "stopped";
      return state;
    default:
      return state; // done and stopped are final
  }
}

/** may the learner press Play? Only before any sound has played. */
export const canPress = (s: OnceState): boolean => s === "idle" || s === "failed";

/** has sound been heard (so the questions that follow it may show)? */
export const wasHeard = (s: OnceState): boolean => s === "playing" || s === "done" || s === "stopped";

/** the localStorage key that remembers a clip has started, so a reload cannot replay it */
export const onceStorageKey = (attemptId: string, clip: string) => `celpip:played:${attemptId}:${clip}`;
