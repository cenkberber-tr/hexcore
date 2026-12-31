// A picture that can't be fetched (offline, or CommunityDragon down for a moment) would show the
// browser's broken-image frame and its alt text over the page. Such a picture is hidden instead
// (`img[data-broken]` in index.css) and comes back by itself once its source loads.

const setBroken = (e: Event) => {
  if (e.target instanceof HTMLImageElement) e.target.dataset.broken = "";
};
const clearBroken = (e: Event) => {
  if (e.target instanceof HTMLImageElement) delete e.target.dataset.broken;
};

/** Image events don't bubble, so they are caught on their way down. */
export function hideBrokenImages(root: Document = document): () => void {
  root.addEventListener("error", setBroken, true);
  root.addEventListener("load", clearBroken, true);
  return () => {
    root.removeEventListener("error", setBroken, true);
    root.removeEventListener("load", clearBroken, true);
  };
}
