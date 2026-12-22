// Turns a FlexiCart recovery result (docs/v2-cart-recovery.md) into the
// Redux state of one booking flow, so the visitor lands on checkout with the
// same service, date, slot, extras, order summary and billing details.

import moment from "moment";
import {
  setDate,
  setGift,
  setOpenDatePurchase,
  setStep,
  setLoading,
  setReceiverInfo,
  setGiftCustomization,
} from "../store/step1Slice";
import {
  setCapacity,
  setCart,
  setService,
  setTimeslot,
} from "../store/step2Slice";
import {
  setBookingkey,
  setExtra,
  setExtracapacity,
  setHasExtras,
} from "../store/step3Slice";
import { setRecoveredCustomer } from "../store/step4Slice";
import { __, getLanguageTag } from "../i18n";
import axiosInstance from "./Interceptor";
import { decodeHtml } from "./Functions";
import { findExtraTime } from "./extraTimes";
import { giftStateFromRecovery } from "./giftCheckout";

const truthy = (value) =>
  value === true || value === 1 || value === "1" || value === "true";

const positiveNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

/** "1,2" / [1, 2] / "" / null -> ["1", "2"] (the parent may send CSV fields). */
const toList = (value) => {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (value === null || value === undefined) return [];
  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "" && item !== "null");
};

/**
 * Formats money like the booking API does. template: a price the API
 * formatted (e.g. "€60,00"); its symbol position and decimal separator are
 * reused, as on the thank-you pages. Without one: Intl in the page language.
 */
export const formatMoney = (amount, currency, template = "") => {
  const number = Number(amount) || 0;
  const sample = decodeHtml(String(template || ""));
  const firstDigit = sample.search(/\d/);
  if (firstDigit >= 0) {
    const lastDigit = Math.max(
      ...Array.from({ length: 10 }, (_, digit) =>
        sample.lastIndexOf(String(digit)),
      ),
    );
    const commaDecimal = sample.lastIndexOf(",") > sample.lastIndexOf(".");
    const formatted = new Intl.NumberFormat(commaDecimal ? "de-DE" : "en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(number);
    return `${sample.slice(0, firstDigit)}${formatted}${sample.slice(lastDigit + 1)}`;
  }
  try {
    if (currency) {
      return new Intl.NumberFormat(getLanguageTag(), {
        style: "currency",
        currency,
      }).format(number);
    }
  } catch {
    /* not an ISO currency code: plain number below */
  }
  return new Intl.NumberFormat(getLanguageTag(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number);
};

const isGiftSelection = (selection) =>
  truthy(selection.gift) ||
  truthy(selection.is_gift) ||
  selection.booking_mode === "gift";

const isOpenDateSelection = (selection) =>
  truthy(selection.is_open_date_purchase) ||
  selection.purchase_kind === "open_date";

const bundleComponentLine = (component, date, money) => {
  const lineTotal =
    component?.line_total ?? component?.total ?? component?.amount ?? null;
  return {
    bundle_item_id: component?.bundle_item_id ?? component?.id,
    service_id: component?.service_id,
    component_position: component?.component_position,
    component_label: component?.component_label || component?.label || "",
    service_name: component?.service_name || component?.name || "",
    quantity: component?.quantity,
    date: component?.date || date || "",
    slot_label: component?.slot_label || component?.time_slot || "",
    from: component?.from || "",
    to: component?.to || "",
    line_total_formatted:
      component?.line_total_formatted ||
      (lineTotal !== null ? money(lineTotal) : ""),
  };
};

/**
 * Order summary (step2.cart) from the parent checkout summary. priceTemplate:
 * see formatMoney (the summary has plain numbers only).
 */
export const buildRecoveredCart = (recovery, priceTemplate = "") => {
  const selection = recovery?.selection || {};
  const products = Array.isArray(recovery?.cart?.product)
    ? recovery.cart.product
    : [];
  const [main = {}, ...extras] = products;
  const currency = main.currency || extras[0]?.currency || "";
  const money = (amount) => formatMoney(amount, currency, priceTemplate);
  const pricing = { ...(recovery?.cart || {}), ...(recovery?.pricing || {}) };
  const bundleId = positiveNumber(selection.selected_bundle_id);
  const virtualServiceId = positiveNumber(
    selection.selected_virtual_service_id,
  );
  const quantity =
    positiveNumber(main.quantity) ||
    positiveNumber(selection.total_service_booking);

  const serviceLine = {
    id: Number(selection.service_id) || selection.service_id,
    name: main.name || "",
    price: main.base_price,
    total: main.amount,
    total_formatted: money(main.amount),
    slot: bundleId > 0 ? "" : selection.time_slot || "",
    capacity: quantity,
    date: selection.date || "",
    booked_quantity: quantity,
    bundle_id: bundleId > 0 ? bundleId : null,
    bundle_quantity: bundleId > 0 ? quantity : undefined,
    product_type: virtualServiceId > 0 ? "virtual_service" : "service",
    product_id: virtualServiceId > 0 ? virtualServiceId : selection.service_id,
    virtual_service_id: virtualServiceId || null,
    selected_virtual_service_id: virtualServiceId || null,
    components: Array.isArray(main.virtual_components)
      ? main.virtual_components
      : [],
    selected_component_slots: Array.isArray(selection.selected_component_slots)
      ? selection.selected_component_slots
      : [],
    bundle_components: Array.isArray(main.bundle_components)
      ? main.bundle_components.map((component) =>
          bundleComponentLine(component, selection.date, money),
        )
      : [],
    participant_guests: Array.isArray(selection.capacity_guests)
      ? selection.capacity_guests
      : [],
    capacity_component_guests:
      selection.capacity_component_guests &&
      typeof selection.capacity_component_guests === "object"
        ? selection.capacity_component_guests
        : {},
    line_key: selection.capacity_line_key || "",
  };

  // Chosen extra times sent with /addtocart, by "{type}:{id}:parent:{parent}".
  const extraTimes =
    !isGiftSelection(selection) &&
    selection.capacity_extra_times &&
    typeof selection.capacity_extra_times === "object"
      ? selection.capacity_extra_times
      : {};
  const selectedExtraIds = toList(selection.extra_svc_ids);
  const selectedExtraParents = toList(selection.extra_parent_service_ids);
  const extraLines = extras.map((extra) => {
    const type = extra.extra_type || "local";
    const index = selectedExtraIds.indexOf(String(extra.id));
    const parent =
      Number(selectedExtraParents[index]) || Number(selection.service_id) || 0;
    const time = findExtraTime(extraTimes, type, extra.id, parent);
    return {
      id: Number(extra.id) || extra.id,
      name: extra.name || "",
      price: extra.base_price,
      total: extra.amount,
      total_formatted: money(extra.amount),
      slot: time,
      capacity: extra.quantity,
      extra_type: type,
      extra_parent_service_id: parent,
      extra_time: time,
      extra_time_key: time ? `${type}:${extra.id}:parent:${parent}` : "",
    };
  });

  const discount = positiveNumber(pricing.discount);
  const optionId = positiveNumber(selection.option_value_ids);
  const option = Array.isArray(recovery?.cart?.selected_options)
    ? recovery.cart.selected_options[0]
    : null;

  return {
    service: [serviceLine],
    extra: extraLines,
    total: pricing.total,
    total_formatted: money(pricing.total),
    subtotal: money(pricing.subtotal ?? pricing.total),
    discount,
    discount_formatted: discount > 0 ? money(discount) : "",
    coupon_codes: [],
    service_option: optionId || null,
    service_option_details:
      optionId && option ? { ...option, id: option.id ?? optionId } : null,
  };
};

/**
 * A price formatted by the booking API for the restored service, used as the
 * template for the order summary. "" when it can't be loaded.
 */
export const loadPriceTemplate = async (recovery) => {
  const selection = recovery?.selection || {};
  const bundleId = positiveNumber(selection.selected_bundle_id);
  const params = new URLSearchParams({
    service_id: String(selection.service_id ?? ""),
    capacity: String(positiveNumber(selection.total_service_booking) || 1),
    date: selection.date || moment().format("YYYY-MM-DD"),
    extra_id: "null",
    extra_capacity: "0",
    extra_types: "",
    is_bundle: bundleId > 0 ? "true" : "false",
    bundle_id: String(bundleId),
    service_option_id: String(positiveNumber(selection.option_value_ids)),
    selected_virtual_service_id: String(
      positiveNumber(selection.selected_virtual_service_id),
    ),
    gift: isGiftSelection(selection) ? "true" : "false",
  });
  try {
    const { data } = await axiosInstance.get(`/price-format?${params}`);
    return String(data?.data?.total_formated || "");
  } catch {
    return "";
  }
};

// Open-date purchases use the gift model internally (booking_mode "gift") but
// never need a recipient or card (docs/open-date-recovery.md).
const isOpenDateRecovery = (recovery) =>
  truthy(recovery?.is_open_date_purchase) ||
  isOpenDateSelection(recovery?.selection || {});

/**
 * Whether the restored flow goes through the gift card customization step.
 * Restored gifts always do: the visitor checks the prefilled card, and the
 * step loads the template details the card preview needs.
 */
export const needsGiftCustomization = (recovery) =>
  isGiftSelection(recovery?.selection || {}) && !isOpenDateRecovery(recovery);

/** The gift draft captured before the cart was abandoned, or null. */
const restoredGift = (recovery) =>
  needsGiftCustomization(recovery)
    ? giftStateFromRecovery(recovery?.gift_checkout)
    : null;

/**
 * Replaces the flow's booking with the recovered one. The store must have
 * finished rehydrating. Old checkout/payment keys are dropped by the reset and
 * never restored.
 */
export const applyRecoveryToStore = (store, recovery, priceTemplate = "") => {
  const { dispatch } = store;
  const selection = recovery?.selection || {};
  const openDate = isOpenDateRecovery(recovery);
  const gift = isGiftSelection(selection) || openDate;
  const extraIds = toList(selection.extra_svc_ids);
  const extraQuantities = toList(selection.no_of_persons);
  const date =
    selection.date ||
    recovery?.cart?.service_date ||
    moment().format("YYYY-MM-DD");

  // Only this flow's store: its previous booking, coupons and payment state.
  dispatch({ type: "app/reset" });
  dispatch(setGift(gift));
  dispatch(setOpenDatePurchase(openDate));
  dispatch(setDate(date));
  dispatch(setService(Number(selection.service_id) || selection.service_id));
  dispatch(setTimeslot(selection.time_slot || ""));
  dispatch(setCapacity(positiveNumber(selection.total_service_booking)));
  dispatch(setExtra(extraIds.length > 0 ? extraIds.join(",") : null));
  dispatch(
    setExtracapacity(extraIds.length > 0 ? extraQuantities.join(",") : 0),
  );
  dispatch(setHasExtras(extraIds.length > 0 ? true : null));
  dispatch(setBookingkey(recovery.booking_key));
  dispatch(setCart(buildRecoveredCart(recovery, priceTemplate)));
  dispatch(setRecoveredCustomer(recovery.customer || null));
  // Gift recipient, card and delivery, before capture resumes, so the empty
  // initial form never overwrites the saved draft.
  const giftDraft = restoredGift(recovery);
  if (giftDraft) {
    dispatch(setReceiverInfo(giftDraft.receiverInfo));
    dispatch(setGiftCustomization(giftDraft.giftCustomization));
  }
  dispatch(setLoading(false));
  dispatch(
    setStep(
      needsGiftCustomization(recovery)
        ? "customizestep"
        : recovery.next_step || "checkoutstep",
    ),
  );
};

/**
 * What to tell the visitor when a recovery link fails (docs/v2-cart-recovery.md,
 * "Error handling"). retry: the link may still work (keep it in the URL and
 * offer to reload); otherwise the link is spent and a new booking is needed.
 */
export const recoveryFailure = (result) => {
  const status = Number(result?.status) || 0;
  const code = String(result?.code || "").replace(/^flexicart_/, "");
  if (status === 400) {
    return { text: __("This booking link is not valid."), retry: false };
  }
  // Opted out ("No thanks") in this browser, or a logged-in user whose role
  // FlexiCart excludes from tracking: the link itself is still valid.
  if (status === 403 && code === "recovery_disabled") {
    return {
      text: __(
        "This booking link can't be restored in this browser because cart saving is turned off here. Please start a new booking.",
      ),
      retry: false,
    };
  }
  if (status === 403) {
    return {
      text: __(
        "This booking link has expired or can no longer be used. Please start a new booking.",
      ),
      retry: false,
    };
  }
  if (status === 410) {
    return {
      text: __(
        "This booking is no longer available. Please start a new booking.",
      ),
      retry: false,
    };
  }
  if (status === 409 && code === "recovery_busy") {
    return {
      text: __(
        "We are still restoring your booking. Please try again in a moment.",
      ),
      retry: true,
    };
  }
  if (status === 409 && code === "cart_changed") {
    return {
      text: __(
        "Your booking changed while we were restoring it. Please try again or start a new booking.",
      ),
      retry: true,
    };
  }
  if (status === 409) {
    return {
      text: __(
        "The saved service, date or time is no longer available. Please choose them again.",
      ),
      retry: false,
    };
  }
  if (code === "recovery_unavailable") {
    return {
      text: __(
        "Booking recovery is not available. Please start a new booking.",
      ),
      retry: false,
    };
  }
  return {
    text: __("We couldn't restore your booking. Please try again."),
    retry: true,
  };
};

/** Notices to show once a booking was restored (warnings + gift step). */
export const recoveryNotices = (recovery) => {
  const warnings = Array.isArray(recovery?.warnings) ? recovery.warnings : [];
  const notices = [];
  if (warnings.includes("price_changed")) {
    notices.push(
      __(
        "The price of your booking has changed since your last visit. Please check the new total before paying.",
      ),
    );
  }
  if (warnings.includes("coupon_not_applied")) {
    notices.push(
      __("The discount from your email could not be applied to this booking."),
    );
  }
  if (needsGiftCustomization(recovery)) {
    notices.push(
      restoredGift(recovery)
        ? __("Please check your gift card details before paying.")
        : __("Please personalise your gift card again before paying."),
    );
  }
  return notices;
};
