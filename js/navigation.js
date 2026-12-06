const toggle = document.querySelector("#menu-toggle");
const menu = document.querySelector("#mobile-menu");
const brand = document.querySelector(".topbar__brand");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let lastFocusedElement = null;

function focusableLinks() {
  return [...menu.querySelectorAll("a[href]")];
}

function closeMenu({ restoreFocus = true } = {}) {
  if (menu.hidden) return;
  menu.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "打开导航菜单");
  document.body.classList.remove("is-menu-open");
  if (restoreFocus && lastFocusedElement?.isConnected) lastFocusedElement.focus();
}

function openMenu() {
  lastFocusedElement = document.activeElement;
  menu.hidden = false;
  toggle.setAttribute("aria-expanded", "true");
  toggle.setAttribute("aria-label", "关闭导航菜单");
  document.body.classList.add("is-menu-open");
  requestAnimationFrame(() => focusableLinks()[0]?.focus());
}

toggle.addEventListener("click", () => {
  if (menu.hidden) openMenu();
  else closeMenu();
});
menu.addEventListener("click", event => {
  if (event.target === menu || event.target.closest("[data-route-link], .mobile-menu__contact a")) closeMenu({ restoreFocus: false });
});
document.addEventListener("keydown", event => {
  if (menu.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [brand, ...document.querySelectorAll("#mobile-quick-settings button"), toggle, ...focusableLinks()];
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
brand.addEventListener("click", () => closeMenu({ restoreFocus: false }));
window.addEventListener("hashchange", () => closeMenu({ restoreFocus: false }));
window.matchMedia("(min-width: 1025px)").addEventListener("change", event => {
  if (event.matches) closeMenu({ restoreFocus: false });
});

async function loadContactLinks() {
  const container = menu.querySelector(".mobile-menu__contact");
  const emailLink = document.querySelector("#mobile-contact-email");
  const xiaohongshuLink = document.querySelector("#mobile-contact-xiaohongshu");
  try {
    const response = await fetch("./data/site.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Site contact: ${response.status}`);
    const site = await response.json();
    const email = String(site.email || "").trim();
    let xiaohongshu = "";
    try {
      const url = new URL(String(site.xiaohongshu || ""));
      if (["http:", "https:"].includes(url.protocol)) xiaohongshu = url.href;
    } catch {}
    if (email) emailLink.href = `mailto:${email}`;
    if (xiaohongshu) xiaohongshuLink.href = xiaohongshu;
    emailLink.hidden = !email;
    xiaohongshuLink.hidden = !xiaohongshu;
    container.hidden = !email && !xiaohongshu;
  } catch {
    container.hidden = true;
  }
}

loadContactLinks();
