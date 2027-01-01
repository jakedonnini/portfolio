/** Show or hide a card's second picture or video. */
export function reveal(card: Element, on: boolean) {
  const video = card.querySelector<HTMLVideoElement>("video.reveal");
  card.classList.toggle("revealing", on && !video);
  if (!video) return;
  if (!on) return video.pause();
  if (!video.src) video.src = video.dataset.src!;
  // Keep the still up until a frame is really playing, so there is never a black flash.
  video.play().then(() => card.classList.add("revealing")).catch(() => {});
}

/** Hover or focus on desktop; whichever card is in the middle of the screen on touch. */
export function revealOnHover(cards: Iterable<Element>) {
  const list = [...cards];
  if (matchMedia("(hover: hover)").matches) {
    for (const c of list) {
      c.addEventListener("pointerenter", () => reveal(c, true));
      c.addEventListener("pointerleave", () => reveal(c, false));
      c.addEventListener("focusin", () => reveal(c, true));
      c.addEventListener("focusout", () => reveal(c, false));
    }
  } else if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => reveal(e.target, e.isIntersecting)),
      { rootMargin: "-35% 0px -35% 0px" },
    );
    list.forEach((c) => io.observe(c));
  }
}
