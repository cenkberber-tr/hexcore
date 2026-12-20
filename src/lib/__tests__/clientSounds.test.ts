// The plugin's audio part (pengu/hexcore-bridge), against a stand-in for the client's audio.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const URL_A = "/fe/lol-static-assets/sounds/a.ogg";

function setUp() {
  const started: string[] = [];
  const loads: string[] = [];
  class Sound {
    hexcore?: boolean;
    buffer: unknown = null;
    constructor(private url: string) {}
    get(key: string) {
      return key === "url" ? this.url : undefined;
    }
    _loadAudioFile(url: string) {
      loads.push(url);
      return Promise.resolve({ duration: 1 });
    }
    async ready() {
      this.buffer ??= await this._loadAudioFile(this.url);
      return this;
    }
    async play() {
      await this.ready();
      started.push(`${this.hexcore ? "hexcore" : "client"}:${this.url}`);
      return this;
    }
    async stop() {
      started.push(`stopped:${this.url}`);
      return this;
    }
    dispose() {}
  }
  const made: Sound[] = [];
  const channel = {
    playingSounds: [] as Sound[],
    createSound: (url: string) => {
      const sound = new Sound(url);
      made.push(sound);
      return sound;
    },
  };
  const ui = {};
  const listeners: ((e: unknown) => void)[] = [];
  const onMessage = (e: unknown) => listeners.forEach((f) => f(e));
  const win: Record<string, unknown> = { addEventListener: (type: string, f: (e: unknown) => void) => type === "message" && listeners.push(f) };
  win.top = win;
  vi.stubGlobal("window", win);
  const frame = { contentWindow: ui, dataset: { url: "http://127.0.0.1:47311/" } };
  const element = () => ({ classList: { add: () => undefined, contains: () => true }, append: () => undefined, remove: () => undefined });
  vi.stubGlobal("document", {
    querySelector: (what: string) => (what === ".hexcore-frame" ? frame : null),
    createElement: element,
    documentElement: { appendChild: () => undefined },
    addEventListener: () => undefined,
  });
  vi.stubGlobal("WebSocket", class {});
  return {
    started,
    loads,
    channel,
    made,
    context: { socket: { observe: () => undefined }, rcp: { postInit: (_: string, f: (api: unknown) => void) => f({ getChannel: () => channel }) } },
    fromUi: (data: object, source: unknown = ui) => onMessage({ data: { type: "hexcore-sound", at: 0, ...data }, source }),
  };
}
const settle = () => vi.advanceTimersByTimeAsync(1);

describe("client sounds in the plugin", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  async function start() {
    const s = setUp();
    // @ts-expect-error: the plugin is plain JavaScript
    (await import("../../../pengu/hexcore-bridge/index.js")).init(s.context);
    return s;
  }

  it("loads a sound once", async () => {
    const s = await start();
    s.fromUi({ load: [URL_A] });
    await settle();
    s.fromUi({ play: ["sfx-ui", URL_A] });
    await settle();
    expect(s.loads).toEqual([URL_A]);
    expect(s.started).toEqual([`hexcore:${URL_A}`]);
  });

  it("plays one event once, whoever is first, and the next event again", async () => {
    const s = await start();
    s.fromUi({ play: ["sfx-ui", URL_A] });
    await settle();
    await s.channel.createSound(URL_A).play();
    expect(s.started).toEqual([`hexcore:${URL_A}`]);
    vi.advanceTimersByTime(10_000);
    await s.channel.createSound(URL_A).play();
    s.fromUi({ play: ["sfx-ui", URL_A] });
    await settle();
    expect(s.started).toEqual([`hexcore:${URL_A}`, `client:${URL_A}`]);
  });

  it("starts over when it is asked for again while it plays", async () => {
    const s = await start();
    s.fromUi({ play: ["sfx-ui", URL_A] });
    await settle();
    s.channel.playingSounds = s.made.filter((x) => x.hexcore);
    s.fromUi({ play: ["sfx-ui", URL_A] });
    await settle();
    expect(s.started).toEqual([`hexcore:${URL_A}`, `stopped:${URL_A}`, `hexcore:${URL_A}`]);
  });

  it("plays on when the client stops the channel only for its own copy, and stops otherwise", async () => {
    const s = await start();
    s.fromUi({ play: ["vo-pick-champion", URL_A] });
    await settle();
    const ours = s.made.find((x) => x.hexcore)!;
    vi.advanceTimersByTime(900);
    void ours.stop();
    void s.channel.createSound(URL_A).play();
    await settle();
    expect(s.started).toEqual([`hexcore:${URL_A}`]);
    vi.advanceTimersByTime(100);
    void ours.stop();
    await settle();
    expect(s.started).toEqual([`hexcore:${URL_A}`, `stopped:${URL_A}`]);
  });

  it("takes sounds only from Hexcore's frame and only the client's sound files", async () => {
    const s = await start();
    s.fromUi({ play: ["sfx-ui", URL_A] }, {});
    s.fromUi({ play: ["sfx-ui", "https://example.com/a.ogg"] });
    await settle();
    expect(s.started).toEqual([]);
  });
});
