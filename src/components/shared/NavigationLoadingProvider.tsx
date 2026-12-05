"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageProvider";

const LOADING_MESSAGES = {
  page: "userDash.loading",
  interview: "navigation.loading",
  matching: "navigation.matching",
  assessment: "navigation.assessment",
} as const;

type NavigationLoadingIntent = keyof typeof LOADING_MESSAGES;

type NavigationLoadingContextValue = {
  showNavigationLoading: (intent?: NavigationLoadingIntent) => void;
  hideNavigationLoading: () => void;
};

const NavigationLoadingContext = createContext<NavigationLoadingContextValue | null>(null);

export function useNavigationLoading(): NavigationLoadingContextValue {
  const ctx = useContext(NavigationLoadingContext);
  if (!ctx) {
    throw new Error("useNavigationLoading must be used within NavigationLoadingProvider");
  }
  return ctx;
}

/** Optional: use when provider may be absent (e.g. tests). */
export function useNavigationLoadingOptional(): NavigationLoadingContextValue | null {
  return useContext(NavigationLoadingContext);
}

export function NavigationLoadingProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const pathname = usePathname();
  const [intent, setIntent] = useState<NavigationLoadingIntent | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  const showNavigationLoading = useCallback(
    (nextIntent: NavigationLoadingIntent = "page") => setIntent(nextIntent),
    [],
  );
  const hideNavigationLoading = useCallback(() => setIntent(null), []);

  useEffect(() => {
    queueMicrotask(hideNavigationLoading);
  }, [pathname, hideNavigationLoading]);

  useEffect(() => {
    if (!intent) return;
    const id = window.setTimeout(hideNavigationLoading, 15_000);
    return () => window.clearTimeout(id);
  }, [intent, hideNavigationLoading]);

  const value = useMemo(
    () => ({ showNavigationLoading, hideNavigationLoading }),
    [showNavigationLoading, hideNavigationLoading]
  );

  const overlay =
    mounted &&
    intent &&
    createPortal(
      <div
        className="fixed inset-0 z-[10000] flex flex-col items-center justify-center gap-4 bg-[#F8FAFC]/85 backdrop-blur-sm"
        role="status"
        aria-busy="true"
        aria-live="polite"
      >
        <Loader2 aria-hidden="true" className="animate-spin size-12 text-[#204195]" />
        <p className="max-w-xs text-center text-sm font-semibold text-[#14244B]">
          {t(LOADING_MESSAGES[intent])}
        </p>
      </div>,
      document.body
    );

  return (
    <NavigationLoadingContext.Provider value={value}>
      {children}
      {overlay}
    </NavigationLoadingContext.Provider>
  );
}
