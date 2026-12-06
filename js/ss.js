import { bindImageFallbacks, escapeHtml, renderImage } from "./render.js";

const mobileQuery = window.matchMedia("(max-width: 767px)");
const mobileDirectoryQuery = window.matchMedia("(max-width: 1024px)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const view = document.querySelector("#ss-view");
const content = document.querySelector("#ss-content");
const directory = document.querySelector("#ss-directory-list");
const desktopDots = document.querySelector("#ss-directory-dots");
const desktopDirectory = document.querySelector("#ss-directory-desktop");
const mobileDirectory = document.querySelector("#ss-directory-mobile-list");
const mobileDirectoryOpen = document.querySelector("#ss-directory-mobile-open");
const directoryDrawer = document.querySelector("#ss-directory-drawer");
const directoryDrawerPanel = directoryDrawer.querySelector(".ss-directory-drawer__panel");
const directoryDrawerClose = document.querySelector("#ss-directory-drawer-close");
const directorySticky = document.querySelector(".ss-directory-sticky");
const topbar = document.querySelector(".topbar");
const unlockOverlay = document.querySelector("#ss-unlock-overlay");
const unlockForm = document.querySelector("#ss-unlock-form");
const unlockPassword = document.querySelector("#ss-unlock-password");
const unlockError = document.querySelector("#ss-unlock-error");
const unlockCancel = document.querySelector("#ss-unlock-cancel");
const reader = document.querySelector("#ss-reader");
const readerBody = document.querySelector("#ss-reader-body");
const readerTitle = document.querySelector("#ss-reader-title");
const readerSource = document.querySelector("#ss-reader-source");
const readerMode = document.querySelector("#ss-reader-mode");
const imageOverlay = document.querySelector("#ss-image-overlay");
const imageDialog = imageOverlay.querySelector(".ss-image-dialog");
const imageBody = imageDialog.querySelector(".ss-image-dialog__body");
let imageElement = document.querySelector("#ss-image");
const imageTitle = document.querySelector("#ss-image-title");
const modes = new Map();
const expanded = new Set();
const entriesById = new Map();
let entries = [];
let loadingPromise = null;
let loaded = false;
let activeReaderId = "";
let readerReturnFocus = null;
let imageReturnFocus = null;
let lastTarget = "";
let activeEntryId = "";
let activeEntryFrame = 0;
let cardFadeFrame = 0;
let mobileDirectoryFrame = 0;
let mobileDirectoryHidden = false;
let lastScrollY = window.scrollY;
let directionStartY = window.scrollY;
let scrollDirection = 0;
let directoryCloseTimer;
let drawerCloseTimer;
let drawerReturnFocus = null;
let unlockReturnFocus = null;
let directoryTouch = null;
let lockHash = "";
let unlocked = false;
const UNLOCK_STORAGE_KEY = "fuen-catalog:ss-unlock:v1";
let resizeTimer;

function text(value) {
  return escapeHtml(String(value || "")).replace(/\n/g, "<br>");
}

function routeParts() {
  const hash = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = hash.split("?");
  return { path, params: new URLSearchParams(query) };
}

export function isSSRoute() {
  return routeParts().path === "ss";
}

function entryDomId(id) {
  return `ss-entry-${id}`;
}

function imageIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 17 5-5 4 4 2-2 5 5"/></svg>';
}

function lockIcon() {
  return '<svg class="ss-lock-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
}

function isLocked(entry) {
  return Boolean(entry?.locked) && !unlocked;
}

function modeIcon(mode) {
  const icon = mode === "paired"
    ? '<path d="M4 3h16M4 3v4m16-4v4M4 12h16M4 21h16M4 17v4m16-4v4"/>'
    : '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/>';
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
}

function modeLabel(mode) {
  return mode === "paired" ? "当前为逐句对照，切换为上下对照" : "当前为上下对照，切换为逐句对照";
}

function renderModeButton(id, mode) {
  return `<button class="ss-action ss-action--icon" type="button" data-ss-mode="${escapeHtml(id)}" aria-label="${modeLabel(mode)}" title="${modeLabel(mode)}">${modeIcon(mode)}</button>`;
}

function renderPairs(entry) {
  return entry.segments.map(segment => `<div class="ss-pair"><p lang="ja">${text(segment.ja)}</p><p lang="zh-CN">${text(segment.zh)}</p></div>`).join("");
}

function renderLanguage(entry, key) {
  const language = key === "ja" ? "ja" : "zh-CN";
  return entry.segments.map(segment => `<p lang="${language}">${text(segment[key])}</p>`).join("");
}

function renderFull(entry, readerMode = false) {
  const paneClass = readerMode ? "ss-reader__scroll" : "ss-card__scroll";
  return `<section class="${paneClass} ss-full-pane"><div class="ss-full-text">${renderLanguage(entry, "ja")}</div></section>
    <section class="${paneClass} ss-full-pane"><div class="ss-full-text">${renderLanguage(entry, "zh")}</div></section>`;
}

function renderCardBody(entry, mode) {
  if (isLocked(entry)) {
    return `<div class="ss-card__body ss-card__lock"><div>${lockIcon()}<h3>此内容已锁定</h3><p>${lockHash ? "请联系站长获取密码" : "阅读密码尚未配置，暂时无法解锁。"}</p><button class="btn btn--small" type="button" data-ss-unlock="${escapeHtml(entry.id)}"${lockHash ? "" : " disabled"}>输入密码</button></div></div>`;
  }
  if (mode === "full") return `<div class="ss-card__body ss-card__body--full">${renderFull(entry)}</div>`;
  return `<div class="ss-card__body ss-card__body--paired"><div class="ss-card__scroll ss-pairs">${renderPairs(entry)}</div></div>`;
}

function renderEntry(entry) {
  const mode = modes.get(entry.id) || "paired";
  const isExpanded = expanded.has(entry.id) && !mobileQuery.matches;
  const hasImage = Boolean(String(entry.image || "").trim());
  return `<section id="${entryDomId(entry.id)}" class="ss-entry" data-ss-entry="${escapeHtml(entry.id)}" data-mode="${mode}">
    <article class="ss-card${isExpanded ? " is-expanded" : ""}">
      <header class="ss-card__header">
        <div class="ss-card__heading">
          <h2 class="ss-card__title">${text(entry.title)}</h2>
          <p class="ss-card__source">来源：<span>${text(entry.source || "未标注来源")}</span></p>
        </div>
        <div class="ss-card__actions">
          <button class="ss-action ss-action--icon" type="button" data-ss-image="${escapeHtml(entry.id)}" aria-label="查看制品图片" title="查看制品图片"${hasImage ? "" : " disabled"}>${imageIcon()}</button>
          ${isLocked(entry) ? "" : renderModeButton(entry.id, mode)}
        </div>
      </header>
      ${renderCardBody(entry, mode)}
      <div class="ss-card__footer">
        <button class="ss-card__expand" type="button" data-ss-expand="${escapeHtml(entry.id)}" hidden>${isExpanded ? "收起全文" : "展开全文"}</button>
      </div>
    </article>
  </section>`;
}

function directoryLink(entry) {
  return `<a href="#/ss?entry=${encodeURIComponent(entry.id)}" data-ss-directory="${escapeHtml(entry.id)}"><span>${text(entry.title)}</span>${isLocked(entry) ? lockIcon() : ""}</a>`;
}

function renderDirectory() {
  const html = entries.map(entry => directoryLink(entry)).join("");
  directory.innerHTML = html;
  mobileDirectory.innerHTML = html;
  desktopDots.innerHTML = entries.map(entry => `<a href="#/ss?entry=${encodeURIComponent(entry.id)}" data-ss-directory="${escapeHtml(entry.id)}" aria-label="${text(entry.title)}" title="${text(entry.title)}"><span aria-hidden="true"></span></a>`).join("");
}

function renderContent() {
  content.innerHTML = entries.map(renderEntry).join("");
  requestAnimationFrame(updateOverflows);
  scheduleActiveEntry();
}

function setActiveEntry(id) {
  if (!entriesById.has(id)) return;
  const changed = activeEntryId !== id;
  activeEntryId = id;
  document.querySelectorAll("[data-ss-directory]").forEach(link => {
    const selected = link.dataset.ssDirectory === id;
    link.classList.toggle("is-active", selected);
    if (selected) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
  if (!changed || mobileDirectoryQuery.matches) return;
  const dot = [...desktopDots.querySelectorAll("[data-ss-directory]")].find(item => item.dataset.ssDirectory === id);
  if (dot) {
    const dotTop = dot.getBoundingClientRect().top - desktopDots.getBoundingClientRect().top + desktopDots.scrollTop;
    desktopDots.scrollTo({ top: dotTop - desktopDots.clientHeight / 2 + dot.offsetHeight / 2, behavior: reducedMotion.matches ? "auto" : "smooth" });
  }
  const container = directory;
  const link = [...directory.querySelectorAll("[data-ss-directory]")].find(item => item.dataset.ssDirectory === id);
  if (!container || !link) return;
  const linkTop = link.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
  container.scrollTo({ top: linkTop - container.clientHeight / 2 + link.offsetHeight / 2, behavior: "auto" });
}

function updateActiveEntry() {
  if (mobileDirectoryQuery.matches || !loaded || !isSSRoute()) return;
  const center = window.innerHeight / 2;
  let nearestId = "";
  let nearestDistance = Infinity;
  content.querySelectorAll("[data-ss-entry]").forEach(entry => {
    const rect = entry.getBoundingClientRect();
    const distance = center >= rect.top && center <= rect.bottom
      ? 0
      : Math.min(Math.abs(rect.top - center), Math.abs(rect.bottom - center));
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestId = entry.dataset.ssEntry;
    }
  });
  if (nearestId) setActiveEntry(nearestId);
}

function scheduleActiveEntry() {
  if (activeEntryFrame) return;
  activeEntryFrame = requestAnimationFrame(() => {
    activeEntryFrame = 0;
    updateActiveEntry();
  });
}

function setMobileDirectoryHidden(hidden) {
  mobileDirectoryHidden = hidden;
  directorySticky.classList.toggle("is-directory-hidden", hidden);
}

function updateMobileDirectory() {
  const y = window.scrollY;
  if (!mobileDirectoryQuery.matches || !isSSRoute()) {
    setMobileDirectoryHidden(false);
    lastScrollY = y;
    directionStartY = y;
    scrollDirection = 0;
    return;
  }
  if (!directoryDrawer.hidden || y <= 24) {
    setMobileDirectoryHidden(false);
    lastScrollY = y;
    directionStartY = y;
    scrollDirection = 0;
    return;
  }
  const delta = y - lastScrollY;
  if (Math.abs(delta) < 2) return;
  const direction = Math.sign(delta);
  if (direction !== scrollDirection) {
    scrollDirection = direction;
    directionStartY = lastScrollY;
  }
  if (Math.abs(y - directionStartY) >= 24) {
    if (scrollDirection < 0) setMobileDirectoryHidden(false);
    else if (y > 96) setMobileDirectoryHidden(true);
  }
  lastScrollY = y;
}

function scheduleMobileDirectory() {
  if (mobileDirectoryFrame) return;
  mobileDirectoryFrame = requestAnimationFrame(() => {
    mobileDirectoryFrame = 0;
    updateMobileDirectory();
  });
}

function openDesktopDirectory() {
  clearTimeout(directoryCloseTimer);
  desktopDirectory.classList.add("is-directory-open");
}

function scheduleDesktopDirectoryClose() {
  clearTimeout(directoryCloseTimer);
  directoryCloseTimer = window.setTimeout(() => desktopDirectory.classList.remove("is-directory-open"), 150);
}

function openDirectoryDrawer() {
  if (!mobileDirectoryQuery.matches || !isSSRoute() || !directoryDrawer.hidden) return;
  clearTimeout(drawerCloseTimer);
  setMobileDirectoryHidden(false);
  drawerReturnFocus = document.activeElement;
  directoryDrawer.hidden = false;
  mobileDirectoryOpen.setAttribute("aria-expanded", "true");
  document.body.classList.add("is-modal-open");
  requestAnimationFrame(() => {
    directoryDrawer.classList.add("is-open");
    directoryDrawerClose.focus();
  });
}

function closeDirectoryDrawer({ restoreFocus = true, immediate = false } = {}) {
  if (directoryDrawer.hidden) return;
  clearTimeout(drawerCloseTimer);
  directoryDrawer.classList.remove("is-open");
  mobileDirectoryOpen.setAttribute("aria-expanded", "false");
  const finish = () => {
    directoryDrawer.hidden = true;
    if (reader.hidden && imageOverlay.hidden && unlockOverlay.hidden) document.body.classList.remove("is-modal-open");
    if (restoreFocus && drawerReturnFocus?.isConnected) drawerReturnFocus.focus();
  };
  if (immediate || reducedMotion.matches) finish();
  else drawerCloseTimer = window.setTimeout(finish, 220);
}

function openUnlock(id, trigger) {
  const entry = entriesById.get(id);
  if (!entry || !isLocked(entry) || !lockHash) return;
  unlockReturnFocus = trigger;
  unlockPassword.value = "";
  unlockError.hidden = true;
  unlockOverlay.hidden = false;
  document.body.classList.add("is-modal-open");
  requestAnimationFrame(() => unlockPassword.focus());
}

function closeUnlock({ restoreFocus = true } = {}) {
  if (unlockOverlay.hidden) return;
  unlockOverlay.hidden = true;
  unlockPassword.value = "";
  if (reader.hidden && imageOverlay.hidden && directoryDrawer.hidden) document.body.classList.remove("is-modal-open");
  if (restoreFocus && unlockReturnFocus?.isConnected) unlockReturnFocus.focus();
}

function readUnlockState() {
  try {
    unlocked = Boolean(lockHash) && localStorage.getItem(UNLOCK_STORAGE_KEY) === lockHash;
  } catch {
    unlocked = false;
  }
}

function refreshUnlockedContent() {
  if (!loaded) return;
  if (activeReaderId && isLocked(entriesById.get(activeReaderId))) closeReader();
  renderDirectory();
  renderContent();
}

export function clearSSUnlock() {
  unlocked = false;
  let persisted = true;
  try {
    localStorage.removeItem(UNLOCK_STORAGE_KEY);
  } catch {
    persisted = false;
  }
  closeUnlock({ restoreFocus: false });
  refreshUnlockedContent();
  return { persisted };
}

async function passwordDigest(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function clearCardFade() {
  content.querySelectorAll(".ss-card").forEach(card => {
    card.style.removeProperty("opacity");
    card.style.removeProperty("pointer-events");
    card.style.removeProperty("will-change");
    delete card.dataset.fadeOpacity;
  });
}

function updateCardFade() {
  if (!mobileQuery.matches || !isSSRoute()) {
    clearCardFade();
    return;
  }
  const boundary = topbar.getBoundingClientRect().bottom;
  content.querySelectorAll(".ss-card").forEach(card => {
    const distance = card.getBoundingClientRect().bottom - boundary;
    const opacity = Math.max(0, Math.min(1, distance / 48));
    const value = opacity.toFixed(3);
    if (card.dataset.fadeOpacity === value) return;
    card.dataset.fadeOpacity = value;
    card.style.opacity = value;
    card.style.pointerEvents = opacity === 0 ? "none" : "";
    card.style.willChange = opacity > 0 && opacity < 1 ? "opacity" : "";
  });
}

function scheduleCardFade() {
  if (cardFadeFrame) return;
  cardFadeFrame = requestAnimationFrame(() => {
    cardFadeFrame = 0;
    updateCardFade();
  });
}

function showLoading() {
  content.innerHTML = '<div class="state-panel" role="status"><span class="loading-flower" aria-hidden="true"></span><p>正在整理留言与短篇内容…</p></div>';
}

function showError() {
  content.innerHTML = '<div class="state-panel" role="alert"><h2>内容加载失败，请刷新重试</h2><p>请检查网络连接，或稍后再来一次。</p><button id="ss-retry" class="btn" type="button">重新加载</button></div>';
}

function updateOverflows() {
  if (!loaded) return;
  content.querySelectorAll("[data-ss-entry]").forEach(card => {
    const id = card.dataset.ssEntry;
    const entry = entriesById.get(id);
    if (isLocked(entry)) {
      card.classList.remove("has-overflow");
      card.querySelector("[data-ss-expand]").hidden = true;
      return;
    }
    let overflow = expanded.has(id) && !mobileQuery.matches;
    if (!overflow && mobileQuery.matches && card.dataset.mode === "full") {
      overflow = [...card.querySelectorAll(".ss-full-pane")].some(pane => pane.scrollHeight > pane.clientHeight + 2);
    } else if (!overflow && mobileQuery.matches) {
      const body = card.querySelector(".ss-card__body");
      overflow = body.scrollHeight > body.clientHeight + 2;
    } else if (!overflow) {
      overflow = [...card.querySelectorAll(".ss-card__scroll")].some(scroll => scroll.scrollHeight > scroll.clientHeight + 2);
    }
    card.classList.toggle("has-overflow", overflow);
    const button = card.querySelector("[data-ss-expand]");
    button.hidden = !overflow;
  });
}

function expandDesktopCard(id) {
  const entry = document.getElementById(entryDomId(id));
  const card = entry?.querySelector(".ss-card");
  if (!entry || !card) return;
  card.style.removeProperty("margin-top");
  expanded.add(id);
  card.classList.add("is-expanded");
  card.querySelectorAll(".ss-card__scroll").forEach(scroll => { scroll.scrollTop = 0; });
  card.querySelector("[data-ss-expand]").textContent = "收起全文";
  updateOverflows();
}

function collapseDesktopCard(id) {
  const entry = document.getElementById(entryDomId(id));
  const card = entry?.querySelector(".ss-card");
  const body = card?.querySelector(".ss-card__body");
  if (!entry || !card || !body) return;
  const button = card.querySelector("[data-ss-expand]");
  const startHeight = card.getBoundingClientRect().height;
  const startWidth = card.getBoundingClientRect().width;
  const startBodyHeight = body.getBoundingClientRect().height;
  card.style.height = `${startHeight}px`;
  card.style.overflow = "hidden";
  const measurement = card.cloneNode(true);
  measurement.classList.remove("is-expanded");
  measurement.style.position = "absolute";
  measurement.style.visibility = "hidden";
  measurement.style.pointerEvents = "none";
  measurement.style.width = `${startWidth}px`;
  measurement.style.height = "auto";
  measurement.style.marginTop = "0px";
  measurement.setAttribute("aria-hidden", "true");
  entry.append(measurement);
  const endHeight = measurement.getBoundingClientRect().height;
  const endBodyHeight = measurement.querySelector(".ss-card__body").getBoundingClientRect().height;
  measurement.remove();
  expanded.delete(id);
  button.textContent = "展开全文";
  if (endHeight >= startHeight) {
    card.classList.remove("is-expanded");
    card.style.removeProperty("height");
    card.style.removeProperty("overflow");
    updateOverflows();
    return;
  }

  const distance = startHeight - endHeight;
  const bodyDistance = Math.max(0, startBodyHeight - endBodyHeight);
  const scrolls = [...card.querySelectorAll(".ss-card__scroll")];
  const root = document.documentElement;
  const previousBehavior = root.style.scrollBehavior;
  const previousAnchor = root.style.overflowAnchor;
  root.style.scrollBehavior = "auto";
  root.style.overflowAnchor = "none";
  body.style.height = `${startBodyHeight}px`;
  body.style.overflow = "hidden";
  scrolls.forEach(scroll => {
    scroll.style.height = "100%";
    scroll.style.maxHeight = "none";
    scroll.style.overflowY = "auto";
  });
  button.style.pointerEvents = "none";
  let previousHeight = startHeight;
  const applyProgress = eased => {
    const height = startHeight - distance * eased;
    card.style.height = `${height}px`;
    body.style.height = `${startBodyHeight - bodyDistance * eased}px`;
    scrolls.forEach(scroll => { scroll.scrollTop = scroll.scrollHeight; });
    const delta = previousHeight - height;
    if (delta > 0) window.scrollTo({ top: window.scrollY - delta, behavior: "auto" });
    previousHeight = height;
  };
  const finish = () => {
    card.classList.remove("is-expanded");
    card.style.removeProperty("height");
    card.style.removeProperty("overflow");
    card.style.removeProperty("margin-top");
    body.style.removeProperty("height");
    body.style.removeProperty("overflow");
    scrolls.forEach(scroll => {
      scroll.style.removeProperty("height");
      scroll.style.removeProperty("max-height");
      scroll.style.removeProperty("overflow-y");
      scroll.scrollTop = scroll.scrollHeight;
    });
    root.style.scrollBehavior = previousBehavior;
    root.style.overflowAnchor = previousAnchor;
    button.style.removeProperty("pointer-events");
    updateOverflows();
  };
  if (reducedMotion.matches) {
    applyProgress(1);
    finish();
    return;
  }

  const startedAt = performance.now();
  const duration = 220;
  function frame(now) {
    const progress = Math.min(1, (now - startedAt) / duration);
    applyProgress(1 - Math.pow(1 - progress, 3));
    if (progress < 1) requestAnimationFrame(frame);
    else finish();
  }
  requestAnimationFrame(frame);
}

function updateCard(id, { preservePosition = true } = {}) {
  const card = document.getElementById(entryDomId(id));
  const entry = entriesById.get(id);
  if (!card || !entry) return;
  const previousTop = card.getBoundingClientRect().top;
  const scrollTops = [...card.querySelectorAll(".ss-card__scroll")].map(scroll => scroll.scrollTop);
  card.outerHTML = renderEntry(entry);
  const nextCard = document.getElementById(entryDomId(id));
  nextCard.querySelectorAll(".ss-card__scroll").forEach((scroll, index) => { scroll.scrollTop = scrollTops[index] || 0; });
  if (preservePosition) {
    const nextTop = nextCard.getBoundingClientRect().top;
    if (Math.abs(nextTop - previousTop) > 1) window.scrollTo({ top: window.scrollY + nextTop - previousTop, behavior: "auto" });
  }
  updateCardFade();
  requestAnimationFrame(updateOverflows);
}

function toggleMode(id) {
  const entry = entriesById.get(id);
  if (!entry || isLocked(entry)) return;
  const nextMode = (modes.get(id) || "paired") === "paired" ? "full" : "paired";
  modes.set(id, nextMode);
  updateCard(id);
  if (activeReaderId === id) renderReader(id, nextMode);
}

function fitImageDialog() {
  if (mobileQuery.matches || !imageElement?.naturalWidth) {
    imageDialog.style.removeProperty("width");
    return;
  }
  const headerHeight = imageDialog.querySelector("header").offsetHeight;
  const availableWidth = Math.min(1080, window.innerWidth - 48);
  const availableHeight = window.innerHeight - headerHeight - 32;
  const ratio = imageElement.naturalWidth / imageElement.naturalHeight;
  const width = Math.min(imageElement.naturalWidth, availableWidth, availableHeight * ratio);
  imageDialog.style.width = `${Math.max(1, Math.round(width))}px`;
}

function openImage(id, trigger) {
  const entry = entriesById.get(id);
  if (!entry?.image) return;
  imageReturnFocus = trigger;
  imageTitle.textContent = entry.title;
  imageBody.innerHTML = renderImage({
    src: entry.image,
    imageMeta: entry.imageMeta,
    alt: `${entry.title}制品图片`,
    className: "",
    width: 1600,
    height: 1200,
    loading: "eager",
    usage: "detail",
    sizes: "(min-width: 1080px) 1048px, 100vw",
    fetchpriority: "high"
  });
  imageElement = imageBody.querySelector("img");
  imageElement.id = "ss-image";
  imageElement.addEventListener("load", fitImageDialog, { once: true });
  bindImageFallbacks(imageBody);
  imageOverlay.hidden = false;
  if (imageElement.complete) fitImageDialog();
  document.body.classList.add("is-modal-open");
  requestAnimationFrame(() => document.querySelector("#ss-image-close").focus());
}

function closeImage() {
  if (imageOverlay.hidden) return;
  imageOverlay.hidden = true;
  imageBody.replaceChildren();
  imageDialog.style.removeProperty("width");
  imageElement = null;
  if (reader.hidden) document.body.classList.remove("is-modal-open");
  imageReturnFocus?.focus();
}

function renderReader(id, mode = modes.get(id) || "paired") {
  const entry = entriesById.get(id);
  if (!entry) return;
  const scrollTops = [...readerBody.querySelectorAll(".ss-reader__scroll")].map(scroll => scroll.scrollTop);
  readerTitle.textContent = entry.title;
  readerSource.textContent = `来源：${entry.source || "未标注来源"}`;
  readerMode.innerHTML = modeIcon(mode);
  readerMode.setAttribute("aria-label", modeLabel(mode));
  readerMode.title = modeLabel(mode);
  readerBody.dataset.mode = mode;
  readerBody.innerHTML = mode === "paired"
    ? `<div class="ss-reader__scroll ss-pairs">${renderPairs(entry)}</div>`
    : `<div class="ss-reader__full">${renderFull(entry, true)}</div>`;
  readerBody.querySelectorAll(".ss-reader__scroll").forEach((scroll, index) => { scroll.scrollTop = scrollTops[index] || 0; });
}

function openReader(id, trigger) {
  if (!mobileQuery.matches || !entriesById.has(id) || isLocked(entriesById.get(id))) return;
  readerReturnFocus = trigger || document.querySelector(`[data-ss-expand="${id}"]`);
  activeReaderId = id;
  renderReader(id);
  reader.hidden = false;
  document.body.classList.add("is-modal-open", "is-ss-reader-open");
  requestAnimationFrame(() => document.querySelector("#ss-reader-close").focus());
}

function closeReader() {
  if (reader.hidden) return;
  reader.hidden = true;
  activeReaderId = "";
  document.body.classList.remove("is-modal-open", "is-ss-reader-open");
  readerReturnFocus?.focus();
}

function trapFocus(event, container) {
  const focusable = [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(element => element.getClientRects().length > 0);
  if (!focusable.length) {
    event.preventDefault();
    container.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

async function loadSS({ force = false } = {}) {
  if (loaded && !force) return true;
  if (loadingPromise && !force) return loadingPromise;
  showLoading();
  loadingPromise = Promise.all([
    fetch("./data/ss.json", { cache: "no-cache" }).then(response => {
      if (!response.ok) throw new Error(`SS: ${response.status}`);
      return response.json();
    }),
    fetchImageManifest()
  ])
    .then(([data, imageManifest]) => {
      lockHash = String(data.lock?.passwordHash || "").trim().toLowerCase();
      readUnlockState();
      const sourceEntries = Array.isArray(data.entries)
        ? data.entries
        : (Array.isArray(data.sections) ? data.sections : []).flatMap(section => Array.isArray(section.entries) ? section.entries : []);
      entries = sourceEntries.map(entry => ({
        ...entry,
        id: String(entry.id || ""),
        imageMeta: imageManifest[String(entry.image || "").replace(/^\.\//, "").replaceAll("\\", "/")] || null,
        segments: (Array.isArray(entry.segments) ? entry.segments : []).filter(segment => segment.ja || segment.zh)
      })).filter(entry => entry.id && entry.segments.length);
      entries.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      entriesById.clear();
      entries.forEach(entry => entriesById.set(entry.id, entry));
      renderDirectory();
      renderContent();
      loaded = true;
      return true;
    })
    .catch(error => {
      console.error("SS 内容加载失败", error);
      showError();
      return false;
    })
    .finally(() => { loadingPromise = null; });
  return loadingPromise;
}

function locateEntry(entryId) {
  setActiveEntry(entryId);
  requestAnimationFrame(() => {
    document.getElementById(entryDomId(entryId))?.scrollIntoView({ block: "start", behavior: "auto" });
  });
}

function handleDeepLink() {
  const { params } = routeParts();
  const entryId = params.get("entry") || "";
  if (!entryId) {
    lastTarget = "";
    scheduleActiveEntry();
    return;
  }
  if (entryId === lastTarget || !entriesById.has(entryId)) return;
  lastTarget = entryId;
  locateEntry(entryId);
}

export function updateSSRoute() {
  const active = isSSRoute();
  view.hidden = !active;
  document.querySelector(".series-section").hidden = active;
  document.querySelector(".filter-section").hidden = active;
  document.querySelector("#catalog").hidden = active;
  scheduleCardFade();
  scheduleMobileDirectory();
  if (!active) {
    lastTarget = "";
    closeDirectoryDrawer({ restoreFocus: false, immediate: true });
    closeUnlock({ restoreFocus: false });
    closeReader();
    closeImage();
    return Promise.resolve(true);
  }
  return loadSS().then(ok => {
    if (ok && isSSRoute()) handleDeepLink();
    return ok;
  });
}

async function fetchImageManifest() {
  try {
    const response = await fetch("./data/image-manifest.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(String(response.status));
    const manifest = await response.json();
    return manifest?.version === 1 && manifest.images ? manifest.images : {};
  } catch {
    return {};
  }
}

export function initialiseSS() {
  content.addEventListener("click", event => {
    if (event.target.closest("#ss-retry")) {
      loadSS({ force: true });
      return;
    }
    const unlockButton = event.target.closest("[data-ss-unlock]");
    if (unlockButton) {
      openUnlock(unlockButton.dataset.ssUnlock, unlockButton);
      return;
    }
    const modeButton = event.target.closest("[data-ss-mode]");
    if (modeButton) {
      toggleMode(modeButton.dataset.ssMode);
      return;
    }
    const imageButton = event.target.closest("[data-ss-image]");
    if (imageButton) {
      openImage(imageButton.dataset.ssImage, imageButton);
      return;
    }
    const expandButton = event.target.closest("[data-ss-expand]");
    if (expandButton) {
      const id = expandButton.dataset.ssExpand;
      if (mobileQuery.matches) openReader(id, expandButton);
      else {
        if (expanded.has(id)) collapseDesktopCard(id);
        else expandDesktopCard(id);
      }
      return;
    }
    const body = event.target.closest(".ss-card__body");
    if (body && mobileQuery.matches && !window.getSelection()?.toString()) {
      const card = body.closest("[data-ss-entry]");
      if (card.classList.contains("has-overflow")) openReader(card.dataset.ssEntry, card.querySelector("[data-ss-expand]"));
    }
  });
  const handleDirectoryClick = event => {
    const link = event.target.closest("[data-ss-directory]");
    if (!link) return;
    if (link.closest("#ss-directory-mobile-list")) closeDirectoryDrawer({ restoreFocus: false });
    if (routeParts().params.get("entry") === link.dataset.ssDirectory) {
      event.preventDefault();
      locateEntry(link.dataset.ssDirectory);
    }
  };
  directory.addEventListener("click", handleDirectoryClick);
  mobileDirectory.addEventListener("click", handleDirectoryClick);
  desktopDots.addEventListener("click", handleDirectoryClick);
  mobileDirectoryOpen.addEventListener("click", openDirectoryDrawer);
  directoryDrawerClose.addEventListener("click", () => closeDirectoryDrawer());
  directoryDrawer.querySelector("[data-ss-directory-close]").addEventListener("click", () => closeDirectoryDrawer());
  desktopDirectory.addEventListener("mouseenter", openDesktopDirectory);
  desktopDirectory.addEventListener("mouseleave", scheduleDesktopDirectoryClose);
  desktopDirectory.addEventListener("focusin", openDesktopDirectory);
  desktopDirectory.addEventListener("focusout", event => {
    if (!desktopDirectory.contains(event.relatedTarget)) scheduleDesktopDirectoryClose();
  });
  unlockCancel.addEventListener("click", () => closeUnlock());
  unlockOverlay.addEventListener("click", event => {
    if (event.target === unlockOverlay) closeUnlock();
  });
  unlockForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!lockHash) {
      unlockError.textContent = "阅读密码尚未配置。";
      unlockError.hidden = false;
      return;
    }
    const submit = unlockForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const digest = await passwordDigest(unlockPassword.value);
      if (digest !== lockHash) {
        unlockError.textContent = "密码不正确，请重新输入。";
        unlockError.hidden = false;
        unlockPassword.select();
        return;
      }
      unlocked = true;
      try {
        localStorage.setItem(UNLOCK_STORAGE_KEY, lockHash);
      } catch {
        console.warn("SS 解锁状态暂时无法保存");
      }
      closeUnlock({ restoreFocus: false });
      refreshUnlockedContent();
      const target = document.querySelector(`[data-ss-entry="${CSS.escape(unlockReturnFocus?.dataset.ssUnlock || "")}"] .ss-card`);
      target?.setAttribute("tabindex", "-1");
      target?.focus();
    } finally {
      submit.disabled = false;
    }
  });
  document.querySelector("#ss-reader-close").addEventListener("click", closeReader);
  readerMode.addEventListener("click", () => { if (activeReaderId) toggleMode(activeReaderId); });
  document.querySelector("#ss-image-close").addEventListener("click", closeImage);
  imageOverlay.addEventListener("click", event => { if (event.target === imageOverlay) closeImage(); });
  document.addEventListener("keydown", event => {
    if (!imageOverlay.hidden) {
      if (event.key === "Escape") { event.preventDefault(); closeImage(); }
      if (event.key === "Tab") trapFocus(event, imageDialog);
      return;
    }
    if (!unlockOverlay.hidden) {
      if (event.key === "Escape") { event.preventDefault(); closeUnlock(); }
      if (event.key === "Tab") trapFocus(event, unlockForm);
      return;
    }
    if (!directoryDrawer.hidden) {
      if (event.key === "Escape") { event.preventDefault(); closeDirectoryDrawer(); }
      if (event.key === "Tab") trapFocus(event, directoryDrawerPanel);
      return;
    }
    if (!reader.hidden) {
      if (event.key === "Escape") { event.preventDefault(); closeReader(); }
      if (event.key === "Tab") trapFocus(event, reader.querySelector(".ss-reader__dialog"));
      return;
    }
    if (event.key === "Escape" && desktopDirectory.classList.contains("is-directory-open")) {
      desktopDirectory.classList.remove("is-directory-open");
      if (desktopDirectory.contains(document.activeElement)) document.activeElement.blur();
    }
  });
  document.addEventListener("touchstart", event => {
    if (!mobileDirectoryQuery.matches || !isSSRoute() || event.touches.length !== 1) {
      directoryTouch = null;
      return;
    }
    const touch = event.touches[0];
    if (directoryDrawer.hidden && (touch.clientX > 24 || document.body.classList.contains("is-modal-open"))) {
      directoryTouch = null;
      return;
    }
    if (!directoryDrawer.hidden && !directoryDrawerPanel.contains(event.target)) {
      directoryTouch = null;
      return;
    }
    directoryTouch = { x: touch.clientX, y: touch.clientY, drawerOpen: !directoryDrawer.hidden };
  }, { passive: true });
  document.addEventListener("touchend", event => {
    const gesture = directoryTouch;
    directoryTouch = null;
    if (!gesture) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - gesture.x;
    const dy = touch.clientY - gesture.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (gesture.drawerOpen && dx < 0) closeDirectoryDrawer();
    else if (!gesture.drawerOpen && dx >= 60) openDirectoryDrawer();
  }, { passive: true });
  mobileQuery.addEventListener("change", () => {
    if (!mobileQuery.matches) closeReader();
    content.querySelectorAll("[data-ss-entry]").forEach(card => updateCard(card.dataset.ssEntry, { preservePosition: false }));
    updateOverflows();
    scheduleCardFade();
  });
  mobileDirectoryQuery.addEventListener("change", () => {
    closeDirectoryDrawer({ restoreFocus: false, immediate: true });
    scheduleActiveEntry();
    scheduleMobileDirectory();
  });
  window.addEventListener("scroll", () => {
    scheduleActiveEntry();
    scheduleCardFade();
    scheduleMobileDirectory();
  }, { passive: true });
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      updateOverflows();
      scheduleActiveEntry();
      scheduleCardFade();
      scheduleMobileDirectory();
      fitImageDialog();
    }, 120);
  });
  window.addEventListener("storage", event => {
    if (event.key !== UNLOCK_STORAGE_KEY) return;
    unlocked = Boolean(lockHash) && event.newValue === lockHash;
    refreshUnlockedContent();
  });
}
