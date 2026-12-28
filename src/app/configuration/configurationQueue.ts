export function createConfigurationQueue() {
  let active = false;
  let last: Promise<unknown> = Promise.resolve();

  return {
    isActive: () => active,
    setActive: (next: boolean) => {
      active = next;
    },
    enqueue: (operation: () => Promise<void>): Promise<void> => {
      const result = last.then(() => (active ? operation() : undefined));

      last = result.catch(() => undefined);

      return result;
    },
  };
}
