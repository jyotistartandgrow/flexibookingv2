import { CalendarDays, Mail, Printer } from "lucide-react";
import { getLanguageTag, __ } from "../i18n";

// Shared by the gift card page steps (GiftCard.jsx, GiftCardPersonalise.jsx,
// GiftCardCheckout.jsx).

// Business name printed on the card preview.
export const BUSINESS_NAME = "[SPA NAME]";

// Colours the visitor can choose for the card (Personalise step).
export const PREVIEW_COLORS = ["#2e7380", "#9c7a52", "#26303b", "#a8586a"];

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

// "YYYY-MM-DD" for tomorrow, the first day a card can be emailed on.
export const tomorrow = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// How the card can be sent (Personalise step), with its icon and texts.
export const getDeliveryOptions = () => [
  {
    value: "now",
    icon: Mail,
    title: __("Email now"),
    text: __("Arrives in a few minutes"),
  },
  {
    value: "date",
    icon: CalendarDays,
    title: __("Email on a date"),
    text: __("Ideal for birthdays and occasions"),
  },
  {
    value: "print",
    icon: Printer,
    title: __("Print at home"),
    text: __("We email you a PDF"),
  },
];
