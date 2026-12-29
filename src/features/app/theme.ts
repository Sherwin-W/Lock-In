/** Colour themes. "cream" is the existing look; switch in Stats -> gear. */
export const THEMES = [
  { id: "cream", name: "Cream", note: "The current look", swatch: ["#f6f5f0", "#6c51c4", "#649477"] },
  { id: "matcha", name: "Matcha", note: "Soft greens", swatch: ["#f1f5ea", "#4f7a3a", "#d79a3c"] },
  { id: "sunset", name: "Sunset", note: "Warm peach and coral", swatch: ["#fff3ea", "#e0603f", "#2f7a64"] },
  { id: "arcade", name: "Arcade", note: "Bold blue and gold", swatch: ["#e8effb", "#2f6fe4", "#f2b632"] },
  { id: "midnight", name: "Midnight", note: "Dark mode", swatch: ["#15131f", "#a68cff", "#74d6a6"] },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];
export const THEME_KEY = "hl-theme";

/** Runs before paint (inline in <head>) so there is no flash of the wrong theme. */
export const THEME_BOOT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t)document.documentElement.dataset.theme=JSON.parse(t)}catch(e){}`;
