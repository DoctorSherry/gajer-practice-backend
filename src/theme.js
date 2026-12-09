/* Shared look-and-feel tokens (brand deck colours + fonts) used by the app and the extra tabs. */
export const C = {
  ink: "#1E1B17",
  inkSoft: "#7A7267",
  paper: "#F5EFE3",
  card: "#FFFFFF",
  line: "#E3DCCF",
  teal: "#3A352E",      // primary accent — warm charcoal (echoes the brand's black-ink wordmark)
  tealDark: "#211D18",  // deepest charcoal — hover/emphasis, ledger totals, print headers
  tealSoft: "#EAE5DA",  // soft warm-grey background for selected/active rows
  amber: "#A9781F",     // rich gold — premium/emphasis accents (eyebrows, totals, templates)
  amberSoft: "#F3E7C4", // soft warm-gold background
  clay: "#B5715C",      // "highest cost" / alerts (brand dusty blush) — unchanged
  claySoft: "#F6E2DA",  // soft blush background — unchanged
  forest: "#15392F",    // deep brand green — navigation sidebar and the primary "go" colour
  forestSoft: "#E1EEE8",
  success: "#1B7A5A",   // reserved accent — "best value" and positive confirmations only
  successSoft: "#DCEFE6",
};
export const FONT_DISPLAY = '"Archivo", "Segoe UI", Helvetica, Arial, sans-serif';
export const FONT_ACCENT = '"Reckless Neue", "Cormorant Garamond", Georgia, serif'; // Reckless Neue is licensed — Cormorant is the stand-in until the font file is supplied
export const FONT_BODY = '"Inter", -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
export const FONT_MONO = '"IBM Plex Mono", SFMono-Regular, Consolas, Menlo, monospace';
export const money = (n) =>
  isFinite(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—";
