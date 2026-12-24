// A beat every second from a worker: the page's own timers slow to one a minute while its window is
// hidden, and Hexcore's is, in the tray, while its UI is in the client.
setInterval(() => (self as unknown as { postMessage(m: number): void }).postMessage(0), 1000);
