import { useState } from "react";
import { Pencil } from "lucide-react";
import { sprintf, __ } from "../i18n";
import { formatMoney, getDeliveryOptions, isEmail } from "../Utils/giftCard";
import { GiftCardPreview, GiftCardSummary } from "./GiftCardParts";

// Step 3 of the gift card page (GiftCard.jsx): a review of the card, the
// recipient and the delivery, plus the buyer's name and email. Static:
// nothing is sent anywhere yet.

const formatDate = (value) => {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
};

export default function GiftCardCheckout({
  card,
  amount,
  details,
  buyer,
  onBuyerChange,
  onEditCard,
  onEditPersonalise,
  onBack,
  onContinue,
}) {
  const [showErrors, setShowErrors] = useState(false);
  const delivery = getDeliveryOptions().find(
    (option) => option.value === details.delivery,
  );
  const message = details.message.trim();

  const deliveryText =
    details.delivery === "print"
      ? __("We email you a PDF to print")
      : details.delivery === "date"
        ? sprintf(
            __("Sent on %1$s to %2$s"),
            formatDate(details.sendDate),
            details.email.trim(),
          )
        : sprintf(__("Sent to %s"), details.email.trim());

  const errors = {
    name: buyer.name.trim() ? "" : __("Enter your full name."),
    email: isEmail(buyer.email) ? "" : __("Enter a valid email address."),
  };

  const handleContinue = () => {
    if (errors.name || errors.email) {
      setShowErrors(true);
      return;
    }
    onContinue();
  };

  const editButton = (onClick, label) => (
    <button
      type="button"
      className="fx-gc-edit"
      aria-label={label}
      onClick={onClick}
    >
      <Pencil size={14} aria-hidden="true" />
      {__("Edit")}
    </button>
  );

  return (
    <div className="fx-gc-checkout">
      <GiftCardSummary card={card} amount={amount} details={details} />

      <div className="fx-gc-checkout-grid">
        {/* Left: the card */}
        <section className="fx-gc-box">
          <div className="fx-gc-box-head">
            <h3 className="fx-gc-box-title">{__("Your Gift Card")}</h3>
            {editButton(onEditCard, __("Edit gift card"))}
          </div>
          <GiftCardPreview
            amount={amount}
            currency={card.currency}
            details={details}
          />
          <div className="fx-gc-tiles">
            <div className="fx-gc-tile">
              <span>{__("Card")}</span>
              <strong>{card.name}</strong>
            </div>
            <div className="fx-gc-tile">
              <span>{__("Value")}</span>
              <strong>{formatMoney(amount, card.currency)}</strong>
            </div>
          </div>
          <p className="fx-gc-hint">
            {__(
              "Valid for all services. One code, usable across several purchases until the balance runs out.",
            )}
          </p>
        </section>

        {/* Right: recipient, delivery and buyer */}
        <div className="fx-gc-checkout-side">
          <section className="fx-gc-box">
            <div className="fx-gc-box-head">
              <h3 className="fx-gc-box-title">{__("Recipient and message")}</h3>
              {editButton(onEditPersonalise, __("Edit recipient and message"))}
            </div>
            <div className="fx-gc-tiles">
              <div className="fx-gc-tile">
                <span>{__("To")}</span>
                <strong>{details.recipient.trim() || "—"}</strong>
              </div>
              <div className="fx-gc-tile">
                <span>{__("From")}</span>
                <strong>{details.sender.trim() || "—"}</strong>
              </div>
            </div>
            <p
              className={`fx-gc-checkout-message${message ? "" : " is-empty"}`}
            >
              {message || __("No message added.")}
            </p>
          </section>

          <section className="fx-gc-box">
            <div className="fx-gc-box-head">
              <h3 className="fx-gc-box-title">{__("Delivery")}</h3>
              {editButton(onEditPersonalise, __("Edit delivery"))}
            </div>
            <div className="fx-gc-delivery-summary">
              <span className="fx-gc-delivery-icon" aria-hidden="true">
                {delivery && <delivery.icon size={18} />}
              </span>
              <span>
                <strong>{delivery?.title}</strong>
                <span>{deliveryText}</span>
              </span>
            </div>
          </section>

          <section className="fx-gc-box">
            <h3 className="fx-gc-box-title fx-gc-box-title-tight">
              {__("Your details")}
            </h3>
            <p className="fx-gc-box-text">
              {__("We’ll send you the receipt and a copy of the code.")}
            </p>
            <div className="fx-gc-fields">
              <div className="fx-gc-field">
                <label htmlFor="fx-gc-buyer-name">{__("Full name")}</label>
                <input
                  id="fx-gc-buyer-name"
                  type="text"
                  autoComplete="name"
                  placeholder={__("Marco Bianchi")}
                  value={buyer.name}
                  aria-invalid={showErrors && Boolean(errors.name)}
                  aria-describedby={
                    showErrors && errors.name
                      ? "fx-gc-buyer-name-error"
                      : undefined
                  }
                  onChange={(event) =>
                    onBuyerChange({ ...buyer, name: event.target.value })
                  }
                />
                {showErrors && errors.name && (
                  <small
                    id="fx-gc-buyer-name-error"
                    className="fx-gc-field-error"
                  >
                    {errors.name}
                  </small>
                )}
              </div>
              <div className="fx-gc-field">
                <label htmlFor="fx-gc-buyer-email">{__("Email")}</label>
                <input
                  id="fx-gc-buyer-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={__("marco@example.com")}
                  value={buyer.email}
                  aria-invalid={showErrors && Boolean(errors.email)}
                  aria-describedby={
                    showErrors && errors.email
                      ? "fx-gc-buyer-email-error"
                      : undefined
                  }
                  onChange={(event) =>
                    onBuyerChange({ ...buyer, email: event.target.value })
                  }
                />
                {showErrors && errors.email && (
                  <small
                    id="fx-gc-buyer-email-error"
                    className="fx-gc-field-error"
                  >
                    {errors.email}
                  </small>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Same buttons as the other pages (Extra.jsx, .fx-bottom-bar). */}
      <div className="fx-bottom-bar">
        <input
          type="submit"
          className="btn-secondary fx-skip"
          value={__("Back")}
          onClick={onBack}
        />
        <input
          type="submit"
          className="btn-primary fx-continue"
          value={__("Go to payment")}
          onClick={handleContinue}
        />
      </div>
    </div>
  );
}
