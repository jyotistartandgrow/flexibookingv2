import axiosInstance from "./Interceptor";

// Gift card credit at checkout: a gift card code (FLEXIGC…) pays all or part
// of a booking, as the native checkout's "Have a gift card?" panel. The
// server keeps the credit with the booking key (reserved for 30 minutes) and
// charges only the remaining amount at payment. Not for gift card purchases.
//
// Server answers (/gift-card-credit): { available, applied, credit,
// maximum_credit, amount_step, available_balance, projected_balance,
// remaining_due, currency, code_suffix, payment_pending, … }, each amount
// also as <name>_formatted.

const query = (bookingKey) =>
  `/gift-card-credit?booking_key=${encodeURIComponent(bookingKey)}`;

/** The credit used for this booking (and whether gift cards can be used). */
export async function fetchGiftCardCredit(bookingKey) {
  const { data } = await axiosInstance.get(query(bookingKey));
  return data?.data || { available: false, applied: false };
}

/**
 * Apply a code ({ code }) or change the amount used ({ amount }; amount null:
 * as much as the card and the order allow).
 */
export async function applyGiftCardCredit(bookingKey, { code, amount } = {}) {
  const { data } = await axiosInstance.post("/gift-card-credit", {
    booking_key: bookingKey,
    ...(code !== undefined ? { code } : {}),
    ...(amount !== undefined ? { amount } : {}),
  });
  return data?.data;
}

/** Stop using the gift card for this booking. */
export async function removeGiftCardCredit(bookingKey) {
  const { data } = await axiosInstance.delete(query(bookingKey));
  return data?.data;
}

/** Credit for this booking from the store value, else null. */
export const creditForBooking = (credit, bookingKey) =>
  credit && bookingKey && credit.bookingKey === bookingKey ? credit : null;

/** The gift card pays the whole order: nothing left to pay online. */
export const creditCoversOrder = (credit) =>
  Boolean(credit?.applied) && Number(credit.remaining_due) <= 0;

/**
 * Payment choices allowed with gift card credit: card payment (Stripe) for
 * the whole remaining amount, as on the native checkout.
 */
export const isCreditPaymentCard = (card) =>
  Boolean(card) &&
  card.id !== "partial_payment" &&
  card.choice !== "partial_payment" &&
  (card.gateway === "stripe" || (!card.gateway && card.method === "online"));

/** Server error message (WordPress REST error or V2 body), if any. */
export const creditErrorMessage = (error, fallback) =>
  error?.data?.message || error?.response?.data?.message || fallback;

/** Server error code (e.g. bm_gift_card_reapply), if any. */
export const creditErrorCode = (error) =>
  error?.data?.code || error?.response?.data?.code || "";
