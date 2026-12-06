const MINIMUM_DURATION = 500;
const EXIT_DURATION = 500;
const loader = document.querySelector("#route-loader");
const main = document.querySelector("#main-content");
const blockedRegions = [main, document.querySelector(".topbar"), document.querySelector("#menu-toggle"), document.querySelector("#mobile-quick-settings"), document.querySelector("#desktop-quick-settings"), document.querySelector(".mobile-quick-nav")];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let sequence = 0;
let startedAt = 0;

function wait(duration) {
  return new Promise(resolve => window.setTimeout(resolve, duration));
}

export function beginRouteLoad() {
  sequence += 1;
  startedAt = performance.now();
  loader.hidden = false;
  loader.classList.remove("is-leaving");
  loader.setAttribute("aria-hidden", "false");
  main.setAttribute("aria-busy", "true");
  blockedRegions.forEach(region => { if (region) region.inert = true; });
  document.body.classList.add("is-route-loading");
  return sequence;
}

export async function endRouteLoad(token, route) {
  if (token !== sequence) return;
  const remaining = Math.max(0, MINIMUM_DURATION - (performance.now() - startedAt));
  await wait(remaining);
  if (token !== sequence) return;
  loader.classList.add("is-leaving");
  document.dispatchEvent(new CustomEvent("fuen:route-reveal", { detail: { route } }));
  await wait(reducedMotion.matches ? 0 : EXIT_DURATION);
  if (token !== sequence) return;
  loader.hidden = true;
  loader.setAttribute("aria-hidden", "true");
  main.setAttribute("aria-busy", "false");
  blockedRegions.forEach(region => { if (region) region.inert = false; });
  document.body.classList.remove("is-route-loading");
}
