import { useCallback } from "react";

/** Small tab-scoped snapshot store for list views that must survive detail navigation. */
export function useSessionSnapshot<T>(key: string) {
  const save = useCallback((value: T) => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Navigation must still work if browser storage is unavailable or full.
    }
  }, [key]);

  const load = useCallback((): T | null => {
    try {
      const value = window.sessionStorage.getItem(key);
      return value ? JSON.parse(value) as T : null;
    } catch {
      return null;
    }
  }, [key]);

  const clear = useCallback(() => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore unavailable browser storage.
    }
  }, [key]);

  return { save, load, clear };
}
