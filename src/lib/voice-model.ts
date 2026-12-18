export type VoiceState = "idle" | "listening" | "thinking" | "speaking";

export type Turn = { speaker: "caller" | "workbot"; text: string };

export type Voice = {
  state: VoiceState;
  turns: readonly Turn[];
  interim: string;
};

export type VoiceEvent =
  | { type: "start" }
  | { type: "stop" }
  | { type: "heard"; text: string; final: boolean }
  | { type: "reply"; text: string }
  | { type: "spoken" };

export const initialVoice: Voice = { state: "idle", turns: [], interim: "" };

// An event outside its states returns the same object, so React skips the render.
export function next(voice: Voice, event: VoiceEvent): Voice {
  switch (event.type) {
    case "start":
      return start(voice);
    case "stop":
      return stop(voice);
    case "heard":
      return heard(voice, event.text, event.final);
    case "reply":
      return reply(voice, event.text);
    case "spoken":
      return spoken(voice);
  }
}

function start(voice: Voice): Voice {
  if (voice.state !== "idle") return voice;
  return { state: "listening", turns: [], interim: "" };
}

function stop(voice: Voice): Voice {
  if (voice.state === "idle") return voice;
  return { ...voice, state: "idle", interim: "" };
}

function heard(voice: Voice, text: string, final: boolean): Voice {
  if (voice.state === "speaking") {
    return { ...voice, state: "listening", interim: text.trim() };
  }
  if (voice.state !== "listening") return voice;
  if (!final) return interim(voice, text);
  return finish(voice, text.trim());
}

function interim(voice: Voice, text: string): Voice {
  if (text === voice.interim) return voice;
  return { ...voice, interim: text };
}

function finish(voice: Voice, text: string): Voice {
  if (!text) return { ...voice, interim: "" };
  return {
    state: "thinking",
    turns: [...voice.turns, { speaker: "caller", text }],
    interim: "",
  };
}

function reply(voice: Voice, text: string): Voice {
  if (voice.state !== "thinking") return voice;
  return {
    ...voice,
    state: "speaking",
    turns: [...voice.turns, { speaker: "workbot", text }],
  };
}

function spoken(voice: Voice): Voice {
  if (voice.state !== "speaking") return voice;
  return { ...voice, state: "listening" };
}
