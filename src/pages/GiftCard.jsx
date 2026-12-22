import { useRef, useState } from "react";
import { Gift } from "lucide-react";
import "primeicons/primeicons.css";
import ServiceCard from "../components/ServiceCard";
import GiftCardPersonalise from "./GiftCardPersonalise";
import GiftCardCheckout from "./GiftCardCheckout";
import { sprintf, __ } from "../i18n";
import { BUSINESS_NAME, formatMoney, PREVIEW_COLORS } from "../Utils/giftCard";
import "../styles/gift-card.scss";

// Gift card purchase (shortcode #react_sgbm_gift_card, route /giftcard).
// Step 1: the visitor picks a gift card and its amount. Step 2
// (GiftCardPersonalise.jsx): colour, recipient, message and delivery. Step 3
// (GiftCardCheckout.jsx): review and the buyer's details.
// The data is static; no API is called on this page.

const GIFT_CARDS = [
  {
    id: 1,
    name: "Spa Gift Card",
    description:
      "Pools, saunas and relaxation areas. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#2e7380",
  },
  {
    id: 2,
    name: "Massage Gift Card",
    description:
      "A moment of pure relaxation. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#9c7a52",
  },
  {
    id: 3,
    name: "Relax Gift Card",
    description:
      "An evening of calm and wellbeing. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#26303b",
  },
];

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
const giftCardArt = (color) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><rect width="400" height="260" fill="${color}"/><g transform="rotate(-6 200 130)"><rect x="105" y="78" width="190" height="118" rx="12" fill="#000" fill-opacity=".3"/><rect x="105" y="68" width="190" height="118" rx="12" fill="#000" fill-opacity=".2"/><text x="127" y="112" fill="#fff" fill-opacity=".8" font-family="Arial, sans-serif" font-size="12" font-weight="700" letter-spacing="2">${escapeXml(__("Gift card").toUpperCase())}</text><text x="125" y="160" fill="#fff" font-family="Arial, sans-serif" font-size="42" font-weight="700">${escapeXml(__("Gift"))}</text></g></svg>`,
  )}`;

// Lowest amount the visitor can buy, for "from €10".
const fromAmount = (card) =>
  Math.min(...card.amounts, card.customAmount?.min ?? Infinity);

// A custom amount within the card's limits, with at most 2 decimals.
const isValidCustom = (card, raw) => {
  if (!card.customAmount || String(raw).trim() === "") return false;
  const value = Number(raw);
  const { min, max } = card.customAmount;
  return (
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    Math.abs(Math.round(value * 100) - value * 100) < 1e-6
  );
};

export default function GiftCard(props) {
  // Same step bar as the other shortcodes (Steps.jsx, stepper.scss), with
  // the four-step layout of the Services shortcode (fx-service-step).
  const steps = [
    { className: "servicesstep", label: __("Gift card") },
    { className: "extrastep", label: __("Personalise") },
    { className: "checkoutstep", label: __("Checkout") },
    { className: "paymentstep", label: __("Payment") },
  ];
  const stepKeys = ["giftcard", "personalise", "checkout"];
  // "giftcard", "personalise" or "checkout".
  const [step, setStep] = useState("giftcard");
  const [buyer, setBuyer] = useState({ name: "", email: "" });
  const [details, setDetails] = useState({
    color: "",
    recipient: "",
    sender: "",
    message: "",
    delivery: "now",
    email: "",
    sendDate: "",
  });
  const flowRef = useRef(null);
  const [selectedId, setSelectedId] = useState(null);
  // A listed amount (as a string) or "custom".
  const [choice, setChoice] = useState("");
  const [customValue, setCustomValue] = useState("");
  const panelRef = useRef(null);
  const customRef = useRef(null);

  const stepIndex = Math.max(0, stepKeys.indexOf(step));
  const selected = GIFT_CARDS.find((card) => card.id === selectedId);
  const isCustom = choice === "custom";
  const amount = !selected
    ? null
    : isCustom
      ? isValidCustom(selected, customValue)
        ? Number(customValue)
        : null
      : Number(choice) || null;

  const clearCard = () => {
    setSelectedId(null);
    setChoice("");
    setCustomValue("");
  };

  const selectCard = (card) => {
    setSelectedId(card.id);
    setChoice("");
    setCustomValue("");
    // On narrow screens the amounts are below the cards.
    if (window.matchMedia("(max-width: 900px)").matches) {
      requestAnimationFrame(() =>
        panelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        }),
      );
    }
  };

  const chooseAmount = (value) => {
    setChoice(value);
    if (value === "custom")
      requestAnimationFrame(() => customRef.current?.focus());
  };

  const goTo = (next) => {
    setStep(next);
    requestAnimationFrame(() =>
      flowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  const handleContinue = () => {
    if (!selected || amount === null) return;
    // The preview starts in the chosen card's colour.
    if (!details.color) {
      setDetails((previous) => ({
        ...previous,
        color: PREVIEW_COLORS.includes(selected.color)
          ? selected.color
          : PREVIEW_COLORS[0],
      }));
    }
    goTo("personalise");
  };

  // Checkout isn't built yet: everything chosen so far is ready here.
  // Payment isn't built yet: the whole order is ready here.
  const handleCheckoutContinue = () => {
    console.info("Gift card order:", {
      card: selected.name,
      amount,
      currency: selected.currency,
      ...details,
      buyer,
    });
  };

  const renderPanel = () => {
    if (!selected) {
      return (
        <div className="fx-gc-panel-empty">
          <span className="fx-gc-panel-icon" aria-hidden="true">
            <Gift size={18} />
          </span>
          <h3>{__("Choose a Gift Card")}</h3>
          <p>{__("Select a card on the left to see the amounts.")}</p>
        </div>
      );
    }
    const { currency, customAmount } = selected;
    return (
      <>
        <div className="fx-gc-panel-head">
          <h3 className="fx-gc-panel-title" id="fx-gc-panel-title">
            {sprintf(__("%s: choose an amount"), selected.name)}
          </h3>
          <button type="button" className="fx-gc-change" onClick={clearCard}>
            {__("Change card")}
          </button>
        </div>

        {/* Preview of the gift card with the chosen amount. */}
        <div
          className="fx-gc-preview"
          style={{ "--fx-gc-color": selected.color }}
          aria-hidden="true"
        >
          <span className="fx-gc-preview-name">{selected.name}</span>
          <strong className="fx-gc-preview-amount">
            {amount !== null
              ? formatMoney(amount, currency)
              : `${formatMoney(0, currency).replace(/[\d\s.,]/g, "")}—`}
          </strong>
          <span className="fx-gc-preview-business">{BUSINESS_NAME}</span>
        </div>

        <div
          className="fx-gc-amounts"
          role="group"
          aria-labelledby="fx-gc-panel-title"
        >
          {selected.amounts.map((value) => (
            <button
              key={value}
              type="button"
              className={`fx-gc-amount${choice === String(value) ? " is-selected" : ""}`}
              aria-pressed={choice === String(value)}
              onClick={() => chooseAmount(String(value))}
            >
              {formatMoney(value, currency)}
            </button>
          ))}
          {customAmount && (
            <button
              type="button"
              className={`fx-gc-amount${isCustom ? " is-selected" : ""}`}
              aria-pressed={isCustom}
              onClick={() => chooseAmount("custom")}
            >
              {__("Other")}
            </button>
          )}
        </div>

        {isCustom && customAmount && (
          <div className="fx-gc-custom">
            <label htmlFor="fx-gc-custom-amount">
              {sprintf(
                __("Amount, %1$s to %2$s"),
                formatMoney(customAmount.min, currency),
                formatMoney(customAmount.max, currency),
              )}
            </label>
            <input
              ref={customRef}
              id="fx-gc-custom-amount"
              type="number"
              inputMode="decimal"
              min={customAmount.min}
              max={customAmount.max}
              step="0.01"
              placeholder={__("e.g. 75")}
              value={customValue}
              aria-invalid={
                customValue !== "" && !isValidCustom(selected, customValue)
              }
              onChange={(event) => setCustomValue(event.target.value)}
            />
          </div>
        )}

        <p className="fx-gc-note">
          {sprintf(
            __(
              "One code, usable across several purchases until the balance reaches %s.",
            ),
            formatMoney(0, currency),
          )}
        </p>
      </>
    );
  };

  return (
    // Same container as the other shortcodes: .fx-leftbar, then the step bar.
    <div
      className={`${props.rightbar == "true" ? "fx-leftbar-in-rightbar-show" : ""} fx-leftbar`}
      ref={flowRef}
    >
      <div style={{ display: "block" }}>
        <div className="fx-stepper-tabstyle fx-service-step">
          {steps.map((item, index) => (
            <div
              key={item.className}
              className={`step ${item.className}${index === stepIndex ? " active" : index < stepIndex ? " complete" : ""}`}
              aria-current={index === stepIndex ? "step" : undefined}
              onClick={
                index < stepIndex ? () => goTo(stepKeys[index]) : undefined
              }
            >
              <div>
                {index + 1} <span>{item.label}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="fx-gc-flow">
        {step === "checkout" && selected && amount !== null ? (
          <GiftCardCheckout
            card={selected}
            amount={amount}
            details={details}
            buyer={buyer}
            onBuyerChange={setBuyer}
            onEditCard={() => goTo("giftcard")}
            onEditPersonalise={() => goTo("personalise")}
            onBack={() => goTo("personalise")}
            onContinue={handleCheckoutContinue}
          />
        ) : step === "personalise" && selected && amount !== null ? (
          <GiftCardPersonalise
            card={selected}
            amount={amount}
            details={details}
            onChange={setDetails}
            onBack={() => goTo("giftcard")}
            onContinue={() => goTo("checkout")}
          />
        ) : (
          <>
            <header className="fx-gc-header">
              <h1>{__("Give a Gift Card")}</h1>
              <p>
                {__(
                  "Choose a Gift Card and its amount. No service needs to be selected.",
                )}
              </p>
            </header>

            <div className="fx-gc-layout">
              {/* Same card as the other shortcodes (ServiceCard, card.scss). */}
              <div className="fx-servicecontainer fx-gc-cards">
                {GIFT_CARDS.map((card) => (
                  <ServiceCard
                    key={card.id}
                    product={{
                      service_title: card.name,
                      svc_img: card.image || giftCardArt(card.color),
                      category_name: __("Gift Card"),
                    }}
                    className={`fx-servicebox fx-bundle-content${card.id === selectedId ? " fx-servicebox-selected" : ""}`}
                    description={card.description}
                    onClick={() => selectCard(card)}
                  >
                    <p className="price">
                      <span className="fx-price-form">{__("from")}</span>
                      <span className="fx-price-one">
                        {formatMoney(fromAmount(card), card.currency)}
                      </span>
                      {card.id === selectedId ? (
                        <span className="fx-gc-check" aria-hidden="true">
                          <i className="pi pi-check"></i>
                        </span>
                      ) : (
                        <i className="pi pi-chevron-right"></i>
                      )}
                    </p>
                  </ServiceCard>
                ))}
              </div>

              <aside
                ref={panelRef}
                className={`fx-gc-panel${selected ? "" : " is-empty"}`}
                aria-label={__("Gift card amount")}
              >
                {renderPanel()}
              </aside>
            </div>

            <div className="fx-gc-footer">
              <button
                type="button"
                className="fx-gc-continue"
                disabled={!selected || amount === null}
                onClick={handleContinue}
              >
                {__("Continue")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
