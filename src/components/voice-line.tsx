"use client";

import Link from "next/link";
import {
  useEffect,
  memo,
  useEffectEvent,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { VoiceResponseSchema } from "@/app/api/voice/types";
import { Notice } from "@/components/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { REQUEST_TEAM_LABELS, type WorkRequest } from "@/lib/request-model";
import { cn } from "@/lib/utils";
import {
  initialVoice,
  next,
  type Turn,
  type Voice,
  type VoiceState,
} from "@/lib/voice-model";

export type Listener = {
  // `lost` runs once when the Listener can no longer hear, such as when
  // microphone access is revoked during the call.
  start(on: (text: string, final: boolean) => void, lost?: () => void): void;
  stop(): void;
};

export type Speaker = {
  speak(text: string): Promise<void>;
  stop(): void;
};

// A null listener means the browser can't recognize speech: the caller types.
export type Speech = {
  listener: Listener | null;
  speaker: Speaker;
  microphone(): Promise<MediaStream>;
};

export const ERROR_LINE = "Sorry, I couldn't do that. Please say it again.";
export const TOO_LONG_LINE =
  "Sorry, this call is too long to file. Please start a new one.";

// Chrome sometimes never fires an utterance's end event.
const SPEAK_GRACE_MS = 2000;
const SPEAK_MS_PER_CHARACTER = 90;

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};

type RecognitionClass = new () => Recognition;

// Errors a restart can't recover from, so recognition stays stopped.
const FATAL_ERRORS = new Set([
  "not-allowed",
  "service-not-allowed",
  "audio-capture",
  "language-not-supported",
]);

function recognitionClass(): RecognitionClass | undefined {
  const scope = globalThis as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

function hasWebSpeech(): boolean {
  return Boolean(recognitionClass() && navigator.mediaDevices);
}

export function webSpeechListener(): Listener {
  let recognition: Recognition | null = null;
  return {
    start(on, lost) {
      const Recognition = recognitionClass();
      if (!Recognition) return;
      const active = new Recognition();
      recognition = active;
      active.continuous = true;
      active.interimResults = true;
      active.lang = navigator.language;
      // One event can carry several new results, such as a final and the
      // next interim.
      active.onresult = ({ resultIndex, results }) => {
        for (let index = resultIndex; index < results.length; index++) {
          on(results[index][0].transcript, results[index].isFinal);
        }
      };
      active.onerror = ({ error }) => {
        if (!FATAL_ERRORS.has(error) || recognition !== active) return;
        recognition = null;
        lost?.();
      };
      // Chrome ends a continuous recognition on its own after a while.
      active.onend = () => {
        if (recognition === active) active.start();
      };
      active.start();
    },
    stop() {
      const active = recognition;
      recognition = null;
      active?.abort();
    },
  };
}

export function webSpeechSpeaker(): Speaker {
  return {
    speak(text) {
      return new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(text);
        const timer = setTimeout(
          finish,
          SPEAK_GRACE_MS + text.length * SPEAK_MS_PER_CHARACTER,
        );
        function finish() {
          clearTimeout(timer);
          resolve();
        }
        utterance.onend = finish;
        utterance.onerror = finish;
        speechSynthesis.speak(utterance);
      });
    },
    stop() {
      speechSynthesis.cancel();
    },
  };
}

const silentSpeaker: Speaker = { speak: async () => {}, stop() {} };

function browserSpeech(): Speech {
  return {
    listener: hasWebSpeech() ? webSpeechListener() : null,
    speaker:
      "speechSynthesis" in globalThis ? webSpeechSpeaker() : silentSpeaker,
    microphone: () => navigator.mediaDevices.getUserMedia({ audio: true }),
  };
}

type Clips = { begin(): void; end(): void };

// Records each utterance and drops it: no audio leaves the browser. A hosted
// Listener would send the clip for its final transcript instead.
function utteranceRecorder(stream: MediaStream): Clips | null {
  if (typeof MediaRecorder === "undefined") return null;
  let recorder: MediaRecorder | null = null;
  return {
    begin() {
      if (recorder) return;
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = () => {};
      recorder.start();
    },
    end() {
      if (recorder?.state === "recording") recorder.stop();
      recorder = null;
    },
  };
}

type Answer = { say: string; request?: WorkRequest; ends: boolean };

async function askWorkBot(
  turns: readonly Turn[],
  signal: AbortSignal,
): Promise<Answer> {
  try {
    const response = await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ turns }),
      signal,
    });
    if (response.status === 422) return { say: TOO_LONG_LINE, ends: true };
    if (!response.ok) return { say: ERROR_LINE, ends: false };
    const reply = VoiceResponseSchema.parse(await response.json());
    if (!reply.done) return { say: reply.say, ends: false };
    return { say: reply.say, request: reply.request, ends: true };
  } catch {
    return { say: ERROR_LINE, ends: false };
  }
}

const STATUS_LABELS = {
  idle: "Idle",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
} as const satisfies Record<VoiceState, string>;

function StatusPill({ state }: { state: VoiceState }) {
  return (
    <Badge
      variant={state === "idle" ? "outline" : "default"}
      aria-live="polite"
    >
      {STATUS_LABELS[state]}
    </Badge>
  );
}

function Waveform({ stream }: { stream: MediaStream | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!stream || typeof AudioContext === "undefined") return;
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 256;
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const bars = 48;
    const color = getComputedStyle(element).color;
    let frame = 0;

    function draw() {
      if (!element || !context) return;
      analyser.getByteTimeDomainData(samples);
      const { width, height } = element;
      const barWidth = width / bars;
      context.clearRect(0, 0, width, height);
      context.fillStyle = color;
      for (let bar = 0; bar < bars; bar++) {
        const sample = samples[Math.floor((bar * samples.length) / bars)];
        const level = Math.abs(sample - 128) / 128;
        const barHeight = Math.max(2, level * height * 2);
        context.fillRect(
          bar * barWidth + 1,
          (height - barHeight) / 2,
          barWidth - 2,
          barHeight,
        );
      }
      frame = requestAnimationFrame(draw);
    }

    draw();
    return () => {
      cancelAnimationFrame(frame);
      void audio.close();
    };
  }, [stream]);

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      width={480}
      height={64}
      className="h-16 w-full text-primary"
    />
  );
}

// Interim words change several times a second; the turns only on a new turn.
const Turns = memo(function Turns({ turns }: { turns: readonly Turn[] }) {
  return turns.map((turn, index) => (
    <li
      key={index}
      className={cn(
        "max-w-[85%] rounded-2xl px-4 py-2 wrap-anywhere",
        turn.speaker === "caller" ? "self-end bg-muted" : "self-start border",
      )}
    >
      <span className="sr-only">
        {turn.speaker === "caller" ? "You: " : "WorkBot: "}
      </span>
      {turn.text}
    </li>
  ));
});

function Transcript({ voice }: { voice: Voice }) {
  if (voice.turns.length === 0 && !voice.interim) {
    return (
      <p className="text-sm text-muted-foreground">
        Hi, this is WorkBot. Start a call and tell me what&apos;s going on.
        I&apos;ll ask anything I need and file the request for you.
      </p>
    );
  }
  return (
    <ol aria-label="Transcript" className="flex flex-col gap-3">
      <Turns turns={voice.turns} />
      {voice.interim && (
        <li className="max-w-[85%] self-end rounded-2xl bg-muted/60 px-4 py-2 italic wrap-anywhere">
          <span className="sr-only">You, still speaking: </span>
          {voice.interim}
        </li>
      )}
    </ol>
  );
}

function FiledRequest({ request }: { request: WorkRequest }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link
            href={`/requests/${request.id}`}
            className="underline-offset-4 hover:underline"
          >
            {request.title}
          </Link>
        </CardTitle>
        <CardDescription>
          Filed with the {REQUEST_TEAM_LABELS[request.team]} team
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function TextField({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend(text: string): void;
}) {
  const [text, setText] = useState("");

  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        onSend(text);
        setText("");
      }}
    >
      <Input
        aria-label="Message to WorkBot"
        placeholder="Type what you would say"
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" disabled={disabled}>
        Send
      </Button>
    </form>
  );
}

const subscribeNothing = () => () => {};

export function VoiceLine({ speech: injected }: { speech?: Speech }) {
  const [voice, dispatch] = useReducer(next, initialVoice);
  const [request, setRequest] = useState<WorkRequest | null>(null);
  const [denied, setDenied] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  const speech = useRef<Speech | null>(null);
  const clips = useRef<Clips | null>(null);
  const ending = useRef(false);
  const state = useRef<VoiceState>("idle");
  const canListen = useSyncExternalStore(
    subscribeNothing,
    () => (injected ? Boolean(injected.listener) : hasWebSpeech()),
    () => true,
  );
  const typing = denied || !canListen;

  function services(): Speech {
    speech.current ??= injected ?? browserSpeech();
    return speech.current;
  }

  // Words heard while thinking are ignored, so they get no clip. One event
  // can carry a final and the next words, so the state moves on here too,
  // before the next render.
  function heard(text: string, final: boolean) {
    const event = { type: "heard", text, final } as const;
    if (state.current === "listening" || state.current === "speaking") {
      clips.current?.begin();
    }
    if (final) clips.current?.end();
    state.current = next(
      { ...initialVoice, state: state.current },
      event,
    ).state;
    dispatch(event);
  }

  function lost() {
    endCall();
    setDenied(true);
  }

  function release() {
    speech.current?.listener?.stop();
    speech.current?.speaker.stop();
    clips.current?.end();
    clips.current = null;
    microphone.current?.getTracks().forEach((track) => track.stop());
    microphone.current = null;
    setStream(null);
  }

  function endCall() {
    release();
    dispatch({ type: "stop" });
  }

  async function startCall() {
    const { listener, microphone: open } = services();
    ending.current = false;
    setRequest(null);
    dispatch({ type: "start" });
    if (!listener || typing) return;
    const opened = await open().catch(() => null);
    if (!opened) {
      setDenied(true);
      return;
    }
    microphone.current = opened;
    setStream(opened);
    clips.current = utteranceRecorder(opened);
    listener.start(heard, lost);
  }

  const answered = useEffectEvent((answer: Answer) => {
    // The call can't take more words, so it can't file a second request.
    if (answer.ends) {
      ending.current = true;
      speech.current?.listener?.stop();
    }
    if (answer.request) setRequest(answer.request);
    dispatch({ type: "reply", text: answer.say });
  });

  const spoken = useEffectEvent(() => {
    if (ending.current) {
      endCall();
      return;
    }
    dispatch({ type: "spoken" });
  });

  const stopAll = useEffectEvent(release);

  useEffect(() => {
    state.current = voice.state;
  }, [voice.state]);

  useEffect(() => {
    if (voice.state !== "thinking") return;
    const controller = new AbortController();
    void askWorkBot(voice.turns, controller.signal).then((answer) => {
      if (!controller.signal.aborted) answered(answer);
    });
    return () => controller.abort();
  }, [voice.state, voice.turns]);

  // Leaving speaking early, as when the caller cuts in, cancels the speech.
  // The cancelled line still resolves, and `current` keeps it from moving
  // the call on.
  useEffect(() => {
    if (voice.state !== "speaking") return;
    const speaker = speech.current?.speaker ?? silentSpeaker;
    let current = true;
    void speaker.speak(voice.turns.at(-1)?.text ?? "").then(() => {
      if (current) spoken();
    });
    return () => {
      current = false;
      speaker.stop();
    };
  }, [voice.state, voice.turns]);

  useEffect(() => () => stopAll(), []);

  const active = voice.state !== "idle";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <StatusPill state={voice.state} />
        {active ? (
          <Button variant="outline" onClick={endCall}>
            End call
          </Button>
        ) : (
          <Button onClick={() => void startCall()}>Start call</Button>
        )}
      </div>
      {denied && (
        <Notice title="Microphone blocked">
          WorkBot can&apos;t hear you, so type what you would say instead.
        </Notice>
      )}
      {!canListen && (
        <Notice title="No speech in this browser">
          This browser can&apos;t recognize speech, so type what you would say
          instead.
        </Notice>
      )}
      {!typing && <Waveform stream={stream} />}
      <Transcript voice={voice} />
      {request && <FiledRequest request={request} />}
      {typing && (
        <TextField
          disabled={voice.state !== "listening"}
          onSend={(text) => dispatch({ type: "heard", text, final: true })}
        />
      )}
    </div>
  );
}
