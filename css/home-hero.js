const artwork = document.querySelector("#home-artwork");
const image = artwork?.querySelector("img");
const mobileQuery = window.matchMedia("(max-width: 767px)");
const shortLandscapeQuery = window.matchMedia("(orientation: landscape) and (max-height: 500px)");
let fallbackAttempted = false;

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
  image.src = mobileQuery.matches && !shortLandscapeQuery.matches
    ? "./assets/img/title-mobile-night.webp"
    : "./assets/img/title-desktop-night.webp";
}

export async function prepareHomeArtwork() {
  if (!image) return;
  await waitForImage();
  if (!image.naturalWidth && !fallbackAttempted) {
    useFallbackArtwork();
    await waitForImage();
  }
  if (image.naturalWidth) {
    await Promise.race([
      image.decode().catch(() => {}),
      new Promise(resolve => window.setTimeout(resolve, 3000))
    ]);
  }
}

document.querySelector("[data-home-scroll]")?.addEventListener("click", () => {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  document.querySelector(".series-section")?.scrollIntoView({ behavior, block: "start" });
});
