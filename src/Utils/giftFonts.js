// Gift card fonts are hosted by the plugin (public/css/booking-management-gift-fonts.css,
// families named "BM Gift Print <key>"). The API sends that stylesheet as
// font_css_url; without it the preview falls back to Arial/Georgia, so most
// fonts look the same. Loaded once per page, like v1's wp_enqueue_style.
const LINK_ID = "fx-gift-fonts-css";

export const loadGiftFontsCss = (url) => {
  if (!url || typeof document === "undefined") return;
  if (document.getElementById(LINK_ID)) return;
  const link = document.createElement("link");
  link.id = LINK_ID;
  link.rel = "stylesheet";
  link.href = url;
  document.head.appendChild(link);
};

// font_family from the API is already a CSS list ("BM Gift Print lato, Arial,
// sans-serif"); a single name is quoted and given a fallback.
export const giftFontFamily = (family, fallback = "'DM Sans', sans-serif") => {
  const value = String(family || "").trim();
  if (!value) return fallback;
  if (value.includes(",")) return value;
  return `'${value.replace(/'/g, "")}', ${fallback}`;
};
