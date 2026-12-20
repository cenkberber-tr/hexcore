import { describe, expect, it } from "vitest";
import { haloBlur, pttKeyName, voiceMessage, voiceState, type VoiceParticipant } from "@/lib/voice";

const p = (puuid: string): VoiceParticipant => ({ puuid, volume: 50, energy: 0, isMuted: false, isSpeaking: false });
const base = { availability: { voiceChannelAvailable: true }, participants: [] as VoiceParticipant[], restricted: false, custom: false };

describe("party voice", () => {
  it("is connected once the client lists anybody, also while joining", () => {
    expect(voiceState([], false)).toBe("disconnected");
    expect(voiceState([], true)).toBe("connecting");
    expect(voiceState([p("me")], true)).toBe("connected");
  });

  it("says what stands in the way", () => {
    expect(voiceMessage(base)).toBe("connect");
    expect(voiceMessage({ ...base, availability: undefined })).toBe("noParty");
    expect(voiceMessage({ ...base, availability: { voiceChannelAvailable: false }, custom: true })).toBe("custom");
    // A custom game that has a channel is like any party.
    expect(voiceMessage({ ...base, custom: true })).toBe("connect");
    expect(voiceMessage({ ...base, participants: [p("me")] })).toBe("alone");
    expect(voiceMessage({ ...base, participants: [p("me"), p("b")] })).toBeNull();
  });

  it("puts a lost server and a parent's lock first", () => {
    const people = [p("me"), p("b")];
    const lost = { showDisconnectedState: true };
    expect(voiceMessage({ ...base, participants: people, availability: lost })).toBe("error");
    expect(voiceMessage({ ...base, participants: people, availability: lost, restricted: true })).toBe("restricted");
  });

  it("reads the push to talk key", () => {
    expect(pttKeyName("[`]")).toBe("`");
    expect(pttKeyName("[a],[b]")).toBe("a");
    expect(pttKeyName("[<Unbound>]")).toBeNull();
    expect(pttKeyName("")).toBeNull();
    expect(pttKeyName(undefined)).toBeNull();
  });

  it("glows wider the louder a player is", () => {
    expect(haloBlur(0)).toBe(0);
    expect(haloBlur(100)).toBeCloseTo(10.6);
    expect(haloBlur(40)).toBeLessThan(haloBlur(80));
  });
});
