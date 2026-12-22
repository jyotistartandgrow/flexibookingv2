import { useRef, useState } from "react";
import { Dialog } from "primereact/dialog";
import "primeicons/primeicons.css";
import ServiceCard from "../components/ServiceCard";
import GiftCardPersonalise from "./GiftCardPersonalise";
import GiftCardCheckout from "./GiftCardCheckout";
import { sprintf, __ } from "../i18n";
import { BUSINESS_NAME, formatMoney, PREVIEW_COLORS } from "../Utils/giftCard";
import "../styles/gift-card.scss";

// Gift card purchase (shortcode #react_sgbm_gift_card, route /giftcard).
// Step 1: the visitor picks a gift card; its amounts open in a popup. Step 2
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
  {
    id: 4,
    name: "Wellness Gift Card",
    description:
      "Treatments, pools and rest areas for a full day of wellbeing.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#a8586a",
  },
  {
    id: 5,
    name: "Couples Gift Card",
    description:
      "Time together: valid for any service for two until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#5b6b8c",
  },
  {
    id: 6,
    name: "Beauty Gift Card",
    description:
      "Facials and beauty treatments. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#b0705a",
  },
  {
    id: 7,
    name: "Day Spa Gift Card",
    description:
      "A full day at the spa. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#3f7a5a",
  },
  {
    id: 8,
    name: "Birthday Gift Card",
    description:
      "The perfect birthday present. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#7a5a9c",
  },
  {
    id: 9,
    name: "Thank You Gift Card",
    description:
      "Say thank you with a moment of calm. Valid for all services until the balance runs out.",
    currency: "EUR",
    amounts: [50, 100, 150, 200],
    customAmount: { min: 10, max: 500 },
    image: "",
    color: "#6b6f2e",
  },
];

// Cards shown per page on step 1.
const CARDS_PER_PAGE = 6;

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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [page, setPage] = useState(1);
  const cardsRef = useRef(null);
  const pageCount = Math.ceil(GIFT_CARDS.length / CARDS_PER_PAGE);
  const pageCards = GIFT_CARDS.slice(
    (page - 1) * CARDS_PER_PAGE,
    page * CARDS_PER_PAGE,
  );

  const changePage = (next) => {
    setPage(next);
    requestAnimationFrame(() =>
      cardsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      }),
    );
  };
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

  const selectCard = (card) => {
    setSelectedId(card.id);
    setChoice("");
    setCustomValue("");
    setDialogOpen(true);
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
    setDialogOpen(false);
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

  // Popup content: the same markup as the service details popup
  // (Service.jsx, gift mode), with the amount picker on the right.
  const renderPopup = () => {
    if (!selected) return null;
    const { currency, customAmount } = selected;
    return (
      <div className="fx-service-details-popup">
        <div className="fx-leftpopup">
          <div className="fix-maximiz-popup-img">
            <img
              src={selected.image || giftCardArt(selected.color)}
              alt={selected.name}
            />
          </div>
          <span className="fx-servicepiccontentbox">{__("Gift Card")}</span>
          <p className="fx-pricebox">
            {amount !== null
              ? formatMoney(amount, currency)
              : sprintf(
                  __("from %s"),
                  formatMoney(fromAmount(selected), currency),
                )}
          </p>
        </div>

        <div className="fx-rightpopup-middle fx-rightpopup fx-gift-details-box">
          <div className="fx-right-box-detsila">
            <div className="fx-center-content">
              <h4>{selected.name}</h4>
              <a
                className="close"
                href="#"
                onClick={(event) => {
                  event.preventDefault();
                  setDialogOpen(false);
                }}
              >
                &times;
              </a>
              <p>
                <span className="fx-expand-readmore">
                  {selected.description}
                </span>
              </p>

              {/* Amount picker (gift-card.scss). */}
              <div className="fx-gc-flow fx-gc-popup-amounts">
                <h5 className="fx-gc-popup-label" id="fx-gc-amount-label">
                  {__("Choose an amount")}
                </h5>
                <div
                  className="fx-gc-amounts"
                  role="group"
                  aria-labelledby="fx-gc-amount-label"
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
                        customValue !== "" &&
                        !isValidCustom(selected, customValue)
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
              </div>
            </div>
          </div>

          <div
            className={`continuebtn${amount === null ? " fx-disable-button" : ""}`}
            aria-disabled={amount === null}
            onClick={handleContinue}
          >
            {__("Continue")}
          </div>
        </div>
      </div>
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

            {/* Same card as the other shortcodes (ServiceCard, card.scss). */}
            <div className="fx-servicecontainer fx-gc-cards" ref={cardsRef}>
              {pageCards.map((card) => (
                <ServiceCard
                  key={card.id}
                  product={{
                    service_title: card.name,
                    svc_img: card.image || giftCardArt(card.color),
                    category_name: __("Gift Card"),
                  }}
                  className="fx-servicebox fx-bundle-content"
                  description={card.description}
                  onClick={() => selectCard(card)}
                >
                  <p className="price">
                    <span className="fx-price-form">{__("from")}</span>
                    <span className="fx-price-one">
                      {formatMoney(fromAmount(card), card.currency)}
                    </span>
                    <i className="pi pi-chevron-right"></i>
                  </p>
                </ServiceCard>
              ))}
            </div>

            {/* Amounts of the clicked card. */}
            {pageCount > 1 && (
              <nav
                className="fx-gc-pagination"
                aria-label={__("Gift card pages")}
              >
                <button
                  type="button"
                  className="fx-gc-page fx-gc-page-arrow"
                  aria-label={__("Previous page")}
                  disabled={page === 1}
                  onClick={() => changePage(page - 1)}
                >
                  <i className="pi pi-chevron-left" aria-hidden="true"></i>
                </button>
                {Array.from({ length: pageCount }, (_, index) => index + 1).map(
                  (number) => (
                    <button
                      key={number}
                      type="button"
                      className={`fx-gc-page${number === page ? " is-active" : ""}`}
                      aria-label={sprintf(__("Page %d"), number)}
                      aria-current={number === page ? "page" : undefined}
                      onClick={() => changePage(number)}
                    >
                      {number}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  className="fx-gc-page fx-gc-page-arrow"
                  aria-label={__("Next page")}
                  disabled={page === pageCount}
                  onClick={() => changePage(page + 1)}
                >
                  <i className="pi pi-chevron-right" aria-hidden="true"></i>
                </button>
              </nav>
            )}

            {/* Same popup as the service details (Service.jsx). */}
            <Dialog
              visible={dialogOpen && Boolean(selected)}
              onHide={() => setDialogOpen(false)}
              maximizable
              className="fx-booking fx-main-modal-box"
              contentClassName="fx-expand-details-popup"
              focusOnShow={false}
            >
              <div
                className="fx-overlay"
                style={{ opacity: 1, visibility: "visible" }}
              >
                <div className="fx-popup">{renderPopup()}</div>
              </div>
            </Dialog>
          </>
        )}
      </div>
    </div>
  );
}
