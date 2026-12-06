const THEME_KEY = "fuen-catalog:theme:v1";
const THEME_COLORS = { light: "#FFFFFF", dark: "#2E2B2C" };
const root = document.documentElement;
const ARTWORK_MEDIA = {
  mobile: "(max-width: 1024px)",
  desktop: "(min-width: 1025px)"
};
const toggles = document.querySelectorAll("[data-theme-toggle]");
let preference = root.dataset.theme === "dark" ? "dark" : "light";

function syncArtwork() {
  document.querySelectorAll("#site-background-artwork source[data-artwork-theme]").forEach(source => {
    const themeMatches = source.dataset.artworkTheme === preference;
    source.media = themeMatches ? ARTWORK_MEDIA[source.dataset.viewport] : "not all";
  });
}

function applyTheme() {
  root.dataset.themePreference = preference;
  root.dataset.theme = preference;
  document.querySelector("#theme-color")?.setAttribute("content", THEME_COLORS[preference]);
  const nextLabel = preference === "dark" ? "切换至浅色模式" : "切换至深色模式";
  toggles.forEach(button => {
    button.setAttribute("aria-label", nextLabel);
    button.title = nextLabel;
  });
  syncArtwork();
}

function setPreference(value, persist = true) {
  if (!["light", "dark"].includes(value)) return;
  preference = value;
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, preference);
    } catch (error) {
      console.warn("显示模式暂时无法保存", error);
    }
  }
  applyTheme();
}

toggles.forEach(button => button.addEventListener("click", () => {
  setPreference(preference === "dark" ? "light" : "dark");
}));

window.addEventListener("storage", event => {
  if (event.key !== THEME_KEY) return;
  const value = event.newValue === "dark" ? "dark" : "light";
  setPreference(value, false);
});
applyTheme();
