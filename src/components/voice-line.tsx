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

import { TranscribeResponseSchema } from "@/app/api/transcribe/types";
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
import { speakLanguage, transcribeLanguage } from "@/lib/speech-languages";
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
  // `microphone` is the call's own stream, for a Listener that records it.
  start(
    on: (text: string, final: boolean) => void,
    lost?: () => void,
    microphone?: MediaStream,
  ): void;
  stop(): void;
};

export type Speaker = {
  speak(text: string): Promise<void>;
  stop(): void;
  // Runs inside the click that starts the call, so Safari lets lines play
  // later, after their audio has been fetched.
  prepare?(): void;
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

// What silero-vad needs from a voice activity detector, so tests can fake it.
export type ActivityHandlers = {
  onSpeechStart(): void;
  onSpeechEnd(audio: Float32Array): void;
  onVADMisfire(): void;
};
export type VoiceActivity = { destroy(): Promise<void> | void };
export type Detector = (
  handlers: ActivityHandlers,
  microphone?: MediaStream,
) => Promise<VoiceActivity>;

function joinWords(...parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

// The browser's words for one utterance: the finished ones and the rest.
type Words = { said: string; saying: string };

const wordsSoFar = ({ said, saying }: Words) => joinWords(said, saying);

// Voice activity marks each utterance, whose audio becomes the caller's turn.
// `words` only shows what the caller is saying and covers a failed
// transcription. Until the detector loads, or if it can't, `words` alone hears
// the caller. Utterances that end while one is still being transcribed join
// the same turn, since the first turn would move the call on without them.
export function hostedListener({
  words,
  detect,
  transcribe,
}: {
  words: Listener;
  detect: Detector;
  transcribe(audio: Float32Array): Promise<string>;
}): Listener {
  let call = 0;
  let activity: VoiceActivity | null = null;
  return {
    start(on, lost, microphone) {
      const id = ++call;
      const live = () => call === id;
      let detecting = false;
      let uttering = false;
      // The latest utterance, which keeps taking the browser's late words
      // until its turn is sent.
      let latest: Words | null = null;
      let batch: Promise<string>[] = [];
      let wake = () => {};

      async function deliver() {
        for (;;) {
          const size = batch.length;
          await Promise.all(batch);
          if (uttering) {
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
          if (batch.length === size && !uttering) break;
        }
        const texts = await Promise.all(batch);
        batch = [];
        latest = null;
        if (live()) on(joinWords(...texts), true);
      }

      words.start(
        (text, final) => {
          if (!detecting) {
            on(text, final);
            return;
          }
          // Outside an utterance, such as WorkBot's own voice, words never cut in.
          if (!latest) return;
          if (final) latest.said = joinWords(latest.said, text);
          latest.saying = final ? "" : text;
          on(wordsSoFar(latest), false);
        },
        // Once voice activity hears the caller, losing the browser's words
        // only loses the italic preview.
        () => {
          if (!detecting) lost?.();
        },
      );

      void detect(
        {
          onSpeechStart() {
            if (!live()) return;
            uttering = true;
            latest = { said: "", saying: "" };
            on("", false);
          },
          onVADMisfire() {
            if (!live()) return;
            uttering = false;
            wake();
            if (batch.length > 0) return;
            latest = null;
            on("", false);
          },
          onSpeechEnd(audio) {
            if (!live() || !latest) return;
            uttering = false;
            const heard = latest;
            batch.push(transcribe(audio).catch(() => wordsSoFar(heard)));
            wake();
            if (batch.length === 1) void deliver();
          },
        },
        microphone,
      ).then(
        (detector) => {
          if (!live()) {
            void detector.destroy();
            return;
          }
          activity = detector;
          detecting = true;
        },
        () => {},
      );
    },
    stop() {
      call++;
      words.stop();
      const detector = activity;
      activity = null;
      void detector?.destroy();
    },
  };
}

const VAD_ASSETS = "/vad/";

async function sileroDetector(
  handlers: ActivityHandlers,
  microphone?: MediaStream,
): Promise<VoiceActivity> {
  const { MicVAD } = await import("@ricky0123/vad-web");
  // The call owns its microphone and stops it when the call ends.
  const shared = microphone && {
    getStream: async () => microphone,
    pauseStream: async () => {},
    resumeStream: async () => microphone,
  };
  return MicVAD.new({
    ...handlers,
    ...shared,
    model: "v5",
    baseAssetPath: VAD_ASSETS,
    onnxWASMBasePath: VAD_ASSETS,
  });
}

const PROVIDER_TIMEOUT_MS = 10_000;
const SAMPLE_RATE = 16_000;

async function transcribeOnServer(audio: Float32Array): Promise<string> {
  const form = new FormData();
  form.set("audio", wav(audio, SAMPLE_RATE), "utterance.wav");
  form.set("language", transcribeLanguage(navigator.language));
  const response = await fetch("/api/transcribe", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Transcription failed: ${response.status}`);
  return TranscribeResponseSchema.parse(await response.json()).text;
}

export type Playback = { finished: Promise<void>; stop(): void };

export type Player = { play(audio: Blob): Playback; unlock(): void };

// 16-bit mono PCM WAV.
function wav(samples: Float32Array, sampleRate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset: number, value: string) =>
    [...value].forEach((char, index) =>
      view.setUint8(offset + index, char.charCodeAt(0)),
    );
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clamped * 0x7fff, true);
  });
  return new Blob([view.buffer], { type: "audio/wav" });
}

// 0.1 s of silence: playing it in a click unlocks the element for later lines.
const silentWav = () => wav(new Float32Array(800), 8000);

// One element for the whole call, since Safari only lets an element play
// after a click has played it. `finished` rejects only when the audio can't
// start, so the line can still be spoken another way.
function audioPlayer(): Player {
  const element = new Audio();
  return {
    unlock() {
      element.src = URL.createObjectURL(silentWav());
      void element.play().catch(() => {});
    },
    play(audio) {
      const url = URL.createObjectURL(audio);
      let done = () => {};
      const ended = new Promise<void>((resolve) => {
        done = resolve;
      });
      function finish() {
        URL.revokeObjectURL(url);
        done();
      }
      element.onended = finish;
      element.onerror = finish;
      element.src = url;
      return {
        finished: element.play().then(
          () => ended,
          (error: unknown) => {
            finish();
            throw error;
          },
        ),
        stop() {
          element.pause();
          finish();
        },
      };
    },
  };
}

async function speakOnServer(text: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language: speakLanguage(navigator.language) }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`Speech failed: ${response.status}`);
  return response.blob();
}

// Plays each line in the hosted voice, and in `fallback` when that fails.
export function hostedSpeaker({
  synthesize,
  play,
  unlock,
  fallback,
}: {
  synthesize(text: string, signal: AbortSignal): Promise<Blob>;
  play(audio: Blob): Playback;
  unlock?(): void;
  fallback: Speaker;
}): Speaker {
  let cancel: (() => void) | null = null;

  return {
    speak(text) {
      cancel?.();
      const controller = new AbortController();
      let playback: Playback | null = null;
      let settle = () => {};
      const stopped = new Promise<void>((resolve) => {
        settle = resolve;
      });
      cancel = () => {
        controller.abort();
        playback?.stop();
        settle();
      };

      async function run(): Promise<void> {
        let audio: Blob;
        try {
          audio = await synthesize(text, controller.signal);
        } catch {
          if (controller.signal.aborted) return;
          return fallback.speak(text);
        }
        if (controller.signal.aborted) return;
        playback = play(audio);
        return playback.finished.catch(() => {
          if (!controller.signal.aborted) return fallback.speak(text);
        });
      }

      return Promise.race([run(), stopped]);
    },
    stop() {
      cancel?.();
      cancel = null;
      fallback.stop();
    },
    prepare() {
      unlock?.();
      fallback.prepare?.();
    },
  };
}

function browserSpeech(): Speech {
  const player = audioPlayer();
  const browserVoice =
    "speechSynthesis" in globalThis ? webSpeechSpeaker() : silentSpeaker;
  return {
    listener: hasWebSpeech()
      ? hostedListener({
          words: webSpeechListener(),
          detect: sileroDetector,
          transcribe: transcribeOnServer,
        })
      : null,
    speaker: hostedSpeaker({
      synthesize: speakOnServer,
      play: player.play,
      unlock: player.unlock,
      fallback: browserVoice,
    }),
    microphone: () =>
      navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      }),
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
  const ending = useRef(false);
  // Moves on when a call is released, so a late microphone knows its call ended.
  const call = useRef(0);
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

  function heard(text: string, final: boolean) {
    dispatch({ type: "heard", text, final });
  }

  function lost() {
    endCall();
    setDenied(true);
  }

  function release() {
    call.current++;
    speech.current?.listener?.stop();
    speech.current?.speaker.stop();
    microphone.current?.getTracks().forEach((track) => track.stop());
    microphone.current = null;
    setStream(null);
  }

  function endCall() {
    release();
    dispatch({ type: "stop" });
  }

  async function startCall() {
    const { listener, speaker, microphone: open } = services();
    speaker.prepare?.();
    ending.current = false;
    setRequest(null);
    dispatch({ type: "start" });
    if (!listener || typing) return;
    const id = call.current;
    const opened = await open().catch(() => null);
    if (!opened) {
      setDenied(true);
      return;
    }
    if (call.current !== id) {
      opened.getTracks().forEach((track) => track.stop());
      return;
    }
    microphone.current = opened;
    setStream(opened);
    listener.start(heard, lost, opened);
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

  const stopAll = useEffectEvent(endCall);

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
      {!active && (
        <p className="text-xs text-muted-foreground">
          To transcribe what you say, your voice is sent to Cohere and to your
          browser&apos;s speech recognizer. Cartesia voices WorkBot&apos;s
          replies. WorkBot stores no audio.
        </p>
      )}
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
