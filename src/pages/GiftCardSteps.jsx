import { useDispatch, useSelector } from "react-redux";
import { setStep, selectGiftCard } from "../store/step1Slice";
import useBookingSettings from "../Utils/useBookingSettings";
import { GIFT_CARD_STEP_NAMES } from "../Utils/giftCard";
import { __ } from "../i18n";

// Step bar of the gift card shortcode (SgbmGiftCard.jsx). Same markup and
// classes as Steps.jsx (stepper.scss), with the four-step layout of the
// Services shortcode (fx-service-step). The tab classes reuse the existing
// step styles: servicesstep = Gift card, extrastep = Personalise.
// Labels are written as __("...") calls so the translation scan finds them.
const getGiftCardSteps = () => [
  { step: "giftcardstep", className: "servicesstep", label: __("Gift card") },
  {
    step: "personalisestep",
    className: "extrastep",
    label: __("Personalise"),
  },
  { step: "checkoutstep", className: "checkoutstep", label: __("Checkout") },
  { step: "paymentstep", className: "paymentstep", label: __("Payment") },
];

export default function GiftCardSteps() {
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.step);
  const loading = useSelector((state) => state.step1.loading);
  const { card, amount } = useSelector(selectGiftCard);
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  const checkoutkey = useSelector((state) => state.step4.checkoutkey);

  // Brand colours and the Stripe key (Payment step), like Steps.jsx.
  useBookingSettings();

  const steps = getGiftCardSteps();
  const stepIndex = Math.max(0, GIFT_CARD_STEP_NAMES.indexOf(step));
  // Same rule as Steps.jsx: a step can be reopened once it has been reached.
  const canOpen = {
    giftcardstep: true,
    // The card is in the cart (step 1 Continue).
    personalisestep: Boolean(card) && amount !== null && Boolean(bookingkey),
    checkoutstep: Boolean(bookingkey) && Boolean(checkoutkey),
    paymentstep: false,
  };

  return (
    <div
      className={
        step != "paymentstep" && step != "checkoutstep"
          ? ""
          : "fx-step-top-fixed-box"
      }
      style={{ display: !loading ? "block" : "none" }}
    >
      <div className="fx-stepper-tabstyle fx-service-step fx-giftcard-step">
        {steps.map((item, index) => (
          <div
            key={item.step}
            className={`step ${item.className}${index === stepIndex ? " active" : index < stepIndex ? " complete" : ""}`}
            aria-current={index === stepIndex ? "step" : undefined}
            onClick={() => {
              if (index !== stepIndex && canOpen[item.step]) {
                dispatch(setStep(item.step));
              }
            }}
          >
            <div>
              {index + 1} <span>{item.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
