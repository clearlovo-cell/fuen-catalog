const records = new Map();
const backgroundQueue = [];
const supportsObserver = "IntersectionObserver" in window;
let nearObserver;
let visibleObserver;
let routeActive = true;
let backgroundActive = 0;
let idleHandle = null;

function isCurrent(record) {
  return records.get(record.img) === record;
}

function settleState(record, state) {
  if (isCurrent(record)) record.img.dataset.imageState = state;
}

function requestDecode(record) {
  const { img } = record;
  if (!isCurrent(record)) return;
  record.background = false;
  record.decodeRequested = true;
  const token = ++record.decodeToken;
  img.decode().then(() => {
    if (!isCurrent(record) || token !== record.decodeToken) return;
    if (!img.naturalWidth) {
      settleState(record, "error");
      return;
    }
    settleState(record, "ready");
    nearObserver?.unobserve(img);
    visibleObserver?.unobserve(img);
  }).catch(() => {
    if (!isCurrent(record) || token !== record.decodeToken) return;
    if (img.dataset.fallbackStage === "placeholder" && !img.naturalWidth) settleState(record, "error");
  });
}

function activate(record, priority, background) {
  const { img } = record;
  if (!isCurrent(record)) return;
  const state = img.dataset.imageState;
  if (state === "ready") return;

  if (!background) {
    record.background = false;
    img.fetchPriority = priority;
  }

  if (state === "cached") {
    if (!background) requestDecode(record);
    return;
  }

  if (!img.hasAttribute("data-image-deferred")) {
    if (state === "loading" && !background && !record.decodeRequested) requestDecode(record);
    return;
  }

  record.background = background;
  record.decodeRequested = false;
  img.fetchPriority = priority;
  img.loading = "eager";
  img.closest("picture")?.querySelectorAll("source[data-srcset]").forEach(source => {
    source.srcset = source.dataset.srcset;
    source.removeAttribute("data-srcset");
  });
  img.src = img.dataset.src || img.dataset.originalSrc;
  img.removeAttribute("data-image-deferred");
  settleState(record, background ? "loading" : "scheduled");
  if (background) settleState(record, "loading");
  else requestDecode(record);
}

function prepare(record, priority = "auto") {
  activate(record, priority, false);
}

function releaseRecord(record) {
  nearObserver?.unobserve(record.img);
  visibleObserver?.unobserve(record.img);
  records.delete(record.img);
}

export function releaseImages(scope) {
  for (const record of records.values()) {
    if (record.scope === scope) releaseRecord(record);
  }
}

function constrainedConnection() {
  const connection = navigator.connection;
  return Boolean(connection?.saveData || ["slow-2g", "2g"].includes(connection?.effectiveType));
}

function cancelIdleSchedule() {
  if (idleHandle === null) return;
  if ("cancelIdleCallback" in window) window.cancelIdleCallback(idleHandle);
  else clearTimeout(idleHandle);
  idleHandle = null;
}

function waitForSettled(img) {
  return new Promise(resolve => {
    const timer = setTimeout(finish, 30000);
    function finish() {
      clearTimeout(timer);
      img.removeEventListener("load", finish);
      img.removeEventListener("error", finish);
      resolve();
    }
    img.addEventListener("load", finish, { once: true });
    img.addEventListener("error", finish, { once: true });
  });
}

function scheduleBackground() {
  if (!routeActive || idleHandle !== null || constrainedConnection()) return;
  const run = () => {
    idleHandle = null;
    pumpBackground();
  };
  if ("requestIdleCallback" in window) idleHandle = window.requestIdleCallback(run, { timeout: 2000 });
  else idleHandle = setTimeout(run, 400);
}

function pumpBackground() {
  if (!routeActive || constrainedConnection()) return;
  while (backgroundActive < 2 && backgroundQueue.length) {
    const record = backgroundQueue.shift();
    record.queued = false;
    if (!isCurrent(record) || record.img.dataset.imageState !== "unrequested" || !record.img.hasAttribute("data-image-deferred")) continue;

    backgroundActive += 1;
    activate(record, "low", true);
    waitForSettled(record.img).finally(() => {
      backgroundActive -= 1;
      scheduleBackground();
    });
  }
}

function queueBackground(record) {
  if (record.queued || record.usage !== "card" || !record.hasVariants || constrainedConnection()) return;
  record.queued = true;
  backgroundQueue.push(record);
}

if (supportsObserver) {
  nearObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const record = records.get(entry.target);
      if (!record) continue;
      nearObserver.unobserve(entry.target);
      prepare(record, "auto");
    }
  }, { rootMargin: "150% 0px" });

  visibleObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const record = records.get(entry.target);
      if (!record) continue;
      record.visible = entry.isIntersecting;
      if (entry.isIntersecting) prepare(record, "high");
    }
  }, { threshold: 0.01 });
}

export function registerImages(scope) {
  releaseImages(scope);
  scope.querySelectorAll("img[data-image-fallback]").forEach(img => {
    const record = {
      img,
      scope,
      usage: img.dataset.imageUsage,
      hasVariants: img.dataset.hasVariants === "true",
      background: false,
      decodeRequested: false,
      decodeToken: 0,
      queued: false,
      visible: false
    };
    records.set(img, record);

    img.addEventListener("load", () => {
      if (!isCurrent(record)) return;
      if (record.background && !record.decodeRequested) settleState(record, "cached");
      else requestDecode(record);
    });

    if (img.hasAttribute("data-image-deferred")) {
      if (supportsObserver) {
        nearObserver.observe(img);
        visibleObserver.observe(img);
        queueBackground(record);
      } else {
        prepare(record, "auto");
      }
    } else {
      requestDecode(record);
    }
  });
  scheduleBackground();
}

export function setImageLoaderActive(active) {
  routeActive = Boolean(active);
  if (!routeActive) cancelIdleSchedule();
  else scheduleBackground();
}
