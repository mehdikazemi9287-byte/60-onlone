import "server-only";

// Per Next worker. Only anonymous loaders with fixed public inputs belong here.
export function publicCache<T>(limit: number) {
  type Entry = { value: Promise<T>; until: number };
  const entries = new Map<string, Entry>();
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const previous = entries.get(key);
    if (previous && previous.until > Date.now()) return previous.value;

    // Coalesce cold loads and refreshes. Never replace good data with an error.
    const entry: Entry = { value: load(), until: Infinity };
    entry.value = entry.value.then(
      (value) => {
        entry.until = Date.now() + 120_000;
        return value;
      },
      (error) => {
        if (previous) {
          entry.until = Date.now() + 10_000;
          return previous.value;
        }
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      },
    );
    entries.delete(key);
    if (entries.size >= limit) entries.delete(entries.keys().next().value!);
    entries.set(key, entry);
    return entry.value;
  };
}
