export type ThemeMode = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "openfpga_theme";

type ThemeListener = (mode: ThemeMode, resolved: ResolvedTheme) => void;

const listeners = new Set<ThemeListener>();
let initialized = false;
let currentMode: ThemeMode = "dark";
let mediaQuery: MediaQueryList | null = null;

function isValidMode(value: string | null): value is ThemeMode {
  return value === "dark" || value === "light" || value === "system";
}

export function getStoredTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidMode(raw)) return raw;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return "dark";
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "dark";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === "system" ? getSystemTheme() : mode;
}

export function applyTheme(mode: ThemeMode): ResolvedTheme {
  const resolved = resolveTheme(mode);
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.setAttribute("data-theme-mode", mode);
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

function notify() {
  const resolved = resolveTheme(currentMode);
  listeners.forEach((fn) => fn(currentMode, resolved));
}

export function getThemeMode(): ThemeMode {
  if (!initialized) {
    currentMode = getStoredTheme();
  }
  return currentMode;
}

export function setThemeMode(mode: ThemeMode): ResolvedTheme {
  currentMode = mode;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
  const resolved = applyTheme(mode);
  notify();
  return resolved;
}

export function initTheme(): ResolvedTheme {
  currentMode = getStoredTheme();
  const resolved = applyTheme(currentMode);

  if (!initialized && typeof window !== "undefined") {
    initialized = true;

    if (typeof window.matchMedia === "function") {
      mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const onMediaChange = () => {
        if (currentMode === "system") {
          applyTheme("system");
          notify();
        }
      };
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", onMediaChange);
      } else if (typeof mediaQuery.addListener === "function") {
        mediaQuery.addListener(onMediaChange);
      }
    }

    window.addEventListener("storage", (e) => {
      if (e.key === THEME_STORAGE_KEY) {
        const next = isValidMode(e.newValue) ? e.newValue : "dark";
        currentMode = next;
        applyTheme(next);
        notify();
      }
    });
  }

  return resolved;
}

export function subscribeTheme(listener: ThemeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
