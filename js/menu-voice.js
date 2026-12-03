import { validateAudioFile } from "./audio-file.js";
import { preparePlayback, setPlaybackVolume } from "./audio-engine.js";
import { MEDIA_IDS, MENU_VOICE_PAGES, getMediaRecord, removeMediaRecord, saveMediaRecord, subscribeMedia } from "./local-media.js";
import { getSoundPreferences, setMenuVoiceEnabled, setMenuVoiceVolume, subscribeSound } from "./sound.js";

const MAX_VOICE_SIZE = 10 * 1024 * 1024;
const PAGE_LABELS = { home: "Home", ss: "SS", collection: "Collection", wishlist: "Wishlist", special: "Special", sound: "Sound", news: "News", help: "Help" };
const enabledInput = document.querySelector("#menu-voice-enabled");
const volumeInput = document.querySelector("#menu-voice-volume");
const volumeOutput = document.querySelector("#menu-voice-volume-value");
const fileInput = document.querySelector("#menu-voice-file");
const status = document.querySelector("#menu-voice-status");
const rowsContainer = document.querySelector("#voice-slots");
rowsContainer.innerHTML = MENU_VOICE_PAGES.map(page => `
  <div class="voice-slot" data-voice-slot="${page}">
    <strong>${PAGE_LABELS[page]}</strong>
    <span data-voice-state>未导入</span>
    <div class="voice-slot__actions">
      <button class="btn btn--small" type="button" data-voice-action="select">选择</button>
      <button class="btn btn--small btn--secondary" type="button" data-voice-action="preview" disabled>试听</button>
      <button class="btn btn--small btn--secondary" type="button" data-voice-action="remove" disabled>移除</button>
    </div>
  </div>
`).join("");
const rows = [...rowsContainer.querySelectorAll("[data-voice-slot]")];
const records = new Map();
const objectUrls = new Map();
const voiceAudio = new Audio();
let selectedPage = "home";
let lastFallbackId = "";
let refreshSequence = 0;
let playSequence = 0;
let voicePlaying = false;
let pendingRouteVoice = null;

function showStatus(message = "") {
  status.textContent = message;
  status.hidden = !message;
}

function mediaId(page) {
  return MEDIA_IDS.menuVoices[page];
}

function syncPreferences() {
  const preferences = getSoundPreferences();
  enabledInput.checked = preferences.menuVoiceEnabled;
  volumeInput.value = String(Math.round(preferences.menuVoiceVolume * 100));
  volumeOutput.textContent = `${volumeInput.value}%`;
  setPlaybackVolume(voiceAudio, preferences.menuVoiceVolume);
}

function syncRows() {
  rows.forEach(row => {
    const page = row.dataset.voiceSlot;
    const record = records.get(mediaId(page));
    const state = row.querySelector("[data-voice-state]");
    state.textContent = record?.name || "未导入";
    state.title = record?.name || "";
    row.querySelector('[data-voice-action="select"]').textContent = record ? "替换" : "选择";
    row.querySelector('[data-voice-action="preview"]').disabled = records.size === 0;
    row.querySelector('[data-voice-action="remove"]').disabled = !record;
  });
}

function setVoicePlaying(playing) {
  window.dispatchEvent(new CustomEvent("fuen-menu-voice-state", { detail: { playing } }));
}

function stopVoice() {
  playSequence += 1;
  voiceAudio.pause();
  if (!voicePlaying) return;
  voicePlaying = false;
  setVoicePlaying(false);
}

function voiceUrl(id) {
  if (!objectUrls.has(id)) objectUrls.set(id, URL.createObjectURL(records.get(id).blob));
  return objectUrls.get(id);
}

function selectVoiceId(page) {
  const ownId = mediaId(page);
  if (records.has(ownId)) return ownId;
  const pool = [...records.keys()];
  if (!pool.length) return "";
  const candidates = pool.length > 1 ? pool.filter(id => id !== lastFallbackId) : pool;
  const selectedId = candidates[Math.floor(Math.random() * candidates.length)];
  lastFallbackId = selectedId;
  return selectedId;
}

async function prepareVoice(page, { preview = false } = {}) {
  const preferences = getSoundPreferences();
  if (!preferences.enabled) {
    showStatus("全站声音已关闭，请先开启“全站声音”");
    return 0;
  }
  if (!preview && !preferences.menuVoiceEnabled) return 0;
  const selectedId = selectVoiceId(page);
  if (!selectedId) return 0;
  stopVoice();
  const sequence = playSequence;
  voiceAudio.src = voiceUrl(selectedId);
  voiceAudio.load();
  try {
    await preparePlayback(voiceAudio, getSoundPreferences().menuVoiceVolume);
    return sequence === playSequence ? sequence : 0;
  } catch {
    return 0;
  }
}

async function playPreparedVoice(sequence) {
  if (!sequence || sequence !== playSequence) return;
  try {
    await voiceAudio.play();
    if (sequence !== playSequence || voiceAudio.ended) return;
    voicePlaying = true;
    setVoicePlaying(true);
    showStatus("");
  } catch (error) {
    if (sequence !== playSequence) return;
    voicePlaying = false;
    showStatus(error.name === "NotAllowedError" ? "请再次点击后重试" : "这条语音暂时无法播放");
  }
}

async function playSlot(page, options = {}) {
  const sequence = await prepareVoice(page, options);
  await playPreparedVoice(sequence);
}

async function prepareRouteVoice(page) {
  const preparation = prepareVoice(page);
  const pending = { page, preparation };
  pendingRouteVoice = pending;
  await preparation;
}

voiceAudio.addEventListener("ended", () => {
  voicePlaying = false;
  setVoicePlaying(false);
});

voiceAudio.addEventListener("error", () => {
  if (!voiceAudio.error) return;
  voicePlaying = false;
  showStatus("这条语音暂时无法播放，请检查音频文件");
});

export async function refreshVoices({ preservePlayback = false } = {}) {
  const sequence = ++refreshSequence;
  try {
    const loaded = await Promise.all(MENU_VOICE_PAGES.map(page => getMediaRecord(mediaId(page))));
    if (sequence !== refreshSequence) return;
    if (!preservePlayback) stopVoice();
    records.clear();
    loaded.forEach(record => {
      if (record) records.set(record.id, record);
    });
    for (const [id, url] of objectUrls) {
      if (!records.has(id)) {
        URL.revokeObjectURL(url);
        objectUrls.delete(id);
      }
    }
    syncRows();
  } catch (error) {
    showStatus(error.message || "菜单语音读取失败");
  }
}

rows.forEach(row => {
  row.addEventListener("click", async event => {
    const button = event.target.closest("[data-voice-action]");
    if (!button) return;
    const page = row.dataset.voiceSlot;
    const action = button.dataset.voiceAction;
    if (action === "select") {
      selectedPage = page;
      fileInput.value = "";
      fileInput.click();
    }
    if (action === "preview") await playSlot(page, { preview: true });
    if (action === "remove") {
      try {
        await removeMediaRecord(mediaId(page));
        showStatus(`${page} 语音已移除`);
      } catch (error) {
        showStatus(error.message || "语音移除失败");
      }
    }
  });
});

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  try {
    showStatus(`正在读取 ${selectedPage} 语音…`);
    await validateAudioFile(file, MAX_VOICE_SIZE);
    await saveMediaRecord(mediaId(selectedPage), file, file.name);
    showStatus(`${selectedPage} 语音已保存在当前浏览器`);
  } catch (error) {
    showStatus(error.message || "语音保存失败，请检查浏览器存储设置");
  } finally {
    fileInput.value = "";
  }
});

enabledInput.addEventListener("change", () => setMenuVoiceEnabled(enabledInput.checked));
volumeInput.addEventListener("input", () => setMenuVoiceVolume(Number(volumeInput.value) / 100));

subscribeSound(preferences => {
  if (!preferences.enabled || !preferences.menuVoiceEnabled) {
    pendingRouteVoice = null;
    stopVoice();
  }
  syncPreferences();
});

subscribeMedia(detail => {
  if (detail.id === "*" || Object.values(MEDIA_IDS.menuVoices).includes(detail.id)) refreshVoices();
});

document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("[data-menu-voice-slot]");
  if (!link) return;
  const page = link.dataset.menuVoiceSlot;
  const targetHash = link.getAttribute("href");
  if (!MENU_VOICE_PAGES.includes(page) || !targetHash?.startsWith("#/") || targetHash === location.hash) return;
  if (link.dataset.routeLink === document.body.dataset.route) return;
  prepareRouteVoice(page);
});

document.addEventListener("fuen:route-reveal", async event => {
  const pending = pendingRouteVoice;
  if (!pending || pending.page !== event.detail?.route) return;
  pendingRouteVoice = null;
  const sequence = await pending.preparation;
  if (event.detail.route === document.body.dataset.route) await playPreparedVoice(sequence);
});

syncPreferences();
syncRows();
refreshVoices();
