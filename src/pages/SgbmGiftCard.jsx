import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import GiftCardSteps from "./GiftCardSteps";
import GiftCardSelect from "./GiftCardSelect";
import GiftCardPersonalise from "./GiftCardPersonalise";
import Checkout from "./Checkout";
import Payment from "./Payment";
import { GiftCardSummary } from "./GiftCardParts";
import { ConfirmDialog, confirmDialog } from "primereact/confirmdialog";
import Swal from "sweetalert2";
import {
  setGiftCardPurchase,
  setGiftCardSelection,
  setStep,
  setTopbar,
  selectGiftCard,
} from "../store/step1Slice";
import { setCart } from "../store/step2Slice";
import { setBookingkey } from "../store/step3Slice";
import { setCheckoutkey, setPaymentstring } from "../store/step4Slice";
import { clearBookingCoupons } from "../Utils/coupons";
import { __ } from "../i18n";
import { GIFT_CARD_STEP_NAMES } from "../Utils/giftCard";
import "../styles/gift-card.scss";

// Gift card shortcode (#react_sgbm_gift_card, route /giftcard): buys a
// balance gift card, no service or date. Steps (step1.step):
//   1 giftcardstep     GiftCardSelect.jsx      card and amount; Continue adds
//                                              it to the cart (/gift-card-cart)
//   2 personalisestep  GiftCardPersonalise.jsx recipient, message, colour,
//                                              delivery
//   3 checkoutstep     Checkout.jsx            shared with the other shortcodes
//   4 paymentstep      Payment.jsx             shared with the other shortcodes
// Same purchase as the native gift card catalogue and checkout: the same Core
// calls, in the V2 design. The chosen card and its details are kept in
// step1.giftCard, the recipient in step1.receiverInfo, the booking key in
// step3.bookingkey.
export default function SgbmGiftCard(props) {
  const dispatch = useDispatch();
  const loading = useSelector((state) => state.step1.loading);
  const step = useSelector((state) => state.step1.step);
  const giftcardpurchase = useSelector((state) => state.step1.giftcardpurchase);
  const { card, amount, details } = useSelector(selectGiftCard);
  const receiverInfo = useSelector((state) => state.step1.receiverInfo);
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  const flowRef = useRef(null);
  const previousStep = useRef(step);

  // main.jsx seeds this flag for this shortcode; this is only a safety net.
  useEffect(() => {
    if (!giftcardpurchase) dispatch(setGiftCardPurchase(true));
  }, [dispatch, giftcardpurchase]);

  // Order details shown at the top (shortcode topbar="true"): tell the shared
  // steps, as OrderDetailsCard does in the other shortcodes. Payment then
  // shows the Stripe card form on the page instead of in the right sidebar.
  useEffect(() => {
    if (props.topbar == "true") dispatch(setTopbar(true));
  }, [dispatch, props.topbar]);

  // The store starts on "datestep" (step1Slice): open on the first gift card
  // step, and go back to it when a later step has no gift card in the cart
  // (e.g. a session saved before the card was added to the cart).
  useEffect(() => {
    const inCart = Boolean(card) && amount !== null && Boolean(bookingkey);
    if (
      !GIFT_CARD_STEP_NAMES.includes(step) ||
      (step !== "giftcardstep" && !inCart)
    ) {
      dispatch(setStep("giftcardstep"));
    }
  }, [dispatch, step, card, amount, bookingkey]);

  // Bring the top of the shortcode into view when the step changes.
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    requestAnimationFrame(() =>
      flowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }, [step]);

  // Order details: edit and delete the gift card, as the other shortcodes
  // do for their service (Commonbox.jsx), each after a confirmation.
  // Edit: back to step 1 with the card and amount still chosen; Continue
  // adds the new choice to the cart (or keeps the cart when nothing changed).
  const editCard = () =>
    confirmDialog({
      message: __("Are you sure you want to proceed?"),
      header: __("Confirmation"),
      icon: "pi pi-exclamation-triangle",
      className: "fx-confirmation-popup",
      acceptLabel: __("Yes"),
      rejectLabel: __("No"),
      accept: () => dispatch(setStep("giftcardstep")),
    });
  // Delete: empty the cart and start again on step 1. The personalisation
  // (message, colour, font, recipient) is kept for the next card.
  const deleteCard = () =>
    confirmDialog({
      message: __("Are you sure you want to delete this gift card?"),
      header: __("Delete Confirmation"),
      icon: "pi pi-exclamation-triangle",
      className: "fx-confirmation-popup",
      acceptLabel: __("Yes"),
      rejectLabel: __("No"),
      accept: () => {
        dispatch(setGiftCardSelection({ card: null, amount: null }));
        dispatch(setCart([]));
        dispatch(setBookingkey(null));
        dispatch(setCheckoutkey(null));
        dispatch(setPaymentstring(null));
        clearBookingCoupons(dispatch);
        dispatch(setStep("giftcardstep"));
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "success",
          title: __("Gift card has been removed from cart"),
        });
      },
    });

  // The shortcode numbers its steps 1-4 (Gift Card, Personalize, Checkout,
  // Payment), but the shared Checkout and Payment read the other shortcodes'
  // numbering (checkout = step 4, payment = step 5): give them this
  // shortcode's step 3 and 4 titles under those keys.
  const titles = props.stepTitles || {};
  const visibility = props.stepsVisibility || {};
  const sharedStepProps = {
    ...props,
    stepTitles: {
      ...titles,
      step_4_title: titles.step_3_title,
      step_5_title: titles.step_4_title,
    },
    stepsVisibility: {
      ...visibility,
      step_4_title_visible: visibility.step_3_title_visible,
      step_5_title_visible: visibility.step_4_title_visible,
    },
  };

  return (
    <div
      className={`${props.rightbar == "true" ? "fx-leftbar-in-rightbar-show" : ""} fx-leftbar`}
      ref={flowRef}
    >
      <GiftCardSteps />
      <div className={`fx-fullscreen-loader ${loading ? "show" : "hide"}`}>
        <div className="fx-seg-loader"></div>
      </div>
      {props.topbar == "true" &&
        step !== "giftcardstep" &&
        card &&
        amount !== null && (
          <GiftCardSummary
            card={card}
            amount={amount}
            details={details}
            recipient={[receiverInfo.firstName, receiverInfo.lastName]
              .filter(Boolean)
              .join(" ")}
            onEdit={editCard}
            onDelete={deleteCard}
          />
        )}
      {/* Gift Card Tab */}
      <GiftCardSelect {...props} />
      {/* End Gift Card Tab */}
      {/* Personalise Tab */}
      <GiftCardPersonalise {...props} />
      {/* End Personalise Tab */}
      {/* Checkout Tabs */}
      <Checkout {...sharedStepProps} />
      {/* End Checkout Tabs */}
      {/* Payment Tabs */}
      <Payment {...sharedStepProps} />
      {/* End Payment Tabs */}
      {/* Edit / delete confirmations of the order details. */}
      <ConfirmDialog className="fx-confirmation-popup" />
    </div>
  );
}
