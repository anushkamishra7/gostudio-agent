// Light uses Kaleido's Mist palette, dark uses its dark companion. "system" follows the device.
export type ThemePref = "system" | "light" | "dark";

const KEY = "studio.theme";

export function loadTheme(): ThemePref {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // storage blocked
  }
  return "system";
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-palette", dark ? "mist-dark" : "mist");
}

export function saveTheme(pref: ThemePref): void {
  try {
    window.localStorage.setItem(KEY, pref);
  } catch {
    // storage blocked or full: the choice just won't persist
  }
}
