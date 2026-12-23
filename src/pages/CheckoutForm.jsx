import React, { useState } from "react";
import { CardElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { useSelector, useDispatch } from "react-redux";
import {
  decodeHtml,
  formatSelectedComponentSlots,
  toPlainText,
} from "../Utils/Functions";
import axiosInstance from "../Utils/Interceptor";
import Swal from "sweetalert2";
import { setStep, setLoading } from "../store/step1Slice";
import {
  setCheckoutkey,
  setPaymentstring,
  setSessionExpired,
} from "../store/step4Slice";
import CountdownTimer from "./CountdownTimer";
import { useNavigate } from "react-router-dom";
import moment from "moment";
import { __, sprintf } from "../i18n";
import { useRegionalPreferences } from "../Utils/regionalPreferences";
import { creditForBooking } from "../Utils/giftCardCredit";

// A PaymentIntent that reached one of these is paid for as far as the booking
// is concerned (`requires_capture` = authorised, captured later by the server).
const SUCCESS_INTENT_STATUSES = ["succeeded", "requires_capture"];
// Stripe API versions older than 2019-02-11 call this state
// `requires_source_action`; current versions call the same state
// `requires_action`. Accept both so a 3DS/SCA step is never missed.
const ACTION_INTENT_STATUSES = ["requires_action", "requires_source_action"];
// States where the intent still has to be confirmed from the browser.
const CONFIRMABLE_INTENT_STATUSES = [
  "requires_payment_method",
  "requires_source",
];

const normalizeStatus = (status) =>
  String(status ?? "")
    .trim()
    .toLowerCase();

// The client secret can arrive HTML-escaped or wrapped in an object; Stripe
// needs the exact `pi_..._secret_...` string or the lookup silently fails.
const extractClientSecret = (payload) => {
  const raw =
    typeof payload === "string"
      ? payload
      : (payload?.client_secret ??
        payload?.clientSecret ??
        payload?.data ??
        "");
  if (typeof raw !== "string" || raw.trim() === "") return "";
  const value = decodeHtml(raw).trim();
  return value.includes("_secret_") ? value : "";
};

// Stripe billing_details from the checkout's billing fields (saved as
// step4.billingDetails): sgbm_field_1/2 first/last name, 3 email, 4 phone,
// 5 address, 6 city, 7 state, 8 country, 9 postcode. Empty values are left
// out. Stripe needs a name and address on the payment method for e.g.
// India-registered accounts charging foreign cards (export rules).
const toStripeBillingDetails = (billing = {}, fallbackCountry = "") => {
  const clean = (value) => String(value ?? "").trim() || undefined;
  const phone = clean(billing.sgbm_field_4);
  const address = {
    line1: clean(billing.sgbm_field_5),
    city: clean(billing.sgbm_field_6),
    state: clean(billing.sgbm_field_7),
    postal_code: clean(billing.sgbm_field_9),
    country: clean(billing.sgbm_field_8 || fallbackCountry)?.toUpperCase(),
  };
  const details = {
    name: clean(
      [billing.sgbm_field_1, billing.sgbm_field_2]
        .map((part) => String(part ?? "").trim())
        .filter(Boolean)
        .join(" "),
    ),
    email: clean(billing.sgbm_field_3),
    phone: phone && !phone.startsWith("+") ? `+${phone}` : phone,
    address: Object.values(address).some(Boolean) ? address : undefined,
  };
  return Object.fromEntries(
    Object.entries(details).filter(([, value]) => value !== undefined),
  );
};

export default function CheckoutForm() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const stripe = useStripe();
  const elements = useElements();
  const cart = useSelector((state) => state.step2.cart);
  const bookingKey = useSelector((state) => state.step3.bookingkey);
  // Gift card credit pays part of the order: the card is charged the rest
  // (the server works out the amount; this is the label).
  const giftCardCredit = creditForBooking(
    useSelector((state) => state.step1.giftCardCredit),
    bookingKey,
  );
  const payLabel = giftCardCredit?.applied
    ? giftCardCredit.remaining_due_formatted
    : cart.total_formatted;
  const checkoutKey = useSelector((state) => state.step4.checkoutkey);
  const sessionExpired = useSelector((state) => state.step4.session_expired);
  const loading = useSelector((state) => state.step1.loading);
  const gift = useSelector((state) => state.step1.gift);
  const giftcardpurchase = useSelector((state) => state.step1.giftcardpurchase);
  // A gift card (balance) is a gift purchase too: the server then skips the
  // service availability check, which a gift card has no service for.
  const giftPurchase = Boolean(gift || giftcardpurchase);
  const opendatepurchase = useSelector((state) => state.step1.opendatepurchase);
  const redeemBooking = useSelector((state) => state.step1.redeemBooking);
  const voucher = useSelector((state) => state.step1.voucher);
  const date = useSelector((state) => state.step1.date);
  const slot = useSelector((state) => state.step3.slot);
  const redeemBundleSlots = useSelector(
    (state) => state.step3.redeemBundleSlots,
  );
  const redeemParticipants = useSelector(
    (state) => state.step3.redeemParticipants,
  );
  const voucherDetail = useSelector((state) => state.step3.voucherdetail);
  const billingDetails = useSelector((state) => state.step4.billingDetails);
  // Defaults from /settings regional_preferences (country).
  const { country: siteCountry } = useRegionalPreferences();

  //const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // The server confirms the PaymentIntent, so the browser must only finish the
  // step that is actually left instead of attaching a second payment method.
  const finishPaymentIntent = async (clientSecret, cardElement) => {
    const retrieved = await stripe.retrievePaymentIntent(clientSecret);
    if (retrieved.error) return retrieved;

    const status = normalizeStatus(retrieved.paymentIntent?.status);

    if (SUCCESS_INTENT_STATUSES.includes(status)) return retrieved;

    if (ACTION_INTENT_STATUSES.includes(status)) {
      // Already confirmed server-side: only the 3DS/SCA challenge is pending.
      const actionResult = await stripe.handleNextAction({ clientSecret });
      return {
        error: actionResult.error,
        paymentIntent: actionResult.paymentIntent,
      };
    }

    if (status === "requires_confirmation") {
      // A payment method is already attached; confirm without sending another.
      return await stripe.confirmCardPayment(clientSecret);
    }

    if (CONFIRMABLE_INTENT_STATUSES.includes(status)) {
      return await stripe.confirmCardPayment(clientSecret, {
        payment_method: { card: cardElement },
      });
    }

    return retrieved;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!stripe || !elements) return;
    dispatch(setLoading(true));
    try {
      const { data: sessiondata } = await axiosInstance.post(`/check-session`, {
        booking_key: bookingKey,
      });
      if (sessiondata && sessiondata.status == 200) {
        if (sessiondata?.data?.is_expired) {
          Swal.fire({
            toast: true,
            position: "top-end", // or 'bottom-end', 'top-start', etc.
            showConfirmButton: false,
            timer: 3000, // auto-close after 3 seconds
            icon: "error", // 'success', 'error', 'warning', 'info', 'question'
            title: __("Session Expired! Please re-initiate payment."),
          });
          dispatch(setPaymentstring(null));
          dispatch(setCheckoutkey(null));
          dispatch(setSessionExpired(false));
          dispatch(setStep("checkoutstep"));
          return;
        }
      }

      const cardElement = elements.getElement(CardElement);

      const { error, paymentMethod } = await stripe.createPaymentMethod({
        type: "card",
        card: cardElement,
        billing_details: toStripeBillingDetails(billingDetails, siteCountry),
      });

      if (error) {
        console.log("Error:", error.message);
        setMessage(error.message);
        return;
      }

      const { data } = await axiosInstance.post(`/payment-process`, {
        booking: bookingKey,
        checkout: checkoutKey,
        paymentMethod: paymentMethod.id,
        gift: giftPurchase,
      });

      if (!data || data.status != 200) {
        setMessage(
          data?.message || __("There is some error , please try again"),
        );
        return;
      }

      const paymentResponse = data.data;
      const backendStatus = normalizeStatus(paymentResponse?.status);
      let paymentSuccess = false;

      if (SUCCESS_INTENT_STATUSES.includes(backendStatus)) {
        setMessage(__("Payment successful!"));
        paymentSuccess = true;
      } else if (
        backendStatus == "success" ||
        ACTION_INTENT_STATUSES.includes(backendStatus)
      ) {
        const clientSecret = extractClientSecret(
          paymentResponse?.data ?? paymentResponse,
        );
        if (!clientSecret) {
          setMessage(
            __(
              "Payment could not be confirmed because the payment reference returned by the server could not be read. Please try again.",
            ),
          );
        } else {
          const result = await finishPaymentIntent(clientSecret, cardElement);
          const resultStatus = normalizeStatus(result?.paymentIntent?.status);
          if (result?.error) {
            setMessage(result.error.message);
          } else if (SUCCESS_INTENT_STATUSES.includes(resultStatus)) {
            setMessage(__("Payment successful!"));
            paymentSuccess = true;
          } else if (resultStatus == "processing") {
            setMessage(
              __(
                "Your payment is still being processed. Please wait a moment before trying again.",
              ),
            );
          } else {
            setMessage(
              __("Card authentication was not completed. Please try again."),
            );
          }
        }
      } else {
        setMessage(
          paymentResponse?.message ||
            data?.message ||
            __("Payment could not be processed. Please try again."),
        );
      }

      if (paymentSuccess) {
        try {
          if (redeemBooking) {
            const voucherRecipient = voucherDetail?.recepient_data || {};
            const recipientFields = [
              "recipient_first_name",
              "recipient_last_name",
              "recipient_email",
              "recipient_contact",
              "recipient_address",
              "recipient_country",
              "recipient_state",
              "recipient_city",
              "recipient_postcode",
            ];
            const hasVoucherRecipientData = recipientFields.some((field) =>
              String(voucherRecipient?.[field] || "").trim(),
            );
            const recipient = hasVoucherRecipientData
              ? voucherRecipient
              : {
                  recipient_first_name: billingDetails?.sgbm_field_1 || "",
                  recipient_last_name: billingDetails?.sgbm_field_2 || "",
                  recipient_email: billingDetails?.sgbm_field_3 || "",
                  recipient_contact: billingDetails?.sgbm_field_4 || "",
                  recipient_address: billingDetails?.sgbm_field_5 || "",
                  recipient_country: billingDetails?.sgbm_field_8 || "",
                  recipient_state: billingDetails?.sgbm_field_7 || "",
                  recipient_city: billingDetails?.sgbm_field_6 || "",
                  recipient_postcode: billingDetails?.sgbm_field_9 || "",
                  is_gift: voucherRecipient?.is_gift ?? "1",
                };
            const redeemResponse = await axiosInstance.post(`/voucher-redeem`, {
              voucher,
              ...(redeemParticipants
                ? {
                    slot_selection: redeemParticipants.slot_selection,
                    capacity_component_guests:
                      redeemParticipants.capacity_component_guests,
                  }
                : {}),
              date: moment(date).format("YYYY-MM-DD"),
              slot,
              selected_component_slots:
                formatSelectedComponentSlots(redeemBundleSlots),
              recipient,
            });
            if (
              redeemResponse?.data?.status != 200 ||
              redeemResponse?.data?.data?.status !== "success"
            ) {
              throw new Error(
                redeemResponse?.data?.message ||
                  __("Unable to complete voucher redemption"),
              );
            }
          }

          const paymentSaveResponse = await axiosInstance.post(
            `/payment-save`,
            {
              booking: bookingKey,
              checkout: checkoutKey,
              gift: giftPurchase,
            },
          );
          if (paymentSaveResponse?.data?.status != 200) {
            throw new Error(
              paymentSaveResponse?.data?.message ||
                __("Unable to save the successful booking payment"),
            );
          }

          if (redeemBooking) {
            const emailResponse = await axiosInstance.post(
              `/redeem-upsell-send-email`,
              {
                redeem_code: voucher,
                booking_key: bookingKey,
              },
            );
            if (emailResponse?.data?.status != 200) {
              console.error(
                emailResponse?.data?.message ||
                  "Unable to send the confirmation email",
              );
            }

            dispatch(setLoading(false));
            navigate(`/redeem-thankyou`);
          } else if (opendatepurchase) {
            dispatch(setLoading(false));
            navigate(`/opendate-thankyou?pid=${bookingKey}`);
          } else {
            dispatch(setLoading(false));
            navigate(`/thankyou?pid=${bookingKey}`);
          }
        } catch (completionError) {
          dispatch(setLoading(false));
          const completionMessage =
            completionError?.response?.data?.message ||
            completionError?.message ||
            __("Payment succeeded, but the booking could not be finalized");
          setMessage(completionMessage);
          Swal.fire({
            toast: true,
            position: "top-end",
            showConfirmButton: false,
            timer: 4000,
            icon: "error",
            titleText: toPlainText(completionMessage),
          });
        }
      }
    } catch (submitError) {
      const submitMessage =
        submitError?.data?.message ||
        submitError?.response?.data?.message ||
        submitError?.message ||
        __("Payment could not be processed. Please try again.");
      setMessage(submitMessage);
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 4000,
        icon: "error",
        titleText: toPlainText(submitMessage),
      });
    } finally {
      dispatch(setLoading(false));
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <CountdownTimer startSeconds={180} />
      {!sessionExpired && (
        <>
          <CardElement
            options={{
              hidePostalCode: true,
              style: {
                base: {
                  fontSize: "16px",
                  color: "#000",
                },
                invalid: {
                  color: "red",
                },
              },
            }}
          />
          <div className="fx-element-box fx-paymentbutton">
            <button disabled={!stripe || loading} className="btn-primary">
              {loading
                ? __("Processing...")
                : sprintf(__("Pay %s"), decodeHtml(String(payLabel ?? "")))}
            </button>
          </div>
          {message && <p>{message}</p>}
        </>
      )}
    </form>
  );
}
