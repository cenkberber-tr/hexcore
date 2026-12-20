import { describe, expect, it } from "vitest";
import { closingText, serviceIncidents, statusColor, statusPage } from "@/lib/serviceStatus";

const m = (severity: string, heading = severity, message = "text") => ({ severity, heading, message });

describe("service status", () => {
  it("lists the worst message first and takes its colour", () => {
    const list = serviceIncidents([m("info"), m("error"), m("warn")], null);
    expect(list.map((x) => x.severity)).toEqual(["error", "warn", "info"]);
    expect(statusColor(list)).toBe("red");
    expect(statusColor(serviceIncidents([m("info"), m("warn")], null))).toBe("yellow");
    expect(statusColor(serviceIncidents([m("info"), m("something new")], null))).toBe("blue");
  });

  it("puts the client closing above everything", () => {
    const list = serviceIncidents([m("error")], 130);
    expect(list.map((x) => x.severity)).toEqual(["shutdown", "error"]);
    expect(list[0]!.heading).toBe(closingText(130));
    expect(serviceIncidents(undefined, 5)).toHaveLength(1);
  });

  it("counts minutes, then seconds", () => {
    expect(new Set([closingText(130), closingText(125)]).size).toBe(1);
    expect(new Set([closingText(60), closingText(59), closingText(0.4)]).size).toBe(3);
    expect(closingText(-3)).toBe(closingText(0));
  });

  it("has nothing to show without messages, or for empty ones", () => {
    expect(serviceIncidents(undefined, null)).toEqual([]);
    expect(serviceIncidents([m("warn", " ", "")], null)).toEqual([]);
  });

  it("opens only a secure address", () => {
    expect(statusPage("https://status.riotgames.com")).toBe("https://status.riotgames.com");
    expect([statusPage(""), statusPage(undefined), statusPage("file:///c:/x"), statusPage("http://x.y")]).toEqual([null, null, null, null]);
  });
});
