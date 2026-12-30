/**
 * Runs one person's "create" requests one after another, so two quick taps on Confirm cannot both pass the checks before
 * the first has saved anything. The API runs as a single instance, so memory is enough.
 */
const running = new Map<string, Promise<unknown>>();

export async function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
  const before = running.get(key) ?? Promise.resolve();
  const mine = before.catch(() => undefined).then(work);
  running.set(key, mine);
  try {
    return await mine;
  } finally {
    if (running.get(key) === mine) running.delete(key);
  }
}

/** The same request again within this time is the same tap, not a second purchase. */
export const REPEAT_MS = 30_000;
