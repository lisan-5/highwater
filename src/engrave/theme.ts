export interface Palette {
  paper: string;
  ink: string;
  silt: string;
}

const PALETTES: Record<"light" | "dark", Palette> = {
  light: { paper: "#e8dfcd", ink: "#1f1b16", silt: "#a2431c" },
  dark: { paper: "#14110d", ink: "#e4d8c0", silt: "#d4672f" },
};

export const THEME_EVENT = "highwater:theme";
export const currentTheme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export const palette = () => PALETTES[currentTheme()];

export function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("highwater-theme", next);
  } catch {
    // private windows may refuse storage; the theme still changes
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}
