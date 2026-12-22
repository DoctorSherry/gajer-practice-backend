/* A tiny "where to land" note that Pep leaves when he opens a page, so the page can jump straight to
   the right month or doctor. It is read by the page as it opens (or right away if it is already open)
   and forgotten after a few seconds. Nothing is stored anywhere. */
import { useEffect } from "react";

let pending = null;

export function setPepLink(link) {
  pending = { ...link, at: Date.now() };
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("pep-link", { detail: pending }));
}

export function peekPepLink() {
  return pending && Date.now() - pending.at < 4000 ? pending : null;
}

/** Calls fn(link) when the page opens with a fresh link, and whenever Pep sends a new one. */
export function usePepLink(fn) {
  useEffect(() => {
    const now = peekPepLink();
    if (now) setTimeout(() => fn(now), 0);
    const on = (e) => fn(e.detail);
    window.addEventListener("pep-link", on);
    return () => window.removeEventListener("pep-link", on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
