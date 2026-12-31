// The sounds of everything pressed in Hexcore, as the client's own controls play them (its uikit and
// social scripts). One listener for the whole page reads what was pressed, so a new button has its
// sound without any code of its own.
//
// `data-sound` on an element, or on a box around several, names another sound; "none" is for parts
// that play their own (champion select, Match Found, the Play button) and silences all inside.
import { t } from "@/i18n";
import { playSound, type SoundName } from "@/lib/sounds";
import { useChat } from "@/stores/chat";
import { useObjectives } from "@/stores/objectives";

const INTERACTIVE = 'button, a[href], summary, input, [role="button"], [role="option"], [role="menuitem"], [role="tab"], [role="switch"], [role="combobox"]';
const GOLD_BUTTON = ".lol-btn, .lol-btn-play, .lol-btn-ghost, .lol-btn-danger, .home-cta";
/** What a pointer over a control with this press sound plays; the others are silent, as in the client. */
const HOVER: Partial<Record<SoundName, SoundName>> = { tab: "buttonHover", textClick: "buttonHover", button: "buttonHover", close: "closeHover", identitySelect: "identityHover", shopBuy: "shopBuyHover", runePick: "runeHover", rolesOpen: "buttonHover", roleSelect: "roleHover", reroll: "rerollHover", purchase: "purchaseHover", rewardPick: "rewardHover", slide: "slideHover", clashLockIn: "clashLockInHover" };

/** The control under an event's target, when it can be pressed. */
function controlAt(target: EventTarget | null): Element | null {
  const el = target instanceof Element ? target.closest(INTERACTIVE) : null;
  return el && !el.matches(':disabled, [aria-disabled="true"]') ? el : null;
}

/** `plain`: a control of no known kind, which only plays when pressed. */
function soundOf(el: Element): { name: SoundName; plain?: boolean } | null {
  if (el.closest('[data-sound="none"]')) return null;
  const own = el.getAttribute("data-sound");
  if (own) return { name: own as SoundName };
  const role = el.getAttribute("role");
  if (el instanceof HTMLInputElement) {
    if (el.type === "checkbox") return { name: "check" };
    return el.type === "radio" ? { name: "radio" } : null;
  }
  if (role === "switch") return { name: "check" };
  if (role === "combobox") return { name: "dropdown" };
  if (role === "option") return { name: "option" };
  if (role === "menuitem") return { name: "menuItem" };
  if (el.matches('.lol-tab, [role="tab"]')) return { name: "textClick" };
  if (el.matches(GOLD_BUTTON)) return { name: "button" };
  if (el.getAttribute("aria-label") === t("Close")) return { name: "close" };
  const around = el.parentElement?.closest("[data-sound]")?.getAttribute("data-sound");
  return { name: (around as SoundName | undefined) ?? "textClick", plain: true };
}

/** The open tab again: nothing happens, so nothing plays. */
const isOpenTab = (el: Element) => el.getAttribute("aria-current") === "page" || (el.matches(".lol-tab") && el.getAttribute("data-active") === "true");

export function installInterfaceSounds(play: (name: SoundName) => void = playSound): () => void {
  let x = -1;
  let y = -1;
  // Before the app's own handlers: the sound starts with the press, not after the page it opens.
  const onClick = (e: MouseEvent) => {
    const el = controlAt(e.target);
    const sound = el && !isOpenTab(el) ? soundOf(el) : null;
    if (sound) play(sound.name);
  };
  const onOver = (e: PointerEvent) => {
    // Something that moved or opened under a still pointer wasn't hovered.
    const still = e.clientX === x && e.clientY === y;
    x = e.clientX;
    y = e.clientY;
    if (still || e.pointerType === "touch") return;
    const el = controlAt(e.target);
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) || isOpenTab(el)) return;
    const sound = soundOf(el);
    const hover = sound && !sound.plain ? HOVER[sound.name] : undefined;
    if (hover) play(hover);
  };
  const onMove = (e: PointerEvent) => {
    x = e.clientX;
    y = e.clientY;
  };
  // A text box, when it is clicked into.
  const onDown = (e: PointerEvent) => {
    const el = e.target;
    if (e.button === 0 && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && !["checkbox", "radio", "range"].includes(el.type) && !el.disabled && document.activeElement !== el && !el.closest('[data-sound="none"]')) play("focus");
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("pointerover", onOver, true);
  document.addEventListener("pointermove", onMove, { capture: true, passive: true });
  document.addEventListener("pointerdown", onDown, true);
  // The chat window, however it opens and closes.
  const offChat = useChat.subscribe((s, p) => {
    if (s.open !== p.open) play(s.open ? "chatOpen" : "chatClose");
  });
  // Objectives: the chat's sound as it opens, its X's however it closes (pressed, the X's own comes first and is the only one).
  const offObjectives = useObjectives.subscribe((s, p) => {
    if (s.open !== p.open) play(s.open ? "chatOpen" : "close");
  });
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("pointerover", onOver, true);
    document.removeEventListener("pointermove", onMove, true);
    document.removeEventListener("pointerdown", onDown, true);
    offChat();
    offObjectives();
  };
}
