import axiosInstance from "./Interceptor";
import { decodeHtml } from "./Functions";
import { __ } from "../i18n";
import { setBookingCoupons, setCouponlist } from "../store/step1Slice";

/**
 * Applies one coupon to an existing booking via POST /apply-coupon and
 * returns the cart updated with the discounted totals, or the API's error.
 */
export const applyCouponToBooking = async (bookingKey, code, cart) => {
  const { data: response } = await axiosInstance.post("/apply-coupon", {
    booking_key: bookingKey,
    coupon_code: code,
  });
  const result = response?.data;
  if (response?.status != 200 || result?.status != true) {
    return {
      ok: false,
      error:
        decodeHtml(result?.error || result?.message || "") ||
        __("Failed to apply coupon"),
    };
  }
  return { ok: true, cart: cartWithCouponTotals(cart, result) };
};

/**
 * Removes one applied coupon from a booking via POST /coupon-removal and
 * returns the cart with the new totals and the coupons still applied, or the
 * error. The response carries amount/total (new total), discount /
 * coupon_discount (what's left of the discount) and value (coupons left).
 */
export const removeCouponFromBooking = async (bookingKey, code, cart) => {
  const { data: response } = await axiosInstance.post("/coupon-removal", {
    booking_key: bookingKey,
    coupon_code: code,
  });
  const result = response?.data;
  if (response?.status != 200 || result?.status != true) {
    return {
      ok: false,
      error:
        decodeHtml(result?.error || result?.message || "") ||
        __("Unable to remove the coupon"),
    };
  }
  const sameCode = (other) =>
    String(other || "").toLowerCase() === String(code).toLowerCase();
  const remaining = Array.isArray(result?.value)
    ? result.value.map((item) => item?.code).filter(Boolean)
    : (cart?.coupon_codes || []).filter((item) => !sameCode(item));
  const discount = Math.max(0, Number(result?.discount) || 0);
  return {
    ok: true,
    remaining,
    cart: {
      ...cart,
      total: result?.amount ?? cart?.total,
      total_formatted: result?.total || cart?.total_formatted,
      discount,
      discount_formatted: discount > 0 ? result?.coupon_discount || "" : "",
      coupon_codes: remaining,
    },
  };
};

/**
 * Order-summary fields from an /apply-coupon result:
 * discount (number, used to decide whether to show the discount rows),
 * discount_formatted / subtotal / total_formatted (display text) and the
 * applied coupon codes.
 */
export const cartWithCouponTotals = (cart, result) => ({
  ...cart,
  total: result?.amount ?? cart?.total,
  total_formatted: result?.total ?? cart?.total_formatted,
  discount: Number(result?.discount ?? result?.checkout_discount) || 0,
  discount_formatted: result?.coupon_discount || "",
  subtotal: result?.original_data?.subtotal || cart?.subtotal,
  coupon_codes: Array.isArray(result?.applied)
    ? result.applied.map((item) => item?.code).filter(Boolean)
    : result?.code
      ? [result.code]
      : cart?.coupon_codes || [],
});

/** The cart without any coupon discount (the booking it was applied to is gone). */
export const cartWithoutCoupons = (cart) => ({
  ...cart,
  discount: 0,
  discount_formatted: "",
  coupon_codes: [],
});

/**
 * Forgets every applied or pending coupon. Called when the service changes:
 * the new booking has no discount and the user must apply the coupon again.
 */
export const clearCoupons = (dispatch) => {
  dispatch(setCouponlist([]));
  dispatch(setBookingCoupons({ bookingKey: null, codes: [] }));
};

/**
 * Forgets only the coupons applied to a booking (checkout page). Called when
 * the service or order changes: that booking's discount no longer applies.
 * Coupons checked on the date screen are kept — they aren't tied to a booking
 * and are applied to whatever gets booked (at checkout / payment).
 */
export const clearBookingCoupons = (dispatch) => {
  dispatch(setBookingCoupons({ bookingKey: null, codes: [] }));
};

/** Purchase kind the coupon preflight checks against, from the current flow. */
export const purchaseKindFor = (gift, openDatePurchase) =>
  openDatePurchase ? "open_date" : gift ? "gift" : "normal";

const couponPreflightUrl = () =>
  String(axiosInstance.defaults.baseURL || "").replace(
    /\/booking\/v1\/?$/,
    "/bm-coupons/v1/preflight",
  );

const firstError = (body) =>
  decodeHtml(
    []
      .concat(body?.error ?? [])
      .filter(Boolean)
      .join(" ") ||
      body?.message ||
      "",
  );

/**
 * POST bm-coupons/v1/preflight: checks the rules known before a cart exists
 * (exists, active, valid for this purchase kind, dates). It never applies a
 * discount; /apply-coupon on the prepared cart stays the final check.
 * Returns { ok, message } or { ok: false, error }.
 */
export const preflightCoupon = async (code, purchaseKind) => {
  try {
    const { data: body } = await axiosInstance.post(couponPreflightUrl(), {
      coupon_code: code,
      purchase_kind: purchaseKind,
    });
    if (body?.status === true) {
      return { ok: true, message: decodeHtml(body?.message || "") };
    }
    return {
      ok: false,
      error: firstError(body) || __("Failed to apply coupon"),
    };
  } catch (error) {
    const body = error?.response?.data ?? error?.data;
    return {
      ok: false,
      error: firstError(body) || __("Failed to apply coupon"),
    };
  }
};
