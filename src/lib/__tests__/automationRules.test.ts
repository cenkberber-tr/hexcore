import { beforeEach, describe, expect, it } from "vitest";
import { forLane, modeKind, openAutomation, STANDARD, wantedProfile } from "@/lib/automationRules";
import { automationDefaults, useAutomation } from "@/stores/automation";
import { useAutomationProfiles } from "@/stores/automationProfiles";

const s = { ...automationDefaults, autoPick: true, autoChat: true, pickChampions: [1], banChampions: [2], laneLists: true, lanePicks: { top: [86], jungle: [] }, laneBans: { top: [122] } };

describe("automation", () => {
  it("turns off what isn't open, and keeps its choices", () => {
    const now = openAutomation(s, (id) => id !== "autoChat" && id !== "laneLists");
    expect(now).toMatchObject({ autoPick: true, autoChat: false, laneLists: false, lanePicks: s.lanePicks });
    expect(openAutomation(s, () => true)).toBe(s);
  });
  it("uses the lane's own lists, else the general ones", () => {
    expect(forLane(s, "TOP")).toMatchObject({ pickChampions: [86], banChampions: [122] });
    expect(forLane(s, "jungle")).toMatchObject({ pickChampions: [1], banChampions: [2] });
    expect(forLane(s, "").pickChampions).toEqual([1]);
    expect(forLane({ ...s, laneLists: false }, "TOP").pickChampions).toEqual([1]);
  });
  it("knows the kinds of game", () => {
    expect(modeKind({ id: 420, gameMode: "CLASSIC" })).toBe("ranked");
    expect(modeKind({ id: 440, gameMode: "CLASSIC" })).toBe("ranked");
    expect(modeKind({ id: 480, gameMode: "SWIFTPLAY" })).toBe("normal");
    expect(modeKind({ id: 400, gameMode: "CLASSIC" })).toBe("normal");
    expect(modeKind({ id: 450, gameMode: "ARAM" })).toBe("aram");
    expect(modeKind({ id: 3270, gameMode: "KIWI" })).toBe("aram");
    expect(modeKind({ id: 1700, gameMode: "CHERRY" })).toBe("arena");
    expect(modeKind({ id: -1, gameMode: "PRACTICETOOL" })).toBe("custom");
    expect(modeKind(undefined)).toBeNull();
  });
});

describe("automation profiles", () => {
  const first = useAutomationProfiles.getState();
  beforeEach(() => {
    useAutomation.setState({ ...automationDefaults });
    useAutomationProfiles.setState({ profiles: first.profiles, active: STANDARD, chosen: STANDARD });
  });
  it("puts one away and brings the other in, without touching invites", () => {
    useAutomation.getState().set({ autoAccept: true, inviteAction: "decline" });
    useAutomationProfiles.getState().add(" ARAM ");
    const aram = useAutomationProfiles.getState().active;
    useAutomation.getState().set({ autoAccept: false, autoSpells: true, inviteAction: "accept" });
    useAutomationProfiles.getState().use(STANDARD, true);
    expect(useAutomation.getState()).toMatchObject({ autoAccept: true, autoSpells: false, inviteAction: "accept" });
    useAutomationProfiles.getState().use(aram, false);
    expect(useAutomation.getState()).toMatchObject({ autoAccept: false, autoSpells: true });
    expect(useAutomationProfiles.getState()).toMatchObject({ active: aram, chosen: STANDARD });
    useAutomationProfiles.getState().remove(aram);
    expect(useAutomation.getState().autoAccept).toBe(true);
    expect(useAutomationProfiles.getState().profiles).toHaveLength(1);
  });
  it("follows the mode, then the account, then your own choice", () => {
    const store = useAutomationProfiles.getState();
    store.add("Ranked");
    const ranked = useAutomationProfiles.getState().active;
    store.add("Smurf");
    const smurf = useAutomationProfiles.getState().active;
    store.setModes(ranked, ["ranked"]);
    store.use(STANDARD, true);
    const now = () => useAutomationProfiles.getState();
    expect(wantedProfile(now(), "ranked", smurf)).toBe(ranked);
    expect(wantedProfile(now(), "aram", smurf)).toBe(smurf);
    expect(wantedProfile(now(), "aram", null)).toBeNull();
    now().use(ranked, false);
    expect(wantedProfile(now(), null, null)).toBe(STANDARD);
    expect(wantedProfile(now(), null, "gone")).toBe(STANDARD);
    now().setModes(smurf, ["ranked", "aram"]);
    expect(now().profiles.find((p) => p.id === ranked)!.modes).toEqual([]);
  });
});
