// Tab doesn't walk over the buttons, as in the client: each would get a border in turn. It only
// goes from one text box to the next of the same form or dialog (sign-in name to password). A box
// with a use of its own for Tab (completing a Riot ID) keeps it.

const NOT_TEXT = ["checkbox", "radio", "range", "button", "submit", "reset", "file", "color", "image", "hidden"];
const isField = (el: unknown): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TEXT.includes(el.type));

/** Where Tab goes from `at` in a row of `count`: round again after the last. */
export const nextOf = (at: number, count: number, back: boolean): number => (at + (back ? -1 : 1) + count) % count;

export function holdTab() {
  // Before anything else, so a part that keeps its keys to itself can't let it through.
  window.addEventListener("keydown", (e) => e.key === "Tab" && !isField(e.target) && e.preventDefault(), true);
  // After the box itself had its turn.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.defaultPrevented || !isField(e.target)) return;
    e.preventDefault();
    const scope = e.target.closest("form, [role=dialog]");
    if (!scope) return;
    const fields = [...scope.querySelectorAll<HTMLElement>("input, textarea")].filter((el) => isField(el) && !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0);
    const next = fields[nextOf(fields.indexOf(e.target), fields.length, e.shiftKey)];
    if (!next || next === e.target) return;
    next.focus();
    if (next instanceof HTMLInputElement) next.select();
  });
}
