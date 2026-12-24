import { useEffect } from "react";
import { useSelector } from "react-redux";
import {
  currentPageUrl,
  loadFlexicartSettings,
  queueCapture,
  TRACKED_FLOWS,
} from "../Utils/flexicart";
import { useFlexicart } from "../Utils/useFlexicart";
import { buildGiftCheckout, isGiftCardPurchase } from "../Utils/giftCheckout";
import { validateEmail } from "../Utils/Functions";

// Steps where the gift recipient, card and delivery can change (after
// /addtocart, so there is a booking key to attach them to).
const GIFT_DRAFT_STEPS = new Set(["customizestep", "checkoutstep"]);

/**
 * Tells FlexiCart about each booking of this shortcode: when /addtocart gives
 * a booking key (any step of any tracked flow), the base cart the parent just
 * created is tagged with this flow and page. For gift cards it also saves the
 * recipient (including the phone), card design, message and delivery choice
 * as they change, from add-to-cart on. Customer details are sent by Checkout.
 * Renders nothing.
 */
export default function FlexiCartTracker({ flowId }) {
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  const step = useSelector((state) => state.step1.step);
  const gift = useSelector((state) => state.step1.gift);
  const opendatepurchase = useSelector((state) => state.step1.opendatepurchase);
  const redeemBooking = useSelector((state) => state.step1.redeemBooking);
  const receiverInfo = useSelector((state) => state.step1.receiverInfo);
  const giftCustomization = useSelector(
    (state) => state.step1.giftCustomization,
  );
  const { enabled } = useFlexicart();
  const tracked = TRACKED_FLOWS.has(flowId);

  useEffect(() => {
    if (tracked) loadFlexicartSettings();
  }, [tracked]);

  useEffect(() => {
    if (!tracked || !enabled || !bookingkey) return;
    queueCapture({
      booking_key: bookingkey,
      react_flow: flowId,
      checkout_page_url: currentPageUrl(),
    });
  }, [tracked, enabled, bookingkey, flowId]);

  useEffect(() => {
    if (
      !tracked ||
      !enabled ||
      !bookingkey ||
      redeemBooking ||
      !isGiftCardPurchase(gift, opendatepurchase) ||
      !GIFT_DRAFT_STEPS.has(step)
    )
      return;
    const draft = buildGiftCheckout({
      gift,
      opendatepurchase,
      receiverInfo: receiverInfo || {},
      giftCustomization: giftCustomization || {},
    });
    const details = { ...draft.gift_details };
    // Recipient phone (entered on the first step of the gift flow, or at
    // checkout). The phone input keeps the dial code, so a few digits mean
    // "no number" (sent as "", which clears it) and a half-typed number is
    // left out. Checkout, where the field's country is known, also sends it
    // and checks it properly; its value wins as it is queued later.
    const phoneDigits = String(receiverInfo?.phoneNumber || "").replace(
      /\D/g,
      "",
    );
    if (phoneDigits.length <= 4) details.recipient_contact = "";
    else if (phoneDigits.length >= 8) {
      details.recipient_contact = `+${phoneDigits}`;
    } else delete details.recipient_contact;
    // A half-typed email keeps the last saved one; a cleared one clears it.
    const email = String(details.recipient_email || "").trim();
    if (email && !validateEmail(email)) delete details.recipient_email;
    queueCapture(
      {
        booking_key: bookingkey,
        react_flow: flowId,
        gift_details: details,
        gift_customization: draft.gift_customization,
        gift_delivery: draft.gift_delivery,
      },
      { delay: 1000 },
    );
  }, [
    tracked,
    enabled,
    bookingkey,
    redeemBooking,
    gift,
    opendatepurchase,
    step,
    receiverInfo,
    giftCustomization,
    flowId,
  ]);

  return null;
}
