import { Mail, Printer } from "lucide-react";
import { getLanguageTag, __ } from "../i18n";

// Shared by the gift card shortcode (#react_sgbm_gift_card, SgbmGiftCard.jsx)
// and its steps (GiftCardSelect.jsx, GiftCardPersonalise.jsx, GiftCardParts.jsx).

// The shortcode's steps (step1.step), in order (GiftCardSteps.jsx).
export const GIFT_CARD_STEP_NAMES = [
  "giftcardstep",
  "personalisestep",
  "checkoutstep",
  "paymentstep",
];

// Colours the visitor can choose for the card (Personalise step).
export const PREVIEW_COLORS = ["#2e7380", "#9c7a52", "#26303b", "#a8586a"];

// The server accepts any "#rrggbb" colour (BM_Gift_Card_Service::normalize_color).
export const isHexColor = (value) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

// Black or white text, whichever reads better on the colour; same formula as
// BM_Gift_Card_Service::text_color so the preview matches the issued card.
export const cardTextColor = (color) => {
  if (!isHexColor(color)) return "#ffffff";
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.04045
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05)
    ? "#000000"
    : "#ffffff";
};

// "€100" for whole amounts, "€75.50" otherwise, in the page's language.
export const formatMoney = (value, currency) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "";
  const whole = Number.isInteger(amount);
  try {
    return new Intl.NumberFormat(getLanguageTag(), {
      style: "currency",
      currency,
      ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
};

export const isEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim());

// How the card can be sent (Personalise step), with its icon and texts. The
// values are the native checkout's gift_delivery targets; both are emailed
// as soon as the payment is complete.
export const getDeliveryOptions = () => [
  {
    value: "recipient_email",
    icon: Mail,
    title: __("Email the recipient"),
    text: __("Sent as soon as the payment is complete"),
  },
  {
    value: "purchaser_email",
    icon: Printer,
    title: __("Send it to me"),
    text: __("We email you a PDF to print or share"),
  },
];

// Colour of the drawn card picture when a card has no image (the native
// catalogue's default card colour).
export const DEFAULT_CARD_COLOR = "#2f6f7a";

// Cards per page on step 1 when /gift-cards sends no per_page.
export const CARDS_PER_PAGE = 9;

const toAmount = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

// Message fonts from /gift-cards: { key, label, family }.
export const normalizeFonts = (fonts) =>
  (Array.isArray(fonts) ? fonts : [])
    .filter((font) => font && typeof font === "object" && font.key)
    .map((font) => ({
      key: String(font.key),
      label: String(font.label || font.key),
      family: String(font.family || ""),
    }));

/**
 * One card from GET /gift-cards (class-booking-api.php get_gift_cards), in
 * the shape the steps use. meta: the list's shared data (business_name,
 * fonts, font_css_url). Returns null for a card with no usable amount.
 */
export const normalizeGiftCard = (card, meta = {}) => {
  if (!card || typeof card !== "object") return null;
  const listed = Array.isArray(card.amounts) ? card.amounts : [];
  const formatted = Array.isArray(card.amounts_formatted)
    ? card.amounts_formatted
    : [];
  const amounts = [];
  const amountsFormatted = [];
  listed.forEach((value, index) => {
    const amount = toAmount(value);
    if (amount === null) return;
    amounts.push(amount);
    amountsFormatted.push(String(formatted[index] ?? ""));
  });

  const custom = card.custom_amount;
  const customMin = toAmount(custom?.min);
  const customAmount =
    custom && customMin !== null
      ? {
          min: customMin,
          max: toAmount(custom.max),
          step: toAmount(custom.step) ?? 0.01,
          minFormatted: String(custom.min_formatted ?? ""),
          maxFormatted:
            custom.max_formatted == null ? "" : String(custom.max_formatted),
        }
      : null;
  if (!amounts.length && !customAmount) return null;

  return {
    id: Number(card.id),
    name: String(card.name ?? ""),
    description: String(card.description ?? ""),
    // HTML (wp_kses_post on the server); sanitize again before rendering.
    details: String(card.details ?? ""),
    currency: String(card.currency ?? ""),
    amounts,
    amountsFormatted,
    customAmount,
    // 0 = no expiry.
    expiryDays: Math.max(0, parseInt(card.expiry_days, 10) || 0),
    image: String(card.image_url ?? ""),
    color: DEFAULT_CARD_COLOR,
    // false: priced in another currency than the store's; listed, not sold.
    purchasable: card.purchasable !== false,
    // Printed on the card preview (business profile, from /gift-cards).
    businessName: String(meta.business_name ?? ""),
    // Message fonts the buyer can choose, and the stylesheet with them.
    fonts: normalizeFonts(meta.fonts),
    fontCssUrl: String(meta.font_css_url ?? ""),
  };
};

// A card's amount as text: the server's formatting for its listed amounts and
// custom limits (store price format), the page's own for a typed amount.
export const formatCardAmount = (card, value) => {
  const amount = Number(value);
  const index = card.amounts?.indexOf(amount) ?? -1;
  if (index >= 0 && card.amountsFormatted?.[index]) {
    return card.amountsFormatted[index];
  }
  if (card.customAmount?.min === amount && card.customAmount.minFormatted) {
    return card.customAmount.minFormatted;
  }
  if (card.customAmount?.max === amount && card.customAmount.maxFormatted) {
    return card.customAmount.maxFormatted;
  }
  return formatMoney(amount, card.currency);
};

const escapeXml = (text) =>
  String(text).replace(
    /[<>&"']/g,
    (char) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[char],
  );

// Drawn picture for a card without an image: a tilted gift card on the
// card's colour.
export const giftCardArt = (color) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><rect width="400" height="260" fill="${color}"/><g transform="rotate(-6 200 130)"><rect x="105" y="78" width="190" height="118" rx="12" fill="#000" fill-opacity=".3"/><rect x="105" y="68" width="190" height="118" rx="12" fill="#000" fill-opacity=".2"/><text x="127" y="112" fill="#fff" fill-opacity=".8" font-family="Arial, sans-serif" font-size="12" font-weight="700" letter-spacing="2">${escapeXml(__("Gift card").toUpperCase())}</text><text x="125" y="160" fill="#fff" font-family="Arial, sans-serif" font-size="42" font-weight="700">${escapeXml(__("Gift"))}</text></g></svg>`,
  )}`;

// Lowest amount the visitor can buy, for "from €10".
export const fromAmount = (card) =>
  Math.min(...card.amounts, card.customAmount?.min ?? Infinity);

// A custom amount within the card's limits (no maximum when max is null), in
// whole steps of the currency (0.01 for EUR, 1 for JPY).
export const isValidCustom = (card, raw) => {
  if (!card.customAmount || String(raw).trim() === "") return false;
  const value = Number(raw);
  const { min, max, step = 0.01 } = card.customAmount;
  const steps = value / step;
  return (
    Number.isFinite(value) &&
    value >= min &&
    (max == null || value <= max) &&
    Math.abs(Math.round(steps) - steps) < 1e-6
  );
};
