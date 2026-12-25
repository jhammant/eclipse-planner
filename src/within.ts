/**
 * Ask an outside service, but not for ever. `ask` gets a signal to hand to fetch. If it hasn't
 * finished in time, body included, the request is cut off and this rejects. The race makes
 * that hold even where something ignores the signal.
 */
export async function within<T>(ms: number, ask: (signal: AbortSignal) => Promise<T>, stop?: AbortSignal): Promise<T> {
  const cut = new AbortController();
  const cancel = () => cut.abort();
  stop?.addEventListener('abort', cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('No answer in time'));
      cut.abort();
    }, ms);
  });
  try {
    return await Promise.race([ask(cut.signal), late]);
  } finally {
    clearTimeout(timer);
    stop?.removeEventListener('abort', cancel);
  }
}

/** How long each service gets. All of them usually answer in one or two seconds. */
export const LIMITS_MS = { address: 10_000, terrain: 20_000, buildings: 20_000, forecast: 10_000, clocks: 15_000, map: 25_000 };
