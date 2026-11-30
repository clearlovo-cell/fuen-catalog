import { bindImageFallbacks, escapeHtml, imgUrl } from "./render.js";

const mobileQuery = window.matchMedia("(max-width: 767px)");
const view = document.querySelector("#ss-view");
const content = document.querySelector("#ss-content");
const directory = document.querySelector("#ss-directory-list");
const mobileDirectory = document.querySelector("#ss-directory-mobile-list");
const mobileDirectoryDetails = document.querySelector("#ss-directory-mobile");
const reader = document.querySelector("#ss-reader");
const readerBody = document.querySelector("#ss-reader-body");
const readerTitle = document.querySelector("#ss-reader-title");
const readerSource = document.querySelector("#ss-reader-source");
const readerMode = document.querySelector("#ss-reader-mode");
const imageOverlay = document.querySelector("#ss-image-overlay");
const imageDialog = imageOverlay.querySelector(".ss-image-dialog");
const imageElement = document.querySelector("#ss-image");
const imageTitle = document.querySelector("#ss-image-title");
const modes = new Map();
const expanded = new Set();
const entriesById = new Map();
let sections = [];
let loadingPromise = null;
let loaded = false;
let activeReaderId = "";
let readerReturnFocus = null;
let imageReturnFocus = null;
let lastTarget = "";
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
  return routeParts().path === "catalog/ss";
}

function entryDomId(id) {
  return `ss-entry-${id}`;
}

function sectionDomId(slug) {
  return `ss-section-${slug}`;
}

function modeIcon(mode) {
  const icon = mode === "paired"
    ? '<path d="M4 5h16M4 5v3m16-3v3M4 12h16M4 19h16M4 16v3m16-3v3"/>'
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
  return `<section class="${paneClass} ss-full-pane"><h3>日文原文</h3><div class="ss-full-text">${renderLanguage(entry, "ja")}</div></section>
    <section class="${paneClass} ss-full-pane"><h3>中文翻译</h3><div class="ss-full-text">${renderLanguage(entry, "zh")}</div></section>`;
}

function renderCardBody(entry, mode) {
  if (mode === "full") return `<div class="ss-card__body ss-card__body--full">${renderFull(entry)}</div>`;
  return `<div class="ss-card__body ss-card__body--paired"><div class="ss-card__scroll ss-pairs">${renderPairs(entry)}</div></div>`;
}

function renderEntry(entry) {
  const mode = modes.get(entry.id) || "paired";
  const isExpanded = expanded.has(entry.id) && !mobileQuery.matches;
  const hasImage = Boolean(String(entry.image || "").trim());
  return `<article id="${entryDomId(entry.id)}" class="ss-card${isExpanded ? " is-expanded" : ""}" data-ss-entry="${escapeHtml(entry.id)}" data-mode="${mode}">
    <header class="ss-card__header">
      <h3>${text(entry.title)}</h3>
      <div class="ss-card__actions">
        <button class="ss-action" type="button" data-ss-image="${escapeHtml(entry.id)}"${hasImage ? "" : " disabled"}>图片</button>
        ${renderModeButton(entry.id, mode)}
      </div>
    </header>
    <p class="ss-card__source">来源：<span>${text(entry.source || "未标注来源")}</span></p>
    ${renderCardBody(entry, mode)}
    <div class="ss-card__footer">
      <span class="ss-card__ellipsis" aria-hidden="true">……</span>
      <button class="ss-card__expand" type="button" data-ss-expand="${escapeHtml(entry.id)}" hidden>${isExpanded ? "收起全文" : "展开全文"}</button>
    </div>
  </article>`;
}

function directoryLink(section) {
  return `<a href="#/catalog/ss?section=${encodeURIComponent(section.slug)}" data-ss-section-link="${escapeHtml(section.slug)}">${text(section.title)}</a>`;
}

function renderDirectory() {
  const html = sections.map(section => directoryLink(section)).join("");
  directory.innerHTML = html;
  mobileDirectory.innerHTML = html;
}

function renderContent() {
  content.innerHTML = sections.map(section => `<section id="${sectionDomId(section.slug)}" class="ss-section" data-ss-section="${escapeHtml(section.slug)}">
    <h2 class="ss-section__title">${text(section.title)}</h2>
    <div class="ss-section__entries">${section.entries.map(renderEntry).join("")}</div>
  </section>`).join("");
  requestAnimationFrame(updateOverflows);
}

function showLoading() {
  content.innerHTML = '<div class="state-panel" role="status"><span class="loading-flower" aria-hidden="true"></span><p>正在整理 SS 内容…</p></div>';
}

function showError() {
  content.innerHTML = '<div class="state-panel" role="alert"><h2>内容加载失败，请刷新重试</h2><p>请检查网络连接，或稍后再来一次。</p><button id="ss-retry" class="btn" type="button">重新加载</button></div>';
}

function updateOverflows() {
  if (!loaded) return;
  content.querySelectorAll("[data-ss-entry]").forEach(card => {
    const id = card.dataset.ssEntry;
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
    card.querySelector(".ss-card__ellipsis").hidden = !overflow || card.classList.contains("is-expanded");
  });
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
  requestAnimationFrame(updateOverflows);
}

function toggleMode(id) {
  const entry = entriesById.get(id);
  if (!entry) return;
  const nextMode = (modes.get(id) || "paired") === "paired" ? "full" : "paired";
  modes.set(id, nextMode);
  updateCard(id);
  if (activeReaderId === id) renderReader(id, nextMode);
}

function openImage(id, trigger) {
  const entry = entriesById.get(id);
  if (!entry?.image) return;
  imageReturnFocus = trigger;
  imageTitle.textContent = entry.title;
  imageElement.alt = `${entry.title}制品图片`;
  imageElement.src = imgUrl(entry.image, 1600, undefined, "contain");
  bindImageFallbacks(imageOverlay);
  imageOverlay.hidden = false;
  document.body.classList.add("is-modal-open");
  requestAnimationFrame(() => document.querySelector("#ss-image-close").focus());
}

function closeImage() {
  if (imageOverlay.hidden) return;
  imageOverlay.hidden = true;
  imageElement.removeAttribute("src");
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
  if (!mobileQuery.matches || !entriesById.has(id)) return;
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
  const focusable = [...container.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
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
  loadingPromise = fetch(`./data/ss.json?_=${Date.now()}`, { cache: "no-cache" })
    .then(response => {
      if (!response.ok) throw new Error(`SS: ${response.status}`);
      return response.json();
    })
    .then(data => {
      sections = (Array.isArray(data.sections) ? data.sections : []).map(section => ({
        ...section,
        slug: String(section.slug || ""),
        entries: (Array.isArray(section.entries) ? section.entries : []).map(entry => ({
          ...entry,
          id: String(entry.id || ""),
          segments: (Array.isArray(entry.segments) ? entry.segments : []).filter(segment => segment.ja || segment.zh)
        }))
      })).filter(section => section.slug && section.entries.length);
      sections.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      sections.forEach(section => section.entries.sort((a, b) => Number(a.order || 0) - Number(b.order || 0)));
      entriesById.clear();
      sections.forEach(section => section.entries.forEach(entry => entriesById.set(entry.id, entry)));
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

function handleDeepLink() {
  const { params } = routeParts();
  const sectionSlug = params.get("section") || "";
  const entryId = params.get("entry") || "";
  const targetKey = `${sectionSlug}/${entryId}`;
  if (!targetKey.replace("/", "")) {
    lastTarget = "";
    return;
  }
  if (targetKey === lastTarget) return;
  lastTarget = targetKey;
  if (entryId && entriesById.has(entryId)) {
    if (mobileQuery.matches) {
      openReader(entryId, document.querySelector(`[data-ss-expand="${entryId}"]`));
      return;
    }
    expanded.add(entryId);
    updateCard(entryId, { preservePosition: false });
    requestAnimationFrame(() => document.getElementById(entryDomId(entryId))?.scrollIntoView({ block: "start", behavior: "auto" }));
    return;
  }
  const target = document.getElementById(sectionDomId(sectionSlug));
  if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start", behavior: "auto" }));
}

export function updateSSRoute() {
  const active = isSSRoute();
  view.hidden = !active;
  document.querySelector(".series-section").hidden = active;
  document.querySelector(".filter-section").hidden = active;
  document.querySelector("#catalog").hidden = active;
  document.body.dataset.homeTab = active ? "ss" : "atlas";
  document.querySelectorAll("[data-home-tab]").forEach(link => {
    const selected = link.dataset.homeTab === (active ? "ss" : "atlas");
    if (selected && stateRouteIsCatalog()) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (!active) {
    lastTarget = "";
    closeReader();
    return;
  }
  loadSS().then(ok => { if (ok && isSSRoute()) handleDeepLink(); });
}

function stateRouteIsCatalog() {
  return document.body.dataset.route === "catalog";
}

export function initialiseSS() {
  content.addEventListener("click", event => {
    if (event.target.closest("#ss-retry")) {
      loadSS({ force: true });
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
        if (expanded.has(id)) expanded.delete(id);
        else expanded.add(id);
        updateCard(id);
      }
      return;
    }
    const body = event.target.closest(".ss-card__body");
    if (body && mobileQuery.matches && !window.getSelection()?.toString()) {
      const card = body.closest("[data-ss-entry]");
      if (card.classList.contains("has-overflow")) openReader(card.dataset.ssEntry, card.querySelector("[data-ss-expand]"));
    }
  });
  mobileDirectory.addEventListener("click", event => {
    if (event.target.closest("a")) mobileDirectoryDetails.open = false;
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
    if (reader.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); closeReader(); }
    if (event.key === "Tab") trapFocus(event, reader.querySelector(".ss-reader__dialog"));
  });
  mobileQuery.addEventListener("change", () => {
    if (!mobileQuery.matches) closeReader();
    content.querySelectorAll("[data-ss-entry]").forEach(card => updateCard(card.dataset.ssEntry, { preservePosition: false }));
    updateOverflows();
  });
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(updateOverflows, 120);
  });
}
