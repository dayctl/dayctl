export function createMemoryStorage(): Storage {
  const values = new Map<string, string>();

  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, String(value)),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
}

export function replaceBrowserStorage(target: Window): void {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    Object.defineProperty(target, name, { value: createMemoryStorage() });
  }
}
