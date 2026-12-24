import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { untilAnswered } from "@/host/clientHost";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("untilAnswered", () => {
  it("asks again when a question is lost or refused, and stops at the answer", async () => {
    const ask = vi.fn<() => Promise<string>>();
    ask.mockReturnValueOnce(new Promise(() => undefined)).mockRejectedValueOnce("not reachable").mockResolvedValue("settings");
    const answer = untilAnswered(ask, 400, 8000);
    await vi.advanceTimersByTimeAsync(800);
    await expect(answer).resolves.toBe("settings");
    await vi.advanceTimersByTimeAsync(5000);
    expect(ask).toHaveBeenCalledTimes(3);
  });
  it("gives up after the limit", async () => {
    const answer = untilAnswered(() => new Promise(() => undefined), 400, 8000);
    const failed = expect(answer).rejects.toThrow("no answer");
    await vi.advanceTimersByTimeAsync(8000);
    await failed;
  });
});
