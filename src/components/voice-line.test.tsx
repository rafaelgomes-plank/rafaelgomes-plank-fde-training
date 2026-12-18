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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ERROR_LINE,
  type Listener,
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
  say(text: string, final?: boolean): void;
  lose(): void;
  stop: ReturnType<typeof vi.fn>;
};

function fakeListener(): FakeListener {
  let on: ((text: string, final: boolean) => void) | null = null;
  let lost: (() => void) | undefined;
  return {
    start: (callback, onLost) => {
      on = callback;
      lost = onLost;
    },
    lose: () => act(() => lost?.()),
    stop: vi.fn(() => {
      on = null;
    }),
    say: (text, final = true) => act(() => on?.(text, final)),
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
    listener.say(report);
    await screen.findByText(question, { exact: false });
    expect(lines).toEqual([question]);
    await finishLine();
    expect(status().textContent).toBe("Listening");

    listener.say(answer);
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
    listener.say(report);
    await screen.findByText(question, { exact: false });
    expect(status().textContent).toBe("Speaking");

    listener.say("Wait, it's", false);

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
      listener.say(report);
      await screen.findByText(ERROR_LINE, { exact: false });
      expect(lines).toEqual([ERROR_LINE]);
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
    listener.say(report);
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
    listener.lose();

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
