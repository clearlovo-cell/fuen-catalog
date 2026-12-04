import { filterGoods, splitMaterials, uniqueValues } from "./filter.js";
import { bindImageFallbacks, escapeHtml, formatAmount, renderCard, renderCardPrice, renderImage, renderModal, renderPriceEditors } from "./render.js";
import { hasItem, isStorageAvailable, subscribe, toggleItem } from "./storage.js";
import { getPriceRecord, removePriceRecord, savePriceRecord, subscribePrices } from "./prices.js";
import { prepareHomeArtwork } from "./home-hero.js";
import { beginRouteLoad, endRouteLoad } from "./page-loader.js";
import { initialiseSpecial, updateSpecial } from "./special.js";
import { getCollectionStats } from "./stats.js";
import { subscribeNickname } from "./nickname.js";
import { loadSettings } from "./settings.js";
import { loadNews } from "./news.js";
import { refreshMusic } from "./music.js";
import { refreshVoices } from "./menu-voice.js";
import { initialiseSS, isSSRoute, updateSSRoute } from "./ss.js";
import { registerImages, releaseImages, setImageLoaderActive } from "./image-loader.js";

const emptyFilters = () => ({ seriesId: "", type: "", platforms: [], event: "", year: "", release_type: "", search: "", materials: [], hasSize: false });
const ROUTES = {
  home: { title: "Home｜FUEN ATLAS", listTitle: "全部谷子", subtitle: "ALL GOODS" },
  ss: { title: "留言与短篇｜FUEN ATLAS" },
  collection: { kind: "owned", title: "Collection｜FUEN ATLAS", heading: "Collection", listTitle: "Collection", subtitle: "仓库", emptyTitle: "Collection 还是空的", emptyText: "打开图鉴，把已经拥有的谷子收进来吧。" },
  wishlist: { kind: "wishlist", title: "Wishlist｜FUEN ATLAS", heading: "Wishlist", listTitle: "Wishlist", subtitle: "心愿单", emptyTitle: "Wishlist 还是空的", emptyText: "打开图鉴，把想拥有的谷子加入心愿吧。" },
  special: { title: "Special｜FUEN ATLAS" },
  sound: { title: "Sound｜FUEN ATLAS" },
  news: { title: "News｜FUEN ATLAS" },
  help: { title: "Help｜FUEN ATLAS" }
};
const ROUTE_ALIASES = { title: "home", catalog: "home", "catalog/ss": "ss", warehouse: "collection", settings: "help" };
const COLLECTION_ROUTES = new Set(["home", "collection", "wishlist"]);
const GOODS_ROUTES = new Set(["home", "collection", "wishlist", "special"]);
const filterOrders = {
  type: ["吧唧", "立牌", "透卡", "色纸", "挂件", "相卡", "拍立得", "留言卡", "ID卡", "书签", "镭射票", "珠光卡", "杂志", "杯垫", "其他"],
  platforms: ["Otomate", "Joyoland", "StellaWorth", "Alice", "Ebten", "oioi", "Wondergoo", "Neowing", "Gamecity", "Trader", "Challe", "B's-log", "Coolb", "宝岛", "乐天", "Trangle Teezer", "Lovaroma", "其他"],
  event: ["本篇店特", "FD店特", "本篇繁中限定", "FD繁中限定", "夏市", "秋风", "冬市", "甜品趴", "OTP", "AGF", "亚洲限定", "联名", "其他"],
  materials: ["马口铁", "亚克力", "纸", "PET", "涤纶", "其他"]
};

function canonicalHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, ...queryParts] = raw.split("?");
  const alias = ROUTE_ALIASES[path] || path;
  const route = Object.hasOwn(ROUTES, alias) ? alias : "home";
  const query = queryParts.join("?");
  return `#/${route}${query ? `?${query}` : ""}`;
}

function routeFromHash() {
  return canonicalHash().slice(2).split("?")[0];
}

const state = {
  goods: [],
  goodsById: new Map(),
  series: [],
  route: "home",
  filtersByRoute: { home: emptyFilters(), collection: emptyFilters(), wishlist: emptyFilters() },
  filters: emptyFilters(),
  loaded: false,
  reverse: false
};
state.filters = state.filtersByRoute.home;

const $ = selector => document.querySelector(selector);
const els = {
  rail: $("#series-rail"), grid: $("#goods-grid"), result: $("#result-count"), catalogTitle: $("#catalog-title"), subtitle: $(".catalog__subtitle"),
  loading: $("#loading-state"), error: $("#error-state"), empty: $("#empty-state"), emptyTitle: $("#empty-title"),
  emptyDescription: $("#empty-description"), emptyReset: $("#empty-reset"), search: $("#search-input"), reset: $("#reset-filters"),
  panel: $("#filters-panel"), toggle: $("#filters-toggle"), toggleLabel: $("#filters-toggle-label"), filterCount: $("#filter-count"), moreFilters: $("#more-filters"), resetDivider: $("#reset-divider"),
  materialChips: $("#material-chips"), materialMore: $("#material-more"), materialField: $("#material-field"), sizeField: $("#size-field"),
  size: $("#filter-size"), overlay: $("#lightbox-overlay"), modal: $("#lightbox"), modalContent: $("#modal-content"), modalClose: $("#modal-close"),
  imageViewerOverlay: $("#goods-image-overlay"), imageViewerDialog: $("#goods-image-dialog"), imageViewerTitle: $("#goods-image-title"), imageViewerStage: $("#goods-image-stage"), imageViewerContent: $("#goods-image-content"),
  imageViewerClose: $("#goods-image-close"), imageViewerZoomOut: $("#goods-image-zoom-out"), imageViewerZoomIn: $("#goods-image-zoom-in"), imageViewerReset: $("#goods-image-reset"), imageViewerScale: $("#goods-image-scale"),
  orderToggle: $("#reverse-order"), fab: $("#back-to-top"), fabBottom: $("#go-to-bottom"),
  homeHero: $("#home-hero"), collectionHero: $("#collection-hero"),
  collectionTitle: $("#collection-title-text"), collectionSubtitle: $("#collection-subtitle"), collectionCount: $("#collection-count"), collectionTotal: $("#collection-total"),
  collectionAmount: $("#collection-amount"), collectionAmountLabel: $("#collection-amount-label"),
  collectionProgress: $("#collection-progress"), collectionProgressFill: $("#collection-progress-fill"), collectionPercent: $("#collection-percent"),
  collectionView: $("#collection-view"), specialView: $("#special-view"), soundView: $("#sound-view"), newsView: $("#news-view"), settingsView: $("#settings-view"),
  toast: $("#toast")
};
const desktopQuery = window.matchMedia("(min-width: 768px)");
const mobileModalQuery = window.matchMedia("(max-width: 767px)");
let lastFocusedElement = null;
let currentGoodsId = null;
let visibleGoodsIds = [];
let modalTimer;
let toastTimer;
let dataLoadPromise = null;

function sortByCustomOrder(values, order) {
  const rank = new Map(order.map((value, index) => [value, index]));
  return [...values].sort((a, b) => {
    const aIndex = rank.get(a) ?? order.length;
    const bIndex = rank.get(b) ?? order.length;
    if (aIndex !== bIndex) return aIndex - bIndex;
    return a.localeCompare(b, "zh-CN", { numeric: true });
  });
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

async function fetchImageManifest() {
  try {
    const manifest = await fetchJson("./data/image-manifest.json");
    if (manifest?.version !== 1 || !manifest.images || typeof manifest.images !== "object") throw new Error("图片清单格式不支持");
    return manifest.images;
  } catch (error) {
    console.warn("图片优化清单不可用，将使用原图：", error.message);
    return {};
  }
}

function imageMetaFor(manifest, src) {
  return manifest[String(src || "").replace(/^\.\//, "").replaceAll("\\", "/")] || null;
}

function dataList(data, key) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data[key])) return data[key];
  throw new Error(`${key} 数据格式不正确`);
}

async function fetchData() {
  els.loading.hidden = false;
  els.error.hidden = true;
  els.empty.hidden = true;
  els.grid.hidden = true;
  try {
    const [goodsData, seriesData, imageManifest] = await Promise.all([fetchJson("./data/goods.json"), fetchJson("./data/series.json"), fetchImageManifest()]);
    const goods = dataList(goodsData, "goods");
    const series = dataList(seriesData, "series");
    state.series = series.sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).map(item => ({ ...item, imageMeta: imageMetaFor(imageManifest, item.cover) }));
    const seriesMap = new Map(state.series.map(item => [item.slug, item.name]));
    state.goods = goods.map((item, index) => ({ ...item, id: item.id || `goods-${index}`, seriesName: seriesMap.get(item.series) || item.series, imageMeta: imageMetaFor(imageManifest, item.image) }));
    state.goodsById = new Map(state.goods.map(item => [String(item.id), item]));
    state.loaded = true;
    els.orderToggle.disabled = false;
    initialiseFilters();
    renderSeriesRail();
    updatePersonalUI();
    if (!isStorageAvailable()) showToast("浏览器未允许本地保存，请及时导出备份");
    return true;
  } catch (error) {
    console.error("图鉴数据加载失败", error);
    els.loading.hidden = true;
    els.error.hidden = false;
    els.grid.hidden = true;
    els.result.textContent = "暂时无法读取数据";
    return false;
  }
}

function loadData({ force = false } = {}) {
  if (state.loaded && !force) return Promise.resolve(true);
  if (!dataLoadPromise || force) {
    dataLoadPromise = fetchData().finally(() => { dataLoadPromise = null; });
  }
  return dataLoadPromise;
}

function fillSelect(key, values) {
  const select = document.querySelector(`[data-filter="${key}"]`);
  if (!select) return;
  const field = select.closest(".field");
  select.length = 1;
  field.hidden = values.length === 0;
  values.forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.append(option);
  });
}

function initialiseFilters() {
  fillSelect("type", sortByCustomOrder(uniqueValues(state.goods, "type"), filterOrders.type));
  fillSelect("platforms", sortByCustomOrder(uniqueValues(state.goods, "platforms"), filterOrders.platforms));
  fillSelect("year", uniqueValues(state.goods, "year").reverse());
  fillSelect("event", sortByCustomOrder(uniqueValues(state.goods, "event"), filterOrders.event));
  fillSelect("release_type", uniqueValues(state.goods, "release_type"));
  const materials = sortByCustomOrder([...new Set(state.goods.flatMap(item => splitMaterials(item.material)))], filterOrders.materials);
  els.materialField.hidden = materials.length === 0;
  els.materialChips.innerHTML = materials.map(material => `<button class="material-chip" type="button" data-material="${escapeHtml(material)}" aria-pressed="${state.filters.materials.includes(material)}">${escapeHtml(material)}</button>`).join("");
  els.sizeField.hidden = !state.goods.some(item => String(item.size || "").trim());
  syncFilterControls();
  updateMoreFiltersVisibility();
  requestAnimationFrame(updateMaterialMoreVisibility);
}

function renderSeriesRail() {
  const seriesCount = state.goods.reduce((map, item) => {
    const key = item.series || "";
    map.set(key, (map.get(key) || 0) + 1);
    return map;
  }, new Map());
  const renderItem = ({ slug, name, cover, imageMeta, note, index, count }) => {
    const pressed = state.filters.seriesId === slug;
    const eager = state.route === "home" && index >= 2 && index <= 6;
    const coverHtml = cover
      ? renderImage({ src: cover, imageMeta, alt: "", className: "rail__cover", width: 208, height: 208, usage: "rail", loading: eager ? "eager" : "lazy" })
      : `<span class="rail__cover rail__cover--all"><svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="16" cy="9" rx="4" ry="8"/><ellipse cx="16" cy="9" rx="4" ry="8" transform="rotate(72 16 16)"/><ellipse cx="16" cy="9" rx="4" ry="8" transform="rotate(144 16 16)"/><ellipse cx="16" cy="9" rx="4" ry="8" transform="rotate(216 16 16)"/><ellipse cx="16" cy="9" rx="4" ry="8" transform="rotate(288 16 16)"/></g></svg></span>`;
    return `<button class="rail__item" type="button" data-series="${escapeHtml(slug)}" aria-pressed="${pressed}" title="${escapeHtml(note || name)}">
    <span class="rail__tag" aria-hidden="true">当前</span>
    ${coverHtml}<span class="rail__title"><span class="rail__name">${escapeHtml(name)}</span><span class="rail__index" aria-hidden="true">${String(index).padStart(2, "0")}</span></span><span class="rail__count">已收录 ${count} 件</span></button>`;
  };
  const allButton = renderItem({ slug: "", name: "全部", cover: null, index: 1, count: state.goods.length });
  const items = state.series.map((series, index) => renderItem({
    slug: series.slug, name: series.name, cover: series.cover, imageMeta: series.imageMeta, note: series.note,
    index: index + 2, count: seriesCount.get(series.slug) || 0
  })).join("");
  els.rail.innerHTML = `<div class="rail__track">${allButton}${items}</div>`;
  bindImageFallbacks(els.rail);
  registerImages(els.rail);
}

function baseGoodsForRoute() {
  const kind = ROUTES[state.route].kind;
  return kind ? state.goods.filter(item => hasItem(kind, item.id)) : state.goods;
}

function cardOptions(item) {
  const kind = ROUTES[state.route].kind;
  return {
    showPersonal: state.route === "home",
    owned: hasItem("owned", item.id),
    wishlist: hasItem("wishlist", item.id),
    showPrice: Boolean(kind),
    priceRecord: kind ? getPriceRecord(kind, item.id) : null
  };
}
function applyFilters() {
  if (!state.loaded) return;
  const baseGoods = baseGoodsForRoute();
  const filtered = filterGoods(baseGoods, state.filters);
  const orderedGoods = state.reverse ? [...filtered].reverse() : filtered;
  els.loading.hidden = true;
  els.error.hidden = true;
  els.grid.hidden = filtered.length === 0;
  els.empty.hidden = filtered.length !== 0;
  els.grid.innerHTML = orderedGoods.map(item => renderCard(item, cardOptions(item))).join("");
  bindImageFallbacks(els.grid);
  registerImages(els.grid);
  visibleGoodsIds = orderedGoods.map(item => String(item.id));
  updateModalNav();

  const seriesSelected = state.series.find(item => item.slug === state.filters.seriesId);
  els.catalogTitle.textContent = seriesSelected ? seriesSelected.name : (state.route === "home" ? "图鉴目录" : ROUTES[state.route].listTitle);
  els.subtitle.textContent = ROUTES[state.route].subtitle || "ALL GOODS";
  els.subtitle.hidden = state.route === "home" && activeFilterCount() > 0;
  els.result.textContent = `找到 ${filtered.length} 件谷子${state.reverse ? " · 已逆序" : ""}`;

  const route = ROUTES[state.route];
  const personalEmpty = route.kind && baseGoods.length === 0;
  els.emptyTitle.textContent = personalEmpty ? route.emptyTitle : "没有找到符合条件的谷子";
  els.emptyDescription.textContent = personalEmpty ? route.emptyText : "试着减少一个筛选条件，或换个关键词吧。";
  els.emptyReset.textContent = personalEmpty ? "去图鉴看看" : "查看全部谷子";
  updateFilterIndicators();
  requestAnimationFrame(updateScrollButtons);
}

function activeFilterCount() {
  const f = state.filters;
  return [f.seriesId, f.type, f.event, f.year, f.release_type, f.hasSize].filter(Boolean).length + f.platforms.length + f.materials.length;
}

function updateFilterIndicators() {
  const count = activeFilterCount();
  const expanded = els.toggle.getAttribute("aria-expanded") === "true";
  els.toggleLabel.textContent = expanded ? `收起筛选${count ? `（${count}）` : ""}` : "筛选";
  els.filterCount.hidden = expanded || count === 0;
  els.filterCount.textContent = String(count);
  els.reset.hidden = count === 0;
  els.resetDivider.hidden = count === 0;
}

function setFilters(patch) {
  state.filters = { ...state.filters, ...patch };
  state.filtersByRoute[state.route] = state.filters;
}

function syncFilterControls() {
  els.search.value = state.filters.search;
  els.size.checked = state.filters.hasSize;
  document.querySelectorAll("[data-filter]").forEach(select => {
    const key = select.dataset.filter;
    select.value = key === "platforms" ? (state.filters.platforms[0] || "") : state.filters[key];
  });
  els.materialChips.querySelectorAll("[data-material]").forEach(chip => {
    chip.setAttribute("aria-pressed", String(state.filters.materials.includes(chip.dataset.material)));
  });
}

function resetFilters() {
  const search = state.filters.search;
  state.filters = { ...emptyFilters(), search };
  state.filtersByRoute[state.route] = state.filters;
  syncFilterControls();
  renderSeriesRail();
  applyFilters();
}

function updateStats() {
  const stats = getCollectionStats(state.goods);
  updateAmountStat(stats);
  const kind = ROUTES[state.route].kind;
  if (!kind) return;
  const count = kind === "owned" ? stats.owned : stats.wishlist;
  const percent = kind === "owned" ? stats.ownedPercent : stats.wishlistPercent;
  els.collectionCount.textContent = String(count);
  els.collectionTotal.textContent = state.loaded ? String(stats.total) : "—";
  els.collectionPercent.textContent = `${percent}%`;
  els.collectionProgressFill.style.width = `${percent}%`;
  els.collectionProgress.setAttribute("aria-valuenow", String(percent));
  els.collectionProgress.setAttribute("aria-valuetext", `${count}／${stats.total} 件，${percent}%`);
}

function updateAmountStat(stats = getCollectionStats(state.goods)) {
  const kind = ROUTES[state.route].kind;
  if (!kind) return;
  els.collectionAmountLabel.textContent = kind === "owned" ? "总金额" : "总预算";
  els.collectionAmount.textContent = formatAmount(kind === "owned" ? stats.ownedAmount : stats.wishlistAmount);
}

function updateModalActions() {
  if (!currentGoodsId || els.overlay.hidden) return;
  const personal = { owned: hasItem("owned", currentGoodsId), wishlist: hasItem("wishlist", currentGoodsId) };
  els.modalContent.querySelectorAll("[data-personal-action]").forEach(button => {
    const kind = button.dataset.personalAction;
    const active = personal[kind];    const owned = kind === "owned";
    button.setAttribute("aria-pressed", String(active));
    button.querySelector("span").textContent = active ? (owned ? "collected" : "wished") : (owned ? "collect" : "wish");
  });
  const priceRecords = { owned: getPriceRecord("owned", currentGoodsId), wishlist: getPriceRecord("wishlist", currentGoodsId) };
  const editors = els.modalContent.querySelector(".price-editors");
  if (editors) editors.innerHTML = renderPriceEditors(personal, priceRecords);
}

function updatePersonalUI() {
  updateStats();
  if (COLLECTION_ROUTES.has(state.route)) applyFilters();
  updateSpecial(state.goods);
  updateModalActions();
}

function updatePriceUI(detail = { kind: "", id: "" }) {
  updateAmountStat();
  updateSpecial(state.goods);
  const routeKind = ROUTES[state.route].kind;
  if (routeKind && (!detail.kind || detail.kind === routeKind)) {
    els.grid.querySelectorAll("[data-goods-id]").forEach(card => {
      if (detail.id && card.dataset.goodsId !== String(detail.id)) return;
      const price = card.querySelector("[data-card-price]");
      if (!price) return;
      const html = renderCardPrice(getPriceRecord(routeKind, card.dataset.goodsId));
      price.innerHTML = html;
      price.hidden = !html;
    });
  }

  if (!currentGoodsId || els.overlay.hidden || (detail.id && detail.id !== currentGoodsId)) return;
  ["owned", "wishlist"].forEach(kind => {
    if (detail.kind && detail.kind !== kind) return;
    const record = getPriceRecord(kind, currentGoodsId);
    const priceInput = els.modalContent.querySelector(`[data-price-kind="${kind}"][data-price-field="price"]`);
    const qtyInput = els.modalContent.querySelector(`[data-price-kind="${kind}"][data-price-field="qty"]`);
    // 跨标签页同步不打断当前正在编辑的输入框。
    if (priceInput && document.activeElement !== priceInput) priceInput.value = record?.price ?? "";
    if (qtyInput && document.activeElement !== qtyInput) qtyInput.value = String(record?.qty || 1);
  });
}

async function updateRoute({ initial = false } = {}) {
  const canonical = canonicalHash();
  if (location.hash !== canonical) history.replaceState(null, "", canonical);
  const nextRoute = routeFromHash();

  if (!initial && nextRoute === state.route) {
    if (nextRoute === "ss") await updateSSRoute();
    if (!location.hash.includes("?")) window.scrollTo({ top: 0, behavior: "auto" });
    return;
  }

  closeModal();
  const loadToken = beginRouteLoad();
  state.route = nextRoute;
  state.filters = state.filtersByRoute[state.route] || state.filtersByRoute.home;
  const route = ROUTES[state.route];
  const isCollectionRoute = COLLECTION_ROUTES.has(state.route);
  setImageLoaderActive(isCollectionRoute);
  document.body.dataset.route = state.route;
  document.title = route.title;
  document.querySelectorAll("[data-route-link]").forEach(link => {
    if (link.dataset.routeLink === state.route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  els.collectionView.hidden = !(isCollectionRoute || state.route === "ss");
  els.specialView.hidden = state.route !== "special";
  els.soundView.hidden = state.route !== "sound";
  els.newsView.hidden = state.route !== "news";
  els.settingsView.hidden = state.route !== "help";
  if (state.route === "special") updateSpecial(state.goods);
  els.homeHero.hidden = state.route !== "home";
  els.collectionHero.hidden = !(state.route === "collection" || state.route === "wishlist");
  if (isCollectionRoute) {
    els.collectionTitle.textContent = route.heading || "FUEN ATLAS";
    els.collectionSubtitle.textContent = route.subtitle || "";
    syncFilterControls();
    if (state.loaded) {
      renderSeriesRail();
      updatePersonalUI();
    } else {
      updateStats();
    }
  }
  const ssReadiness = updateSSRoute();
  if (!initial) window.scrollTo({ top: 0, behavior: "auto" });

  const readiness = [];
  if (GOODS_ROUTES.has(state.route)) readiness.push(loadData());
  if (state.route === "home") readiness.push(prepareHomeArtwork());
  if (state.route === "ss") readiness.push(ssReadiness);
  if (state.route === "sound") readiness.push(refreshMusic({ preservePlayback: true }), refreshVoices({ preservePlayback: true }));
  if (state.route === "news") readiness.push(loadNews());
  if (state.route === "help") readiness.push(loadSettings());
  await Promise.all(readiness).catch(error => console.warn("页面准备未完成", error));
  await endRouteLoad(loadToken, state.route);
}

function updateMoreFiltersVisibility() {
  const hasVisibleExtras = [...els.panel.querySelectorAll(".filters-extra")].some(field => !field.hidden);
  els.moreFilters.hidden = desktopQuery.matches || els.panel.dataset.expanded !== "true" || !hasVisibleExtras;
}

function updateMaterialMoreVisibility() {
  if (els.materialField.hidden || !els.materialChips.children.length) {
    els.materialMore.hidden = true;
    return;
  }
  const wasExpanded = els.materialChips.classList.contains("is-expanded");
  if (wasExpanded) els.materialChips.classList.remove("is-expanded");
  els.materialMore.hidden = els.materialChips.scrollHeight <= els.materialChips.clientHeight + 2;
  if (wasExpanded) els.materialChips.classList.add("is-expanded");
}

function resetModalDrag() {
  els.modal.classList.remove("is-dragging");
  els.modal.style.removeProperty("transform");
  els.overlay.style.removeProperty("opacity");
}

function openModal(id) {
  closeImageViewer({ restoreFocus: false });
  resetModalDrag();
  const item = state.goods.find(goods => String(goods.id) === String(id));
  if (!item) return;
  clearTimeout(modalTimer);
  currentGoodsId = String(id);
  lastFocusedElement = document.activeElement;
  const personal = { owned: hasItem("owned", id), wishlist: hasItem("wishlist", id) };
  const priceRecords = { owned: getPriceRecord("owned", id), wishlist: getPriceRecord("wishlist", id) };
  els.modalContent.innerHTML = renderModal(item, personal, priceRecords);
  bindImageFallbacks(els.modalContent);
  registerImages(els.modalContent);
  updateModalNav();
  els.overlay.hidden = false;
  document.body.classList.add("is-modal-open");
  els.modal.scrollTop = 0;
  requestAnimationFrame(() => {
    els.overlay.classList.add("is-open");
    els.modalClose.focus();
  });
}

function closeModal() {
  closeImageViewer({ restoreFocus: false });
  resetModalDrag();
  if (els.overlay.hidden) return;
  clearTimeout(modalTimer);
  els.overlay.classList.remove("is-open");
  const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220;
  modalTimer = window.setTimeout(() => {
    els.overlay.hidden = true;
    releaseImages(els.modalContent);
    els.modalContent.innerHTML = "";
    currentGoodsId = null;
    updateModalNav();
    document.body.classList.remove("is-modal-open");
    if (lastFocusedElement?.isConnected) lastFocusedElement.focus();
    else document.querySelector(`[data-route-link="${state.route}"]`)?.focus();
  }, delay);
}

function modalNavButtons() {
  return [...els.overlay.querySelectorAll(":scope > [data-modal-nav]"), ...els.modalContent.querySelectorAll("[data-modal-nav]")];
}

function updateModalNav() {
  const show = Boolean(currentGoodsId) && visibleGoodsIds.length > 1;
  modalNavButtons().forEach(button => { button.hidden = !show; });
}

function stepModal(direction) {
  if (!currentGoodsId || visibleGoodsIds.length < 2) return;
  closeImageViewer({ restoreFocus: false });
  resetModalDrag();
  const index = visibleGoodsIds.indexOf(currentGoodsId);
  if (index === -1) return;
  const length = visibleGoodsIds.length;
  const nextIndex = (index + (direction === "next" ? 1 : -1) + length) % length;
  const nextId = visibleGoodsIds[nextIndex];
  const item = state.goods.find(goods => String(goods.id) === nextId);
  if (!item) return;
  currentGoodsId = nextId;
  const personal = { owned: hasItem("owned", nextId), wishlist: hasItem("wishlist", nextId) };
  const priceRecords = { owned: getPriceRecord("owned", nextId), wishlist: getPriceRecord("wishlist", nextId) };
  els.modalContent.innerHTML = renderModal(item, personal, priceRecords);
  bindImageFallbacks(els.modalContent);
  registerImages(els.modalContent);
  els.modal.scrollTop = 0;
  updateModalNav();
  els.modalContent.classList.remove("is-step-next", "is-step-prev");
  void els.modalContent.offsetWidth;
  els.modalContent.classList.add(direction === "next" ? "is-step-next" : "is-step-prev");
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
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

const IMAGE_VIEWER_MAX_SCALE = 4;
let imageViewerReturnFocus = null;
let imageViewerScaleValue = 1;
let imageViewerPanX = 0;
let imageViewerPanY = 0;
let imageViewerGesture = null;
let imageViewerLastTap = null;
let imageViewerIgnoreDoubleClickUntil = 0;
const imageViewerPointers = new Map();

function applyImageViewerTransform() {
  if (imageViewerScaleValue === 1) {
    imageViewerPanX = 0;
    imageViewerPanY = 0;
  } else {
    const maxX = Math.max(0, (els.imageViewerContent.offsetWidth * imageViewerScaleValue - els.imageViewerStage.clientWidth) / 2);
    const maxY = Math.max(0, (els.imageViewerContent.offsetHeight * imageViewerScaleValue - els.imageViewerStage.clientHeight) / 2);
    imageViewerPanX = Math.min(maxX, Math.max(-maxX, imageViewerPanX));
    imageViewerPanY = Math.min(maxY, Math.max(-maxY, imageViewerPanY));
  }
  els.imageViewerContent.style.transform = `translate(${imageViewerPanX}px, ${imageViewerPanY}px) scale(${imageViewerScaleValue})`;
  els.imageViewerScale.textContent = `${Math.round(imageViewerScaleValue * 100)}%`;
  els.imageViewerZoomOut.disabled = imageViewerScaleValue <= 1;
  els.imageViewerZoomIn.disabled = imageViewerScaleValue >= IMAGE_VIEWER_MAX_SCALE;
  els.imageViewerStage.classList.toggle("is-zoomed", imageViewerScaleValue > 1);
}

function resetImageViewerScale() {
  imageViewerScaleValue = 1;
  imageViewerPanX = 0;
  imageViewerPanY = 0;
  applyImageViewerTransform();
}

function zoomImageAt(nextScale, clientX, clientY) {
  const rect = els.imageViewerStage.getBoundingClientRect();
  const x = clientX ?? rect.left + rect.width / 2;
  const y = clientY ?? rect.top + rect.height / 2;
  const localX = x - rect.left - rect.width / 2;
  const localY = y - rect.top - rect.height / 2;
  const scale = Math.min(IMAGE_VIEWER_MAX_SCALE, Math.max(1, nextScale));
  imageViewerPanX = localX - (localX - imageViewerPanX) / imageViewerScaleValue * scale;
  imageViewerPanY = localY - (localY - imageViewerPanY) / imageViewerScaleValue * scale;
  imageViewerScaleValue = scale;
  applyImageViewerTransform();
}

function openImageViewer() {
  const item = state.goodsById.get(String(currentGoodsId));
  if (!item || !els.imageViewerOverlay.hidden) return;
  imageViewerReturnFocus = document.activeElement;
  els.imageViewerTitle.textContent = `${item.name}详情图`;
  els.imageViewerContent.innerHTML = renderImage({ src: item.image, imageMeta: item.imageMeta, alt: `${item.name}详情图`, className: "goods-image-viewer__img", width: 1200, height: 1200, loading: "eager", usage: "detail", sizes: "100vw", fetchpriority: "high" });
  const image = els.imageViewerContent.querySelector("img");
  image.draggable = false;
  image.addEventListener("load", applyImageViewerTransform, { once: true });
  bindImageFallbacks(els.imageViewerContent);
  registerImages(els.imageViewerContent);
  els.imageViewerOverlay.hidden = false;
  resetImageViewerScale();
  requestAnimationFrame(() => {
    applyImageViewerTransform();
    els.imageViewerClose.focus();
  });
}

function closeImageViewer({ restoreFocus = true } = {}) {
  if (els.imageViewerOverlay.hidden) return;
  els.imageViewerOverlay.hidden = true;
  imageViewerPointers.clear();
  imageViewerGesture = null;
  imageViewerLastTap = null;
  els.imageViewerStage.classList.remove("is-panning", "is-zoomed");
  releaseImages(els.imageViewerContent);
  els.imageViewerContent.replaceChildren();
  els.imageViewerContent.style.removeProperty("transform");
  if (restoreFocus) {
    if (imageViewerReturnFocus?.isConnected) imageViewerReturnFocus.focus();
    else els.modalClose.focus();
  }
  imageViewerReturnFocus = null;
}

function imagePinchGesture() {
  const [first, second] = [...imageViewerPointers.values()];
  return {
    type: "pinch",
    distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
    centerX: (first.x + second.x) / 2,
    centerY: (first.y + second.y) / 2,
    scale: imageViewerScaleValue,
    panX: imageViewerPanX,
    panY: imageViewerPanY
  };
}

els.imageViewerClose.addEventListener("click", () => closeImageViewer());
els.imageViewerOverlay.addEventListener("click", event => { if (event.target === els.imageViewerOverlay) closeImageViewer(); });
els.imageViewerZoomOut.addEventListener("click", () => zoomImageAt(imageViewerScaleValue / 1.25));
els.imageViewerZoomIn.addEventListener("click", () => zoomImageAt(imageViewerScaleValue * 1.25));
els.imageViewerReset.addEventListener("click", resetImageViewerScale);
els.imageViewerStage.addEventListener("dblclick", event => {
  if (performance.now() < imageViewerIgnoreDoubleClickUntil) return;
  if (imageViewerScaleValue > 1) resetImageViewerScale();
  else zoomImageAt(2, event.clientX, event.clientY);
});
els.imageViewerStage.addEventListener("wheel", event => {
  event.preventDefault();
  zoomImageAt(imageViewerScaleValue * (event.deltaY < 0 ? 1.18 : .85), event.clientX, event.clientY);
}, { passive: false });
els.imageViewerStage.addEventListener("pointerdown", event => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  els.imageViewerStage.setPointerCapture(event.pointerId);
  imageViewerPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (imageViewerPointers.size === 1) {
    imageViewerGesture = { type: "pan", startX: event.clientX, startY: event.clientY, panX: imageViewerPanX, panY: imageViewerPanY, moved: false };
  } else if (imageViewerPointers.size === 2) {
    imageViewerGesture = imagePinchGesture();
  }
  if (imageViewerScaleValue > 1) els.imageViewerStage.classList.add("is-panning");
});
els.imageViewerStage.addEventListener("pointermove", event => {
  if (!imageViewerPointers.has(event.pointerId)) return;
  event.preventDefault();
  imageViewerPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (imageViewerPointers.size >= 2) {
    if (imageViewerGesture?.type !== "pinch") imageViewerGesture = imagePinchGesture();
    const [first, second] = [...imageViewerPointers.values()];
    const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
    const centerX = (first.x + second.x) / 2;
    const centerY = (first.y + second.y) / 2;
    const rect = els.imageViewerStage.getBoundingClientRect();
    const stageCenterX = rect.left + rect.width / 2;
    const stageCenterY = rect.top + rect.height / 2;
    const scale = Math.min(IMAGE_VIEWER_MAX_SCALE, Math.max(1, imageViewerGesture.scale * distance / imageViewerGesture.distance));
    const imageX = (imageViewerGesture.centerX - stageCenterX - imageViewerGesture.panX) / imageViewerGesture.scale;
    const imageY = (imageViewerGesture.centerY - stageCenterY - imageViewerGesture.panY) / imageViewerGesture.scale;
    imageViewerScaleValue = scale;
    imageViewerPanX = centerX - stageCenterX - imageX * scale;
    imageViewerPanY = centerY - stageCenterY - imageY * scale;
    applyImageViewerTransform();
    return;
  }
  if (imageViewerGesture?.type !== "pan") return;
  const dx = event.clientX - imageViewerGesture.startX;
  const dy = event.clientY - imageViewerGesture.startY;
  if (Math.hypot(dx, dy) > 6) imageViewerGesture.moved = true;
  if (imageViewerScaleValue > 1) {
    imageViewerPanX = imageViewerGesture.panX + dx;
    imageViewerPanY = imageViewerGesture.panY + dy;
    applyImageViewerTransform();
  }
});

function finishImagePointer(event) {
  const pointer = imageViewerPointers.get(event.pointerId);
  if (!pointer) return;
  const gesture = imageViewerGesture;
  const wasSinglePointer = imageViewerPointers.size === 1;
  imageViewerPointers.delete(event.pointerId);
  if (els.imageViewerStage.hasPointerCapture(event.pointerId)) els.imageViewerStage.releasePointerCapture(event.pointerId);
  if (event.type === "pointerup" && wasSinglePointer && gesture?.type === "pan" && !gesture.moved && event.pointerType !== "mouse") {
    const now = performance.now();
    if (imageViewerLastTap && now - imageViewerLastTap.time < 320 && Math.hypot(event.clientX - imageViewerLastTap.x, event.clientY - imageViewerLastTap.y) < 28) {
      if (imageViewerScaleValue > 1) resetImageViewerScale();
      else zoomImageAt(2, event.clientX, event.clientY);
      imageViewerIgnoreDoubleClickUntil = now + 400;
      imageViewerLastTap = null;
    } else {
      imageViewerLastTap = { time: now, x: event.clientX, y: event.clientY };
    }
  }
  if (imageViewerPointers.size === 1) {
    const remaining = [...imageViewerPointers.values()][0];
    imageViewerGesture = { type: "pan", startX: remaining.x, startY: remaining.y, panX: imageViewerPanX, panY: imageViewerPanY, moved: true };
  } else if (imageViewerPointers.size >= 2) {
    imageViewerGesture = imagePinchGesture();
  } else {
    imageViewerGesture = null;
    els.imageViewerStage.classList.remove("is-panning");
  }
}

els.imageViewerStage.addEventListener("pointerup", finishImagePointer);
els.imageViewerStage.addEventListener("pointercancel", finishImagePointer);

function showToast(message) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  toastTimer = window.setTimeout(() => { els.toast.hidden = true; }, 3000);
}

function commitPriceInput(input) {
  if (!currentGoodsId) return;
  const kind = input.dataset.priceKind;
  const field = input.dataset.priceField;
  const current = getPriceRecord(kind, currentGoodsId) || { price: null, qty: 1 };
  let price = current.price;
  let qty = current.qty || 1;

  if (field === "price") {
    const value = input.value.trim();
    const numeric = Number(value);
    if (input.validity.badInput || (value && (!Number.isFinite(numeric) || numeric < 0))) {
      input.value = current.price ?? "";
      showToast("金额需为大于或等于 0 的数字");
      return;
    }
    price = value === "" ? null : numeric;
  } else if (field === "qty") {
    const value = input.value.trim();
    const numeric = Number(value);
    if (input.validity.badInput || (value && (!Number.isSafeInteger(numeric) || numeric < 1))) {
      input.value = String(qty);
      showToast("数量需为大于或等于 1 的整数");
      return;
    }
    qty = value === "" ? 1 : numeric;
  } else {
    return;
  }

  try {
    const { persisted } = savePriceRecord(kind, currentGoodsId, { price, qty });
    input.value = field === "price" ? (price ?? "") : String(qty);
    if (!persisted) showToast("记录已更新，但仅在本次页面中有效");
  } catch (error) {
    input.value = field === "price" ? (current.price ?? "") : String(qty);
    showToast(error.message || "记录保存失败，请检查输入");
  }
}

els.rail.addEventListener("click", event => {
  const button = event.target.closest("[data-series]");
  if (!button) return;
  setFilters({ seriesId: button.dataset.series });
  els.rail.querySelectorAll("[data-series]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
  applyFilters();
});
els.search.addEventListener("input", () => { setFilters({ search: els.search.value }); applyFilters(); });
document.querySelectorAll("[data-filter]").forEach(select => {
  select.addEventListener("change", () => {
    const key = select.dataset.filter;
    setFilters({ [key]: key === "platforms" ? (select.value ? [select.value] : []) : select.value });
    applyFilters();
  });
});
els.size.addEventListener("change", () => { setFilters({ hasSize: els.size.checked }); applyFilters(); });
els.materialChips.addEventListener("click", event => {
  const chip = event.target.closest("[data-material]");
  if (!chip) return;
  const value = chip.dataset.material;
  const selected = state.filters.materials.includes(value);
  setFilters({ materials: selected ? state.filters.materials.filter(item => item !== value) : [...state.filters.materials, value] });
  chip.setAttribute("aria-pressed", String(!selected));
  applyFilters();
});
els.materialMore.addEventListener("click", () => {
  const expanded = els.materialChips.classList.toggle("is-expanded");
  els.materialMore.setAttribute("aria-expanded", String(expanded));
  els.materialMore.textContent = expanded ? "收起材质" : "展开更多";
});
els.toggle.addEventListener("click", () => {
  const expanded = els.toggle.getAttribute("aria-expanded") !== "true";
  els.toggle.setAttribute("aria-expanded", String(expanded));
  els.panel.dataset.expanded = String(expanded);
  updateFilterIndicators();
  updateMoreFiltersVisibility();
});
els.moreFilters.addEventListener("click", () => {
  const expanded = !els.panel.classList.contains("show-all");
  els.panel.classList.toggle("show-all", expanded);
  els.moreFilters.setAttribute("aria-expanded", String(expanded));
  els.moreFilters.firstChild.textContent = expanded ? "收起更多选项" : "更多筛选选项在此展开";
  requestAnimationFrame(updateMaterialMoreVisibility);
});
els.reset.addEventListener("click", resetFilters);
els.emptyReset.addEventListener("click", () => {
  if (ROUTES[state.route].kind && baseGoodsForRoute().length === 0) location.hash = "#/home";
  else resetFilters();
});
$("#retry-load").addEventListener("click", () => loadData({ force: true }));
els.grid.addEventListener("click", event => {
  const card = event.target.closest("[data-goods-id]");
  if (card) openModal(card.dataset.goodsId);
});
els.modalClose.addEventListener("click", closeModal);
els.overlay.addEventListener("click", event => {
  const nav = event.target.closest("[data-modal-nav]");
  if (nav) { stepModal(nav.dataset.modalNav); return; }
  if (event.target === els.overlay) closeModal();
});

let touchStartX = 0;
let touchStartY = 0;
let modalTouch = null;
let suppressModalClick = false;
els.modal.addEventListener("touchstart", event => {
  if (!mobileModalQuery.matches || event.touches.length !== 1 || event.target.closest("input, select, textarea")) {
    modalTouch = null;
    return;
  }
  touchStartX = event.touches[0].clientX;
  touchStartY = event.touches[0].clientY;
  modalTouch = { axis: null, closing: false, lastDy: 0, startedAt: performance.now(), startScrollTop: els.modal.scrollTop };
}, { passive: true });
els.modal.addEventListener("touchmove", event => {
  if (!modalTouch || event.touches.length !== 1) return;
  const dx = event.touches[0].clientX - touchStartX;
  const dy = event.touches[0].clientY - touchStartY;
  modalTouch.lastDy = dy;
  if (!modalTouch.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
    if (Math.abs(dx) > Math.abs(dy) * 1.5) modalTouch.axis = "horizontal";
    else if (Math.abs(dy) > Math.abs(dx) * 1.15) modalTouch.axis = "vertical";
  }
  if (modalTouch.axis === "horizontal") {
    if (Math.abs(dx) > 10) suppressModalClick = true;
    return;
  }
  if (modalTouch.axis !== "vertical") return;
  const canClose = dy > 0 && modalTouch.startScrollTop <= 1 && els.modal.scrollTop <= 0;
  if (!canClose) {
    if (modalTouch.closing) resetModalDrag();
    modalTouch.closing = false;
    return;
  }
  event.preventDefault();
  modalTouch.closing = true;
  suppressModalClick = true;
  els.modal.classList.add("is-dragging");
  els.modal.style.transform = `translateY(${dy}px)`;
  els.overlay.style.opacity = String(Math.max(.4, 1 - dy / window.innerHeight));
}, { passive: false });
els.modal.addEventListener("touchend", event => {
  const gesture = modalTouch;
  modalTouch = null;
  if (gesture?.closing) {
    const distance = Math.max(0, gesture.lastDy);
    const elapsed = Math.max(1, performance.now() - gesture.startedAt);
    const shouldClose = distance >= Math.min(120, els.modal.clientHeight * .25) || (distance >= 48 && distance / elapsed >= .5);
    resetModalDrag();
    if (shouldClose) closeModal();
    window.setTimeout(() => { suppressModalClick = false; }, 0);
    return;
  }
  if (currentGoodsId && visibleGoodsIds.length > 1 && gesture && gesture.axis !== "vertical") {
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) >= 50 && Math.abs(dx) >= Math.abs(dy) * 1.5) stepModal(dx < 0 ? "next" : "prev");
  }
  window.setTimeout(() => { suppressModalClick = false; }, 0);
}, { passive: true });
els.modal.addEventListener("touchcancel", () => {
  modalTouch = null;
  resetModalDrag();
  window.setTimeout(() => { suppressModalClick = false; }, 0);
}, { passive: true });
els.modalContent.addEventListener("click", event => {
  if (suppressModalClick) {
    event.preventDefault();
    return;
  }
  const imageButton = event.target.closest("[data-image-zoom]");
  if (imageButton) {
    openImageViewer();
    return;
  }
  const button = event.target.closest("[data-personal-action]");
  if (!button || !currentGoodsId) return;
  const kind = button.dataset.personalAction;
  const { added, persisted } = toggleItem(kind, currentGoodsId);
  const pricePersisted = added ? true : removePriceRecord(kind, currentGoodsId).persisted;
  const actionName = kind === "owned" ? (added ? "已加入仓库" : "已移出仓库") : (added ? "已加入心愿单" : "已移出心愿单");
showToast(persisted && pricePersisted ? actionName : `${actionName}，但仅在本次页面中有效`);
});

  els.modalContent.addEventListener("change", event => {
    const input = event.target.closest("[data-price-field]");
    if (input) commitPriceInput(input);
});
  els.modalContent.addEventListener("focusout", event => {
    const input = event.target.closest("[data-price-field]");
    if (input) commitPriceInput(input);
});

document.addEventListener("keydown", event => {
  if (els.overlay.hidden) return;
  if (!els.imageViewerOverlay.hidden) {
    if (event.key === "Escape") { event.preventDefault(); closeImageViewer(); }
    if (["+", "="].includes(event.key)) { event.preventDefault(); zoomImageAt(imageViewerScaleValue * 1.25); }
    if (event.key === "-") { event.preventDefault(); zoomImageAt(imageViewerScaleValue / 1.25); }
    if (event.key === "0") { event.preventDefault(); resetImageViewerScale(); }
    if (event.key === "Tab") trapFocus(event, els.imageViewerDialog);
    return;
  }
  if (event.key === "Escape") { event.preventDefault(); closeModal(); }
  if (event.key === "ArrowLeft") { event.preventDefault(); stepModal("prev"); }
  if (event.key === "ArrowRight") { event.preventDefault(); stepModal("next"); }
  if (event.key === "Tab") trapFocus(event, els.modal);
});

const getScrollBehavior = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
els.orderToggle.addEventListener("click", () => {
  state.reverse = !state.reverse;
  els.orderToggle.setAttribute("aria-pressed", String(state.reverse));
  els.orderToggle.setAttribute("aria-label", state.reverse ? "关闭倒序查看，恢复正序" : "开启倒序查看");
  els.orderToggle.title = state.reverse ? "恢复当前图鉴列表的正序排列" : "将当前图鉴列表倒序排列";
  els.orderToggle.querySelector("span").textContent = state.reverse ? "顺" : "逆";
  applyFilters();
});
els.fab.addEventListener("click", () => window.scrollTo({ top: 0, behavior: getScrollBehavior() }));
els.fabBottom.addEventListener("click", () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: getScrollBehavior() }));
function updateScrollButtons() {
  const maxScrollTop = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  els.fab.classList.toggle("is-visible", window.scrollY > 300);
  els.fabBottom.classList.toggle("is-visible", maxScrollTop > 100 && window.scrollY < maxScrollTop - 100);
}
window.addEventListener("scroll", updateScrollButtons, { passive: true });
window.addEventListener("resize", () => requestAnimationFrame(() => {
  updateMoreFiltersVisibility();
  updateMaterialMoreVisibility();
  updateScrollButtons();
  if (!els.imageViewerOverlay.hidden) applyImageViewerTransform();
}));
window.addEventListener("hashchange", () => updateRoute());
desktopQuery.addEventListener("change", updateMoreFiltersVisibility);
subscribe(updatePersonalUI);
subscribePrices(updatePriceUI);

// 柄图系列：电脑端鼠标拖拽滚动。
let isDraggingRail = false;
let railStartX = 0;
let railScrollLeft = 0;
els.rail.addEventListener("mousedown", event => {
  isDraggingRail = true;
  railStartX = event.pageX - els.rail.offsetLeft;
  railScrollLeft = els.rail.scrollLeft;
});
els.rail.addEventListener("mouseleave", () => { isDraggingRail = false; });
els.rail.addEventListener("mouseup", () => { isDraggingRail = false; });
els.rail.addEventListener("mousemove", event => {
  if (!isDraggingRail) return;
  event.preventDefault();
  els.rail.scrollLeft = railScrollLeft - (event.pageX - els.rail.offsetLeft - railStartX) * 1.5;
});

$("#current-year").textContent = String(new Date().getFullYear());
initialiseSpecial({ toast: showToast });
initialiseSS();
subscribeNickname(() => updateSpecial(state.goods));
updateRoute({ initial: true });
updateScrollButtons();
