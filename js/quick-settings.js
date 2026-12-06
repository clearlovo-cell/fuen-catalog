import { startBackgroundMusic } from "./music.js";
import { getSoundPreferences, setMenuVoiceEnabled, setSoundEnabled, subscribeSound } from "./sound.js";

const toggles = document.querySelectorAll("[data-sound-toggle]");

function syncButtons(preferences) {
  const label = preferences.enabled ? "关闭全站声音" : "开启全站声音并播放背景音乐";
  toggles.forEach(button => {
    button.setAttribute("aria-pressed", String(preferences.enabled));
    button.setAttribute("aria-label", label);
    button.title = label;
  });
}

toggles.forEach(button => button.addEventListener("click", async () => {
  const enabling = !getSoundPreferences().enabled;
  if (enabling) setMenuVoiceEnabled(true);
  setSoundEnabled(enabling);
  if (enabling) await startBackgroundMusic();
}));

subscribeSound(syncButtons);
syncButtons(getSoundPreferences());
