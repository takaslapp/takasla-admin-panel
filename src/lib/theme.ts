import { useSyncExternalStore } from "react";

/**
 * Gündüz / gece modu. Seçim bu tarayıcıda saklanır; seçim yoksa panel gündüz açılır.
 * Renklerin kendisi styles.css içinde, [data-theme="dark"] altındadır.
 */
export type Theme = "light" | "dark";

const KEY = "takasla_tema";
/** Telefonda tarayıcı çubuğunun rengi */
const BROWSER_BAR: Record<Theme, string> = { light: "#255a47", dark: "#0a110e" };

/** Sayfa çizilmeden önce <head> içinde çalışır; gece modunda ekran önce beyaz yanıp sönmesin */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;

const listeners = new Set<() => void>();

function storedTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (currentTheme() !== theme) {
    // Öğeler ayrı hızlarda renk değiştirmesin diye geçiş efektleri bu an için kapatılır
    root.dataset.themeSwitching = "";
    if (theme === "dark") root.dataset.theme = "dark";
    else delete root.dataset.theme;
    void root.offsetHeight;
    delete root.dataset.themeSwitching;
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BROWSER_BAR[theme]);
  listeners.forEach((notify) => notify());
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* depolama kullanılamıyor: seçim yalnızca bu sayfada geçerli olur */
  }
  applyTheme(theme);
}

/** Kayıtlı seçimi uygular ve panelin açık olduğu diğer sekmelerdeki değişikliği izler */
export function watchTheme() {
  applyTheme(storedTheme());
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) applyTheme(storedTheme());
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => "light");
}
