'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * useState that mirrors a value to localStorage.
 * SSR-safe: starts with `initial`, hydrates from storage after mount.
 */
export function useStoredState<T>(
  key: string,
  initial: T
): [T, (value: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {
      // corrupt or unavailable storage — keep initial
    }
  }, [key]);

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved =
          typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          // ignore (private mode, quota, etc.)
        }
        return resolved;
      });
    },
    [key]
  );

  return [value, update];
}
