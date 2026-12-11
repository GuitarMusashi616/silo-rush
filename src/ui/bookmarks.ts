// Bookmarked recipes: a player preference, not game state, so it lives in
// localStorage and carries over between matches.
import { useEffect, useState } from 'preact/hooks';

const KEY = 'silo-rush-bookmarks';
const listeners = new Set<() => void>();

function read(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

let marks = read();

/** Recipe keys are `c:<craft recipe id>` or `p:<machine recipe id>`. */
export function toggleBookmark(key: string): void {
  marks = new Set(marks);
  if (marks.has(key)) marks.delete(key);
  else marks.add(key);
  try {
    localStorage.setItem(KEY, JSON.stringify([...marks]));
  } catch {
    // Storage blocked: bookmarks still work until the page closes.
  }
  for (const l of listeners) l();
}

export function useBookmarks(): ReadonlySet<string> {
  const [, setV] = useState(0);
  useEffect(() => {
    const l = () => setV((v) => v + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return marks;
}
