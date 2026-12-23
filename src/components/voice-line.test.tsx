// @vitest-environment jsdom
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ActivityHandlers,
  type Detector,
  ERROR_LINE,
  hostedListener,
  hostedSpeaker,
  type Listener,
  type Playback,
  type Speaker,
  type Speech,
  TOO_LONG_LINE,
  VoiceLine,
  webSpeechListener,
} from "@/components/voice-line";
import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
  type WorkRequest,
} from "@/lib/request-model";

// jsdom can't follow links.
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

const question = "Which floor is the printer on?";
const report = "The label printer prints blank labels.";
const answer = "Floor 2, since this morning.";
const request: WorkRequest = {
  id: "7f1c2a4e-1b9d-4e3a-9c55-0d2f6b8a9e10",
  title: "Label printer on floor 2 prints blank labels",
  details: `${report}\n\n${answer}`,
  team: RequestTeam.Operations,
  priority: RequestPriority.High,
  status: RequestStatus.Open,
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
};
const filingLine = `I've filed "${request.title}" with the Operations team. Goodbye.`;

type FakeListener = Listener & {
  say(text: string, final?: boolean): Promise<void>;
  lose(): Promise<void>;
  stop: ReturnType<typeof vi.fn>;
};

function fakeListener(): FakeListener {
  let on: ((text: string, final: boolean) => void) | null = null;
  let lost: (() => void) | undefined;
  let started = false;
  // The call starts listening only once the microphone opens, after the click.
  const listening = () => waitFor(() => expect(started).toBe(true));
  return {
    start: (callback, onLost) => {
      on = callback;
      lost = onLost;
      started = true;
    },
    lose: async () => {
      await listening();
      act(() => lost?.());
    },
    stop: vi.fn(() => {
      on = null;
    }),
    say: async (text, final = true) => {
      await listening();
      act(() => on?.(text, final));
    },
  };
}

// Each line waits until it is finished or stopped, as a real cancel resolves it.
function fakeSpeaker() {
  const lines: string[] = [];
  let finish: (() => void) | null = null;
  const speaker: Speaker & { stop: ReturnType<typeof vi.fn> } = {
    speak: (text) =>
      new Promise<void>((resolve) => {
        lines.push(text);
        finish = resolve;
      }),
    stop: vi.fn(() => {
      finish?.();
      finish = null;
    }),
  };
  // Waits for the line to start, since the speaking effect runs after render.
  const finishLine = async () => {
    await waitFor(() => expect(finish).not.toBeNull());
    await act(async () => {
      finish?.();
      finish = null;
    });
  };
  return { speaker, lines, finishLine };
}

const stream = { getTracks: () => [] } as unknown as MediaStream;

function speech(listener: Listener | null, speaker: Speaker): Speech {
  return { listener, speaker, microphone: async () => stream };
}

function reply(body: unknown, status = 200) {
  return Response.json(body, { status });
}

const fetchMock = vi.fn<typeof fetch>();

async function startCall() {
  await userEvent.click(screen.getByRole("button", { name: "Start call" }));
}

const status = () => screen.getByText(/^(Idle|Listening|Thinking|Speaking)$/);

const transcript = () =>
  within(screen.getByRole("list", { name: "Transcript" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("VoiceLine", () => {
  it("tells the caller where their audio goes before the call starts", async () => {
    const { speaker } = fakeSpeaker();
    render(<VoiceLine speech={speech(fakeListener(), speaker)} />);
    const notice =
      /your voice is sent to Cohere and to your browser's speech recognizer.*Cartesia voices WorkBot's replies.*stores no audio/;

    expect(screen.getByText(notice)).toBeTruthy();
    await startCall();
    expect(screen.queryByText(notice)).toBeNull();
  });

  it("renders an idle call with a start button", () => {
    const { speaker } = fakeSpeaker();
    render(<VoiceLine speech={speech(fakeListener(), speaker)} />);

    expect(status().textContent).toBe("Idle");
    expect(screen.getByRole("button", { name: "Start call" })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("asks a question, files the request, names it and ends the call with a link", async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ say: question, done: false }))
      .mockResolvedValueOnce(
        reply({ say: filingLine, done: true, request }, 201),
      );
    const listener = fakeListener();
    const { speaker, lines, finishLine } = fakeSpeaker();
    render(<VoiceLine speech={speech(listener, speaker)} />);

    await startCall();
    await listener.say(report);
    await waitFor(() => expect(lines).toEqual([question]));
    await finishLine();
    expect(status().textContent).toBe("Listening");

    await listener.say(answer);
    await screen.findByText(filingLine, { exact: false });
    expect(listener.stop).toHaveBeenCalled();
    await finishLine();

    expect(status().textContent).toBe("Idle");
    expect(lines).toEqual([question, filingLine]);
    expect(
      screen.getByRole("link", { name: request.title }).getAttribute("href"),
    ).toBe(`/requests/${request.id}`);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      turns: [
        { speaker: "caller", text: report },
        { speaker: "workbot", text: question },
        { speaker: "caller", text: answer },
      ],
    });
  });

  it("stops speaking when the caller cuts in, and shows their words in italics", async () => {
    fetchMock.mockResolvedValueOnce(reply({ say: question, done: false }));
    const listener = fakeListener();
    const { speaker } = fakeSpeaker();
    render(<VoiceLine speech={speech(listener, speaker)} />);

    await startCall();
    await listener.say(report);
    await screen.findByText(question, { exact: false });
    expect(status().textContent).toBe("Speaking");

    await listener.say("Wait, it's", false);

    expect(speaker.stop).toHaveBeenCalled();
    expect(status().textContent).toBe("Listening");
    const interim = screen.getByText("Wait, it's");
    expect(interim.closest("li")?.className).toContain("italic");
  });

  it.each([
    ["the route fails", () => Promise.resolve(reply({ error: "down" }, 503))],
    ["the network fails", () => Promise.reject(new TypeError("offline"))],
  ])(
    "shows and speaks the error line and listens again when %s",
    async (_, respond) => {
      fetchMock.mockImplementationOnce(respond);
      const listener = fakeListener();
      const { speaker, lines, finishLine } = fakeSpeaker();
      render(<VoiceLine speech={speech(listener, speaker)} />);

      await startCall();
      await listener.say(report);
      await waitFor(() => expect(lines).toEqual([ERROR_LINE]));
      await finishLine();

      expect(status().textContent).toBe("Listening");
      expect(transcript()).toEqual([
        `You: ${report}`,
        `WorkBot: ${ERROR_LINE}`,
      ]);
    },
  );

  it("says the call is too long to file and ends it on a 422", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: "Invalid request" }, 422));
    const listener = fakeListener();
    const { speaker, finishLine } = fakeSpeaker();
    render(<VoiceLine speech={speech(listener, speaker)} />);

    await startCall();
    await listener.say(report);
    await screen.findByText(TOO_LONG_LINE, { exact: false });
    await finishLine();

    expect(status().textContent).toBe("Idle");
  });

  it("runs the same questions and filing from the text field without speech", async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ say: question, done: false }))
      .mockResolvedValueOnce(
        reply({ say: filingLine, done: true, request }, 201),
      );
    const { speaker, finishLine } = fakeSpeaker();
    render(<VoiceLine speech={speech(null, speaker)} />);
    expect(screen.getByText("No speech in this browser")).toBeTruthy();

    await startCall();
    const field = screen.getByRole("textbox", { name: "Message to WorkBot" });
    await userEvent.type(field, `${report}{Enter}`);
    await screen.findByText(question, { exact: false });
    await finishLine();
    await userEvent.type(field, `${answer}{Enter}`);
    await screen.findByText(filingLine, { exact: false });
    await finishLine();

    expect(status().textContent).toBe("Idle");
    expect(screen.getByRole("link", { name: request.title })).toBeTruthy();
  });

  it("ends the call and switches to the text field when the listener can no longer hear", async () => {
    const listener = fakeListener();
    const { speaker } = fakeSpeaker();
    render(<VoiceLine speech={speech(listener, speaker)} />);

    await startCall();
    await listener.lose();

    expect(status().textContent).toBe("Idle");
    expect(screen.getByText("Microphone blocked")).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Message to WorkBot" }),
    ).toBeTruthy();
  });

  it("switches to the text field when the microphone is denied", async () => {
    const listener = fakeListener();
    const { speaker } = fakeSpeaker();
    render(
      <VoiceLine
        speech={{
          listener,
          speaker,
          microphone: () =>
            Promise.reject(new DOMException("", "NotAllowedError")),
        }}
      />,
    );

    await startCall();

    expect(screen.getByText("Microphone blocked")).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Message to WorkBot" }),
    ).toBeTruthy();
    expect(status().textContent).toBe("Listening");
  });

  it("closes a microphone allowed after the call ended, and never listens", async () => {
    let allow: (opened: MediaStream) => void = () => {};
    const stop = vi.fn();
    const listener = fakeListener();
    const start = vi.spyOn(listener, "start");
    const { speaker } = fakeSpeaker();
    render(
      <VoiceLine
        speech={{
          listener,
          speaker,
          microphone: () =>
            new Promise<MediaStream>((resolve) => {
              allow = resolve;
            }),
        }}
      />,
    );

    await startCall();
    await userEvent.click(screen.getByRole("button", { name: "End call" }));
    await act(async () => {
      allow({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    });

    expect(stop).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    expect(status().textContent).toBe("Idle");
  });

  it("shows the call as idle after the page is hidden and shown again", async () => {
    const { speaker } = fakeSpeaker();
    const line = speech(fakeListener(), speaker);
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <VoiceLine speech={line} />
      </Activity>
    );
    const { rerender } = render(page("visible"));

    await startCall();
    rerender(page("hidden"));
    rerender(page("visible"));

    expect(status().textContent).toBe("Idle");
    expect(screen.getByRole("button", { name: "Start call" })).toBeTruthy();
  });
});

type Result = { 0: { transcript: string }; length: 1; isFinal: boolean };

class FakeRecognition {
  static last: FakeRecognition;
  continuous = false;
  interimResults = false;
  lang = "";
  onresult:
    ((event: { resultIndex: number; results: Result[] }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.last = this;
  }
}

const result = (transcript: string, isFinal: boolean): Result => ({
  0: { transcript },
  length: 1,
  isFinal,
});

describe("webSpeechListener", () => {
  beforeEach(() => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
  });

  it("passes on every new result in an event, from resultIndex", () => {
    const on = vi.fn();
    webSpeechListener().start(on);

    FakeRecognition.last.onresult?.({
      resultIndex: 1,
      results: [
        result("Old words.", true),
        result("My laptop is broken.", true),
        result("It won't", false),
      ],
    });

    expect(on.mock.calls).toEqual([
      ["My laptop is broken.", true],
      ["It won't", false],
    ]);
  });

  it("restarts when recognition ends on its own, until it stops", () => {
    const listener = webSpeechListener();
    listener.start(vi.fn());
    const recognition = FakeRecognition.last;

    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(2);

    listener.stop();
    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(2);
    expect(recognition.abort).toHaveBeenCalledOnce();
  });

  it("reports and doesn't restart after an error a restart can't fix", () => {
    const lost = vi.fn();
    webSpeechListener().start(vi.fn(), lost);
    const recognition = FakeRecognition.last;

    recognition.onerror?.({ error: "not-allowed" });
    recognition.onend?.();

    expect(recognition.start).toHaveBeenCalledOnce();
    expect(lost).toHaveBeenCalledOnce();
  });

  it("restarts after an error a restart can fix", () => {
    webSpeechListener().start(vi.fn());
    const recognition = FakeRecognition.last;

    recognition.onerror?.({ error: "no-speech" });
    recognition.onend?.();

    expect(recognition.start).toHaveBeenCalledTimes(2);
  });
});

const utterance = new Float32Array(1600);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeDetector(options: { fails?: boolean } = {}) {
  let handlers: ActivityHandlers | null = null;
  const destroy = vi.fn();
  const detect: Detector = async (given) => {
    if (options.fails) throw new Error("no worklet");
    handlers = given;
    return { destroy };
  };
  return {
    detect,
    destroy,
    speechStart: () => handlers?.onSpeechStart(),
    speechEnd: (audio = utterance) => handlers?.onSpeechEnd(audio),
    misfire: () => handlers?.onVADMisfire(),
  };
}

function fakeWords() {
  let on: ((text: string, final: boolean) => void) | null = null;
  const words = {
    start: (callback: (text: string, final: boolean) => void) => {
      on = callback;
    },
    stop: vi.fn(() => {}),
  } satisfies Listener;
  return { words, say: (text: string, final = false) => on?.(text, final) };
}

describe("hostedListener", () => {
  async function started(transcribe = vi.fn(async () => report)) {
    const detector = fakeDetector();
    const { words, say } = fakeWords();
    const listener = hostedListener({
      words,
      detect: detector.detect,
      transcribe,
    });
    const on = vi.fn();
    listener.start(on);
    await flush();
    return { detector, words, say, listener, on, transcribe };
  }

  it("makes the transcription of each utterance the caller's turn, with the browser's words as interim", async () => {
    const { detector, say, on, transcribe } = await started();

    detector.speechStart();
    say("The label");
    say("The label printer", true);
    say("prints");
    detector.speechEnd();
    await flush();

    expect(transcribe).toHaveBeenCalledWith(utterance);
    expect(on.mock.calls).toEqual([
      ["", false],
      ["The label", false],
      ["The label printer", false],
      ["The label printer prints", false],
      [report, true],
    ]);
  });

  it("joins utterances that end while one is still being transcribed into one turn", async () => {
    const pending: ((text: string) => void)[] = [];
    const { detector, on } = await started(
      vi.fn(
        () =>
          new Promise<string>((resolve) => {
            pending.push(resolve);
          }),
      ),
    );

    detector.speechStart();
    detector.speechEnd();
    detector.speechStart();
    pending[0]("The label printer prints blank labels.");
    await flush();
    expect(on).not.toHaveBeenCalledWith(expect.anything(), true);

    detector.speechEnd();
    pending[1]("Floor 2.");
    await flush();

    expect(on.mock.calls.filter(([, final]) => final)).toEqual([
      ["The label printer prints blank labels. Floor 2.", true],
    ]);
  });

  it("keeps the browser's late words for a failed transcription", async () => {
    let fail = () => {};
    const { detector, say, on } = await started(
      vi.fn(
        () =>
          new Promise<string>((_resolve, reject) => {
            fail = () => reject(new Error("503"));
          }),
      ),
    );

    detector.speechStart();
    say("Floor 2");
    detector.speechEnd();
    say("Floor 2 since this morning", true);
    fail();
    await flush();

    expect(on).toHaveBeenLastCalledWith("Floor 2 since this morning", true);
  });

  it("ends the call when the browser's words are lost only before voice activity loads", async () => {
    let loseWords = () => {};
    const words: Listener = {
      start: (_on, lost) => {
        loseWords = () => lost?.();
      },
      stop: () => {},
    };
    const microphone = { id: "call" } as unknown as MediaStream;
    const detect = vi.fn(fakeDetector().detect);
    const lost = vi.fn();
    hostedListener({ words, detect, transcribe: vi.fn() }).start(
      vi.fn(),
      lost,
      microphone,
    );

    expect(detect).toHaveBeenCalledWith(expect.anything(), microphone);
    loseWords();
    expect(lost).toHaveBeenCalledOnce();
    await flush();
    loseWords();
    expect(lost).toHaveBeenCalledOnce();
  });

  it("ignores the browser's words outside an utterance, so they never cut in", async () => {
    const { detector, say, on } = await started();

    say("Which floor is the printer on?", true);
    detector.speechStart();
    detector.misfire();
    say("cough");

    expect(on.mock.calls).toEqual([
      ["", false],
      ["", false],
    ]);
  });

  it("uses the browser's words when the transcription fails", async () => {
    const { detector, say, on } = await started(
      vi.fn(async () => {
        throw new Error("503");
      }),
    );

    detector.speechStart();
    say("Floor 2", true);
    say("since this morning");
    detector.speechEnd();
    await flush();

    expect(on).toHaveBeenLastCalledWith("Floor 2 since this morning", true);
  });

  it("sends a blank final when the transcription fails and the browser heard nothing", async () => {
    const { detector, on } = await started(
      vi.fn(async () => {
        throw new Error("timeout");
      }),
    );

    detector.speechStart();
    detector.speechEnd();
    await flush();

    expect(on).toHaveBeenLastCalledWith("", true);
  });

  it("hears with the browser's words alone when voice activity can't load", async () => {
    const { words, say } = fakeWords();
    const on = vi.fn();
    hostedListener({
      words,
      detect: fakeDetector({ fails: true }).detect,
      transcribe: vi.fn(),
    }).start(on);
    await flush();

    say("My laptop", false);
    say("My laptop is broken.", true);

    expect(on.mock.calls).toEqual([
      ["My laptop", false],
      ["My laptop is broken.", true],
    ]);
  });

  it("stops both and drops a transcription that ends after the call", async () => {
    let finish: (text: string) => void = () => {};
    const { detector, words, listener, on } = await started(
      vi.fn(
        () =>
          new Promise<string>((resolve) => {
            finish = resolve;
          }),
      ),
    );

    detector.speechStart();
    detector.speechEnd();
    listener.stop();
    finish(report);
    await flush();

    expect(words.stop).toHaveBeenCalled();
    expect(detector.destroy).toHaveBeenCalled();
    expect(on).not.toHaveBeenCalledWith(report, true);
  });
});

function fakePlayer(options: { fails?: boolean } = {}) {
  const played: Blob[] = [];
  let finish = () => {};
  const stop = vi.fn(() => finish());
  const play = (audio: Blob): Playback => {
    played.push(audio);
    const finished = new Promise<void>((resolve, reject) => {
      if (options.fails) reject(new Error("NotAllowedError"));
      finish = resolve;
    });
    return { finished, stop };
  };
  return { play, played, stop, end: () => finish() };
}

function fakeVoice() {
  const spoken: string[] = [];
  const voice = {
    speak: async (text: string) => {
      spoken.push(text);
    },
    stop: vi.fn(() => {}),
  } satisfies Speaker;
  return { voice, spoken };
}

describe("hostedSpeaker", () => {
  const audio = new Blob(["mp3"], { type: "audio/mpeg" });

  it("plays the hosted audio and finishes when it ends", async () => {
    const player = fakePlayer();
    const { voice, spoken } = fakeVoice();
    const synthesize = vi.fn(async () => audio);
    const speaker = hostedSpeaker({
      synthesize,
      play: player.play,
      fallback: voice,
    });

    let done = false;
    const speaking = speaker.speak(question).then(() => {
      done = true;
    });
    await flush();
    expect(synthesize).toHaveBeenCalledWith(question, expect.any(AbortSignal));
    expect(player.played).toEqual([audio]);
    expect(done).toBe(false);

    player.end();
    await speaking;
    expect(spoken).toEqual([]);
  });

  it.each([
    [
      "the hosted voice fails or times out",
      () =>
        vi.fn(async () => {
          throw new DOMException("timed out", "TimeoutError");
        }),
      {},
    ],
    ["the audio can't start", () => vi.fn(async () => audio), { fails: true }],
  ])(
    "speaks the line in the browser's voice when %s",
    async (_, synthesize, options) => {
      const { voice, spoken } = fakeVoice();
      const speaker = hostedSpeaker({
        synthesize: synthesize(),
        play: fakePlayer(options).play,
        fallback: voice,
      });

      await speaker.speak(question);

      expect(spoken).toEqual([question]);
    },
  );

  it("doesn't speak a line in the browser's voice once it was stopped while starting", async () => {
    const { voice, spoken } = fakeVoice();
    let reject: (error: Error) => void = () => {};
    const speaker = hostedSpeaker({
      synthesize: async () => audio,
      play: () => ({
        finished: new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
        stop: () => reject(new DOMException("paused", "AbortError")),
      }),
      fallback: voice,
    });

    const speaking = speaker.speak(question);
    await flush();
    speaker.stop();
    await speaking;
    await flush();

    expect(spoken).toEqual([]);
  });

  it("unlocks its audio when the call starts, inside the caller's click", async () => {
    const unlock = vi.fn();
    const { voice } = fakeVoice();
    render(
      <VoiceLine
        speech={speech(
          fakeListener(),
          hostedSpeaker({
            synthesize: async () => audio,
            play: fakePlayer().play,
            unlock,
            fallback: voice,
          }),
        )}
      />,
    );

    await startCall();

    expect(unlock).toHaveBeenCalledOnce();
  });

  it("stops at once, before or during the audio, without the fallback", async () => {
    const player = fakePlayer();
    const { voice, spoken } = fakeVoice();
    let signal: AbortSignal | undefined;
    const speaker = hostedSpeaker({
      synthesize: (...[, given]) => {
        signal = given;
        return new Promise<Blob>((_resolve, reject) => {
          given.addEventListener("abort", () => reject(given.reason));
        });
      },
      play: player.play,
      fallback: voice,
    });

    const first = speaker.speak(question);
    speaker.stop();
    await first;
    expect(signal?.aborted).toBe(true);
    expect(player.played).toEqual([]);

    const playing = hostedSpeaker({
      synthesize: async () => audio,
      play: player.play,
      fallback: voice,
    });
    const second = playing.speak(question);
    await flush();
    playing.stop();
    await second;
    expect(player.stop).toHaveBeenCalled();
    expect(spoken).toEqual([]);
  });
});

describe("VoiceLine with hosted speech", () => {
  it("files the transcription as the caller's turn, plays the reply in the hosted voice, and cuts in on speech", async () => {
    fetchMock.mockResolvedValueOnce(reply({ say: question, done: false }));
    const detector = fakeDetector();
    const { words, say } = fakeWords();
    const player = fakePlayer();
    const { voice, spoken } = fakeVoice();
    const synthesize = vi.fn(async () => new Blob(["mp3"]));
    render(
      <VoiceLine
        speech={{
          listener: hostedListener({
            words,
            detect: detector.detect,
            transcribe: async () => report,
          }),
          speaker: hostedSpeaker({
            synthesize,
            play: player.play,
            fallback: voice,
          }),
          microphone: async () => stream,
        }}
      />,
    );

    await startCall();
    await act(flush);
    act(() => {
      detector.speechStart();
      say("The label printr");
    });
    expect(screen.getByText("The label printr")).toBeTruthy();
    await act(async () => {
      detector.speechEnd();
      await flush();
    });

    await screen.findByText(question, { exact: false });
    expect(transcript()).toEqual([`You: ${report}`, `WorkBot: ${question}`]);
    await waitFor(() => expect(player.played).toHaveLength(1));
    expect(synthesize).toHaveBeenCalledWith(question, expect.any(AbortSignal));
    expect(status().textContent).toBe("Speaking");

    act(() => detector.speechStart());

    expect(status().textContent).toBe("Listening");
    expect(player.stop).toHaveBeenCalled();
    expect(spoken).toEqual([]);
  });
});
