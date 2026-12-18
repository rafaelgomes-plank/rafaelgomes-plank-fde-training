import { describe, expect, it } from "vitest";

import {
  initialVoice,
  next,
  type Voice,
  type VoiceEvent,
  type VoiceState,
} from "@/lib/voice-model";

const turns = [
  { speaker: "caller", text: "My laptop won't start." },
  { speaker: "workbot", text: "Which model is it?" },
] as const;

function voiceIn(state: VoiceState): Voice {
  return { state, turns: [...turns], interim: "" };
}

function run(voice: Voice, events: VoiceEvent[]): Voice {
  return events.reduce(next, voice);
}

describe("next", () => {
  it("runs a full turn back to listening", () => {
    const voice = run(next(initialVoice, { type: "start" }), [
      { type: "heard", text: "My laptop", final: false },
      { type: "heard", text: " My laptop won't start. ", final: true },
      { type: "reply", text: "Which model is it?" },
      { type: "spoken" },
    ]);

    expect(voice).toEqual({ state: "listening", turns, interim: "" });
  });

  it("shows the caller's words so far as interim text", () => {
    const voice = next(voiceIn("listening"), {
      type: "heard",
      text: "It's a",
      final: false,
    });

    expect(voice).toEqual({ ...voiceIn("listening"), interim: "It's a" });
  });

  it.each([true, false])(
    "lets the caller cut in while speaking (final: %s)",
    (final) => {
      const voice = next(voiceIn("speaking"), {
        type: "heard",
        text: "Wait, it's",
        final,
      });

      expect(voice).toEqual({
        state: "listening",
        turns,
        interim: "Wait, it's",
      });
    },
  );

  it("keeps the same call when the interim text repeats", () => {
    const voice = { ...voiceIn("listening"), interim: "It's a" };

    expect(next(voice, { type: "heard", text: "It's a", final: false })).toBe(
      voice,
    );
  });

  it("leaves no interim text when the caller cuts in with blank words", () => {
    const voice = next(voiceIn("speaking"), {
      type: "heard",
      text: "  ",
      final: true,
    });

    expect(voice).toEqual(voiceIn("listening"));
  });

  it("clears the interim text and keeps listening on a blank final transcript", () => {
    const listening = { ...voiceIn("listening"), interim: "um" };

    const voice = next(listening, { type: "heard", text: "  ", final: true });

    expect(voice).toEqual(voiceIn("listening"));
  });

  const heard: VoiceEvent = { type: "heard", text: "Hello", final: true };

  it.each<[VoiceState, VoiceEvent]>([
    ["idle", heard],
    ["thinking", heard],
    ["thinking", { type: "heard", text: "Hello", final: false }],
    ["idle", { type: "stop" }],
    ["idle", { type: "reply", text: "Hi" }],
    ["idle", { type: "spoken" }],
    ["listening", { type: "start" }],
    ["listening", { type: "reply", text: "Hi" }],
    ["listening", { type: "spoken" }],
    ["thinking", { type: "start" }],
    ["thinking", { type: "spoken" }],
    ["speaking", { type: "start" }],
    ["speaking", { type: "reply", text: "Hi" }],
  ])("ignores, in %s, the event %o", (state, event) => {
    const voice = voiceIn(state);

    expect(next(voice, event)).toBe(voice);
  });

  it.each<VoiceState>(["listening", "thinking", "speaking"])(
    "stops from %s, keeping the turns and clearing the interim text",
    (state) => {
      const voice = next(
        { ...voiceIn(state), interim: "and" },
        { type: "stop" },
      );

      expect(voice).toEqual(voiceIn("idle"));
    },
  );

  it("starts a new call with no turns after a stop", () => {
    const voice = run(voiceIn("speaking"), [
      { type: "stop" },
      { type: "start" },
    ]);

    expect(voice).toEqual({ state: "listening", turns: [], interim: "" });
  });
});
