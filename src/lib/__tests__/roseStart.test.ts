import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { lcu } from "@/lib/lcu";
import { startRoseNow } from "@/lib/roseStart";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/lib/lcu", () => ({ lcu: { get: vi.fn() }, isTauri: () => false }));
vi.mock("@/stores/notifications", () => ({ notify: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

const rose = (status: object) => vi.mocked(invoke).mockImplementation(async (cmd) => (cmd === "rose_status" ? status : undefined));
const started = () => vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "rose_start");

describe("starting Rose with Hexcore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lcu.get).mockResolvedValue("None");
  });

  it("starts an installed Rose, also while the client is closed", async () => {
    rose({ path: "C:/Rose/Rose.exe", running: false });
    vi.mocked(lcu.get).mockRejectedValue(new Error("closed"));
    await startRoseNow();
    expect(started()).toBe(true);
  });

  it("leaves a running or missing Rose alone", async () => {
    rose({ path: "C:/Rose/Rose.exe", running: true });
    await startRoseNow();
    rose({ path: null, running: false });
    await startRoseNow();
    expect(started()).toBe(false);
  });

  it("never starts it during a ready check, champion select or a game", async () => {
    rose({ path: "C:/Rose/Rose.exe", running: false });
    for (const phase of ["ReadyCheck", "ChampSelect", "InProgress", "Reconnect"]) {
      vi.mocked(lcu.get).mockResolvedValue(phase);
      await startRoseNow();
    }
    expect(started()).toBe(false);
  });
});
