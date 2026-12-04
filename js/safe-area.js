const root = document.documentElement;
const landscapeQuery = window.matchMedia("(orientation: landscape) and (max-width: 1024px)");
const userAgent = navigator.userAgent;
const isSafari = /Safari/.test(userAgent) && !/(CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Android)/i.test(userAgent);

function syncSafeAreaFallback() {
  if (!isSafari || !landscapeQuery.matches) {
    delete root.dataset.safariSafeFallback;
    return;
  }
  const probe = document.createElement("div");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.paddingLeft = "env(safe-area-inset-left)";
  probe.style.paddingRight = "env(safe-area-inset-right)";
  probe.style.pointerEvents = "none";
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const left = Number.parseFloat(style.paddingLeft) || 0;
  const right = Number.parseFloat(style.paddingRight) || 0;
  probe.remove();
  if (left === 0 && right === 0) root.dataset.safariSafeFallback = "true";
  else delete root.dataset.safariSafeFallback;
}

landscapeQuery.addEventListener("change", syncSafeAreaFallback);
syncSafeAreaFallback();
