const artwork = document.querySelector("#site-background-artwork");
const image = artwork?.querySelector("img");
const mobileArtworkQuery = window.matchMedia("(max-width: 1024px)");
let fallbackAttempted = false;
let preparedSrc = "";

function waitForImage() {
  if (!image || image.complete) return Promise.resolve();
  return new Promise(resolve => {
    image.addEventListener("load", resolve, { once: true });
    image.addEventListener("error", resolve, { once: true });
  });
}

function useFallbackArtwork() {
  fallbackAttempted = true;
  artwork.querySelectorAll("source").forEach(source => { source.media = "not all"; });
  image.src = mobileArtworkQuery.matches
    ? "./assets/img/title-mobile-night.webp"
    : "./assets/img/title-desktop-night.webp";
}

export async function prepareSiteBackground() {
  if (!image) return;
  await waitForImage();
  if (!image.naturalWidth && !fallbackAttempted) {
    useFallbackArtwork();
    await waitForImage();
  }
  if (image.naturalWidth) {
    const currentSrc = image.currentSrc || image.src;
    if (preparedSrc === currentSrc) return;
    await Promise.race([
      image.decode().catch(() => {}),
      new Promise(resolve => window.setTimeout(resolve, 3000))
    ]);
    preparedSrc = currentSrc;
  }
}

document.querySelector("[data-home-scroll]")?.addEventListener("click", () => {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  document.querySelector(".series-section")?.scrollIntoView({ behavior, block: "start" });
});
