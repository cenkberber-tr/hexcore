// Sends the pages' requests for CommunityDragon's pictures, films and fonts to Hexcore, which keeps them
// in its data folder (src-tauri/src/art.rs; registered in src/host/artKeeper.ts). That server stalls now
// and then for minutes, and every frame, button and icon went missing with it.
const LOCAL = "http://127.0.0.1:47311/art";
const HOSTS = { "raw.communitydragon.org": "raw", "cdn.communitydragon.org": "cdn" };
const ART = /\.(?:png|jpe?g|webp|svg|webm|ogg|otf|ttf|woff2?)$/i;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      // Its first version kept the pictures in the browser.
      for (const name of await caches.keys()) if (name.startsWith("hexcore-art-")) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

async function answer(request, address) {
  // Players ask for a film in parts. As a header, that would cost a question ahead of each.
  const part = /^bytes=(\d*-\d*)$/.exec(request.headers.get("range") ?? "")?.[1];
  let r;
  try {
    r = await fetch(part ? `${address}?bytes=${part}` : address, { mode: "cors", credentials: "omit" });
  } catch {
    // Hexcore isn't there to answer.
    return fetch(request);
  }
  // 501: it can't be kept or isn't known here. Anything else is the answer, an error too: asked again
  // directly, a server that doesn't answer would only hold the page up.
  return r.status === 501 || r.status === 403 ? fetch(request) : r;
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const host = HOSTS[url.hostname];
  if (!host || !(ART.test(url.pathname) || host === "cdn")) return;
  e.respondWith(answer(e.request, `${LOCAL}/${host}${url.pathname}`));
});
