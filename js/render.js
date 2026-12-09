// 卡片字段集中配置：增删卡面字段时优先调整这里。
export const CARD_FIELDS = ["type", "year", "platforms"];
const FALLBACK_IMAGE = "./assets/img/placeholder.png";
const amountFormatter = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

export function formatAmount(value) {
  const amount = Number(value);
  return amountFormatter.format(Number.isFinite(amount) ? amount : 0);
}

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
}

export function formatOfficialPrice(item) {
  if (item.price === null || item.price === undefined || item.price === "") return "";
  const amount = Number(item.price);
  if (!Number.isFinite(amount)) return "";
  const currency = item.price_currency || "JPY";
  const unit = String(item.price_unit || "每件").replace(/^每/, "");
  return `${currency} ${formatAmount(amount)}${unit ? `／${unit}` : ""}`;
}

const CARD_SIZES = "(min-width: 1240px) 199px, (min-width: 1024px) calc((100vw - 108px) / 4), (min-width: 768px) calc((100vw - 88px) / 3), (min-width: 560px) calc((100vw - 48px) / 2), calc((100vw - 44px) / 2)";

function imageSrc(src) {
  const value = String(src || "");
  if (!value || /^(?:[a-z]+:|\/|#)/i.test(value)) return value;
  return `./${value.replace(/^\.\//, "")}`;
}

function variantsFor(imageMeta, usage) {
  if (!Array.isArray(imageMeta?.variants)) return [];
  const variants = imageMeta.variants.filter(variant => {
    const width = Number(variant?.width);
    return Number.isFinite(width) && width > 0 && Boolean(variant?.src);
  }).sort((a, b) => Number(a.width) - Number(b.width));
  if (usage === "detail") {
    const large = variants.filter(variant => Number(variant.width) >= 960);
    return large.length ? large : variants.slice(-1);
  }
  if (usage === "card") return variants.filter(variant => Number(variant.width) <= 960);
  if (usage === "rail") return variants.filter(variant => Number(variant.width) <= 256);
  return variants;
}

/** 所有列表、系列封面和详情图片统一从这里输出。 */
export function renderImage({ src, imageMeta = null, alt = "", className = "", width = 600, height, loading = "lazy", usage = "card", sizes = "", fetchpriority = "" }) {
  const original = imageSrc(src) || FALLBACK_IMAGE;
  const variants = variantsFor(imageMeta, usage);
  const srcset = variants.map(variant => `${imageSrc(variant.src)} ${Number(variant.width)}w`).join(", ");
  const eager = loading === "eager";
  const resolvedSizes = sizes || (usage === "card" ? CARD_SIZES : usage === "detail" ? "(min-width: 768px) 300px, 72vw" : "94px");
  const source = srcset
    ? `<source type="image/webp" ${eager ? "srcset" : "data-srcset"}="${escapeHtml(srcset)}" sizes="${escapeHtml(resolvedSizes)}">`
    : "";
  const exportVariant = usage === "card" ? variantsFor(imageMeta, "detail").at(-1) : null;
  const exportSource = exportVariant ? ` data-export-src="${escapeHtml(imageSrc(exportVariant.src))}"` : "";
  const stage = srcset ? "optimized" : "original";
  const priority = fetchpriority ? ` fetchpriority="${escapeHtml(fetchpriority)}"` : "";
  return `<picture>${source}<img ${eager ? "src" : "data-src"}="${escapeHtml(original)}" data-original-src="${escapeHtml(original)}"${exportSource} alt="${escapeHtml(alt)}" class="${escapeHtml(className)}" width="${Number(width)}" height="${Number(height || width)}" loading="${loading}" decoding="async"${priority} data-image-fallback data-image-usage="${escapeHtml(usage)}" data-fallback-stage="${stage}" data-image-state="${eager ? "loading" : "unrequested"}"${eager ? "" : " data-image-deferred"}${srcset ? " data-has-variants=\"true\"" : ""}></picture>`;
}

function clearOptimizedSources(img) {
  img.closest("picture")?.querySelectorAll("source").forEach(source => {
    source.removeAttribute("srcset");
    source.removeAttribute("data-srcset");
  });
  img.removeAttribute("srcset");
  img.removeAttribute("data-srcset");
}

/** 衍生图失败先回退原图，原图失败再使用一次性兜底标记。 */
export function bindImageFallbacks(scope = document) {
  scope.querySelectorAll("img[data-image-fallback]:not([data-error-bound])").forEach(img => {
    img.dataset.errorBound = "true";
    img.addEventListener("error", () => {
      const original = img.dataset.originalSrc;
      if (img.dataset.fallbackStage === "optimized" && original) {
        img.dataset.fallbackStage = "original";
        img.dataset.imageState = "loading";
        clearOptimizedSources(img);
        img.loading = "eager";
        img.dataset.src = original;
        img.src = original;
        img.removeAttribute("data-image-deferred");
        return;
      }
      if (img.dataset.fallbackStage !== "placeholder") {
        img.dataset.fallbackStage = "placeholder";
        img.dataset.imageState = "loading";
        clearOptimizedSources(img);
        img.classList.add("is-fallback");
        img.loading = "eager";
        img.src = FALLBACK_IMAGE;
        img.removeAttribute("data-image-deferred");
        return;
      }
      img.removeAttribute("src");
      img.dataset.imageState = "error";
      img.classList.add("is-fallback");
      console.warn("兜底图片加载失败：", img.alt || "未命名图片");
    });
  });
}

function statusClass(status) {
  return ({ "长期通贩": "onsale", "受付中": "preorder", "受注终了": "ended", "情报公开": "info", "完售": "soldout" })[status] || "soldout";
}

function renderPersonalBadges(owned, wishlist) {
  if (!owned && !wishlist) return "";
  const ownedIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h16v11H4zM3 8.5l2-4h14l2 4M9 13.5l2 2 4-4"/></svg>';
  const wishlistIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8C9 4 5 3.5 4 6.5S7 12 12 8zM12 8c3-4 7-4.5 8-1.5S17 12 12 8zM10 11l-3 9 5-3 5 3-3-9"/></svg>';
  return `<span class="card__personal-badges" aria-label="个人状态">
    ${owned ? `<span class="badge badge--owned" title="已入库">${ownedIcon}<span class="sr-only">已入库</span></span>` : ""}
    ${wishlist ? `<span class="badge badge--wishlist" title="已加入心愿单">${wishlistIcon}<span class="sr-only">已加入心愿单</span></span>` : ""}
  </span>`;
}

export function renderCardPrice(record) {
  if (!record || record.price === null) return "";
  return `<strong>${formatAmount(record.price)}<small> 元</small></strong>${record.qty > 1 ? `<span>×${record.qty}</span>` : ""}`;
}

export function renderCard(item, options = {}) {  const meta = CARD_FIELDS.filter(key => key !== "platforms").map(key => {
    const value = item[key];
    return value ? `<span>${escapeHtml(value)}</span>` : "";
  }).join("");
  const platformName = (item.platforms || []).join(" / ") || "平台待定";
  const platforms = CARD_FIELDS.includes("platforms")
    ? `<p class="card__platform card__meta"><span>${escapeHtml(platformName)}</span>${item.event ? `<span>${escapeHtml(item.event)}</span>` : ""}</p>`
    : "";
  const size = String(item.size || "").trim();
  const personalBadges = options.showPersonal ? renderPersonalBadges(options.owned, options.wishlist) : "";
  const priceHtml = options.showPrice ? renderCardPrice(options.priceRecord) : "";
  const price = options.showPrice ? `<div class="card__price" data-card-price${priceHtml ? "" : " hidden"}>${priceHtml}</div>` : "";

  return `<button class="card" type="button" data-goods-id="${escapeHtml(item.id)}" aria-label="查看${escapeHtml(item.name)}详情">
     <div class="card__media">
         <span class="badge badge--${statusClass(item.status)}">${escapeHtml(item.status)}</span>
         ${personalBadges}
         ${renderImage({ src: item.image, imageMeta: item.imageMeta, alt: item.name, className: "card__img", width: 600, height: 600, usage: "card" })}
         ${price}
    </div>
    <div class="card__body">
      <h3 class="card__title">${escapeHtml(item.name)}</h3>
      <p class="card__size" title="${escapeHtml(size)}">${escapeHtml(size || "尺寸待补充")}</p>
      <div class="card__meta">${meta}</div>
      ${platforms}
    </div>
  </button>`;
}

function renderPersonalAction(kind, active) {
  const owned = kind === "owned";
  const label = active ? (owned ? "collected" : "wished") : (owned ? "collect" : "wish");
  return `<button class="personal-action" type="button" data-personal-action="${kind}" aria-pressed="${active}"><span>${label}</span></button>`;
}

function renderPriceEditor(kind, record) {
  const owned = kind === "owned";
  const title = owned ? "账单" : "预算";
  const price = record?.price;
  const qty = record?.qty || 1;
  return `<section class="price-editor" data-price-editor="${kind}" aria-label="${title}">
    <div class="price-editor__heading"><strong>${title}</strong></div>
    <div class="price-editor__fields">
      <label class="price-field" for="price-${kind}"><span>人民币单价（元）</span><input id="price-${kind}" type="number" inputmode="decimal" min="0" step="any" placeholder="未记录" value="${price === null || price === undefined ? "" : escapeHtml(price)}" data-price-field="price" data-price-kind="${kind}"></label>
      <label class="price-field price-field--qty" for="qty-${kind}"><span>数量</span><input id="qty-${kind}" type="number" inputmode="numeric" min="1" step="1" value="${qty}" data-price-field="qty" data-price-kind="${kind}" required></label>
    </div>
  </section>`;
}

export function renderPriceEditors(personal, priceRecords = {}) {
  return ["owned", "wishlist"].map(kind => personal[kind] ? renderPriceEditor(kind, priceRecords[kind]) : "").join("");
}

export function renderModal(item, personal = { owned: false, wishlist: false }, priceRecords = {}) {
  const rows = [
    ["柄图系列", item.seriesName], ["制品类型", item.type], ["发售平台", (item.platforms || []).join(" / ")],
    ["event", item.event], ["发售年份", item.year], ["具体发售日", item.date],
    ["官方定价", formatOfficialPrice(item)], ["销售方式", item.sales_method || "单领"],
    ...(item.price_note ? [["说明", item.price_note, true]] : []),
    ["材质", item.material], ["发售性质", item.release_type], ["尺寸", item.size, true]
  ];
  const details = rows.map(([label, value, full]) => `<div class="detail-list__row${full ? " detail-list__row--full" : ""}"><dt>${label}</dt><dd>${escapeHtml(value || "待补充")}</dd></div>`).join("");
  const note = `<div class="detail-list__row detail-list__row--full"><dt>备注</dt><dd>${escapeHtml(item.note || "暂无备注")}</dd></div>`;
  const editors = `<div class="price-editors">${renderPriceEditors(personal, priceRecords)}</div>`;
  const actions = `<div class="modal-actions" aria-label="个人列表操作">${renderPersonalAction("owned", personal.owned)}${renderPersonalAction("wishlist", personal.wishlist)}</div>`;
  return `<div class="lightbox__media">
    <button class="modal-nav modal-nav--mobile modal-nav--prev" type="button" data-modal-nav="prev" aria-label="查看上一个制品详情" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>
    </button>
    <button class="lightbox__image-button" type="button" data-image-zoom aria-label="放大查看${escapeHtml(item.name)}">
      ${renderImage({ src: item.image, imageMeta: item.imageMeta, alt: `${item.name}详情图`, className: "lightbox__img", width: 1200, height: 1200, loading: "eager", usage: "detail", fetchpriority: "high" })}
      <span class="lightbox__zoom-hint" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M10.5 7.5v6M7.5 10.5h6"/></svg></span>
    </button>
    <button class="modal-nav modal-nav--mobile modal-nav--next" type="button" data-modal-nav="next" aria-label="查看下一个制品详情" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6"/></svg>
    </button>
  </div>
    <div class="lightbox__body"><p class="lightbox__series">${escapeHtml(item.seriesName || "未分系列")}</p><h2 id="modal-title" class="lightbox__title">${escapeHtml(item.name)}</h2><span class="badge lightbox__status badge--${statusClass(item.status)}">${escapeHtml(item.status)}</span><dl class="detail-list">${details}${note}</dl>${editors}${actions}</div>`;
}
