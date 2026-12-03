import { escapeHtml } from "./render.js";

const loading = document.querySelector("#news-loading");
const errorState = document.querySelector("#news-error");
const list = document.querySelector("#news-list");
let loaded = false;
let request = 0;

function text(value) {
  return escapeHtml(String(value || "")).replace(/\n/g, "<br>");
}

function displayDate(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日` : String(value || "");
}

function renderEntries(entries) {
  list.innerHTML = entries.map(entry => `
    <article class="news-entry">
      <time class="news-entry__date" datetime="${escapeHtml(entry.date)}">${text(displayDate(entry.date))}</time>
      <div class="news-entry__content">
        ${entry.category ? `<span class="news-entry__category">${text(entry.category)}</span>` : ""}
        <h2>${text(entry.title)}</h2>
        ${entry.detail ? `<p>${text(entry.detail)}</p>` : ""}
      </div>
    </article>
  `).join("");
}

export async function loadNews({ force = false } = {}) {
  if (loaded && !force) return true;
  const currentRequest = ++request;
  loading.hidden = false;
  errorState.hidden = true;
  list.hidden = true;
  try {
    const response = await fetch("./data/news.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`News: ${response.status}`);
    const data = await response.json();
    if (currentRequest !== request) return false;
    const entries = Array.isArray(data.entries) ? data.entries : [];
    entries.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    renderEntries(entries);
    loaded = true;
    loading.hidden = true;
    list.hidden = false;
    return true;
  } catch (error) {
    if (currentRequest !== request) return false;
    console.warn("更新记录加载失败", error);
    loading.hidden = true;
    errorState.hidden = false;
    return false;
  }
}

document.querySelector("#news-retry").addEventListener("click", () => loadNews({ force: true }));
