// Tells the apps whether the server can be reached, without a native network module.
// A request that gets no answer makes us check twice, and only then are we offline (one lost request is common when the
// app comes back to the front); any answer marks us online again. While offline we ping the
// health endpoint so the notice clears by itself when the connection returns, even if no screen makes a request.
const PING_MS = 5000;

let offline = false;
let timer: ReturnType<typeof setInterval> | null = null;
/** Goes up whenever the server answers, so a check that was still running is ignored. */
let answers = 0;
let checking = false;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  if (next === offline) return;
  offline = next;
  if (!next && timer) {
    clearInterval(timer);
    timer = null;
  }
  listeners.forEach((listener) => listener());
}

const ping = (url: string) => new Promise<boolean>((done) => {
  const limit = setTimeout(() => done(false), 4000);
  fetch(url).then(() => done(true), () => done(false)).finally(() => clearTimeout(limit));
});

export const connectivity = {
  isOffline: (): boolean => offline,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  reached(): void {
    answers += 1;
    set(false);
  },
  unreachable(pingUrl: string): void {
    if (offline || checking) return;
    checking = true;
    const before = answers;
    void (async () => {
      let ok = await ping(pingUrl);
      if (!ok && before === answers) {
        await new Promise((r) => setTimeout(r, 1500));
        ok = await ping(pingUrl);
      }
      checking = false;
      if (ok || before !== answers) return;
      set(true);
      timer ??= setInterval(() => { fetch(pingUrl).then(() => set(false)).catch(() => {}); }, PING_MS);
    })();
  },
};
