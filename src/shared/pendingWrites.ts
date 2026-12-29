const WRITE_TIMEOUT_MS = 5_000;

const flushes = new Set<() => Promise<void>>();

export function registerPendingWrites(flush: () => Promise<void>): () => void {
  flushes.add(flush);

  return () => void flushes.delete(flush);
}

export async function flushPendingWrites(): Promise<void> {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

  await Promise.race([
    Promise.allSettled([...flushes].map((flush) => flush())),
    new Promise((resolve) => setTimeout(resolve, WRITE_TIMEOUT_MS)),
  ]);
}
