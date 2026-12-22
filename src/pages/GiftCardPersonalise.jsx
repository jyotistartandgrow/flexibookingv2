import { useState } from "react";
import { sprintf, __ } from "../i18n";
import {
  getDeliveryOptions,
  isEmail,
  PREVIEW_COLORS,
  tomorrow,
} from "../Utils/giftCard";
import { GiftCardPreview, GiftCardSummary } from "./GiftCardParts";

// Step 2 of the gift card page (GiftCard.jsx): card colour, recipient,
// message and how the card is sent. Static, like step 1: nothing is sent
// anywhere yet.

const MESSAGE_LIMIT = 200;

export default function GiftCardPersonalise({
  card,
  amount,
  details,
  onChange,
  onBack,
  onContinue,
}) {
  const [showErrors, setShowErrors] = useState(false);
  const set = (field) => (value) => onChange({ ...details, [field]: value });

  const quickMessages = [
    __("Happy birthday"),
    __("Thank you so much"),
    __("Best wishes"),
  ];
  const deliveryOptions = getDeliveryOptions();

  const needsEmail = details.delivery !== "print";
  const errors = {
    email:
      needsEmail && !isEmail(details.email)
        ? __("Enter a valid email address.")
        : "",
    date:
      details.delivery === "date" && !details.sendDate
        ? __("Choose the date to send it.")
        : "",
  };

  const handleContinue = () => {
    if (errors.email || errors.date) {
      setShowErrors(true);
      return;
    }
    onContinue();
  };

  return (
    <div className="fx-gc-personalise">
      <GiftCardSummary card={card} amount={amount} details={details} />

      {/* Details on the left, card preview on the right. */}
      <div className="fx-gc-personalise-grid">
        <div className="fx-gc-personalise-main">
          {/* Recipient and message */}
          <section className="fx-gc-box">
            <h3 className="fx-gc-box-title">{__("Who is it for?")}</h3>
            <div className="fx-gc-fields">
              <div className="fx-gc-field">
                <label htmlFor="fx-gc-recipient">
                  {__("Recipient’s name")}
                </label>
                <input
                  id="fx-gc-recipient"
                  type="text"
                  placeholder={__("Giulia")}
                  autoComplete="off"
                  value={details.recipient}
                  onChange={(event) => set("recipient")(event.target.value)}
                />
              </div>
              <div className="fx-gc-field">
                <label htmlFor="fx-gc-sender">{__("From")}</label>
                <input
                  id="fx-gc-sender"
                  type="text"
                  placeholder={__("Marco")}
                  autoComplete="name"
                  value={details.sender}
                  onChange={(event) => set("sender")(event.target.value)}
                />
              </div>
              <div className="fx-gc-field fx-gc-field-full">
                <label htmlFor="fx-gc-message">
                  {sprintf(
                    __("Message (optional) · %1$d/%2$d"),
                    details.message.length,
                    MESSAGE_LIMIT,
                  )}
                </label>
                <textarea
                  id="fx-gc-message"
                  rows={4}
                  maxLength={MESSAGE_LIMIT}
                  placeholder={__("Write a few words…")}
                  value={details.message}
                  onChange={(event) => set("message")(event.target.value)}
                />
              </div>
            </div>
            <div className="fx-gc-chips">
              {quickMessages.map((text) => (
                <button
                  key={text}
                  type="button"
                  className="fx-gc-chip"
                  onClick={() => set("message")(text.slice(0, MESSAGE_LIMIT))}
                >
                  {text}
                </button>
              ))}
            </div>
          </section>

          {/* Delivery */}
          <section className="fx-gc-box">
            <h3 className="fx-gc-box-title" id="fx-gc-delivery-title">
              {__("How should we send it?")}
            </h3>
            <div
              className="fx-gc-delivery"
              role="radiogroup"
              aria-labelledby="fx-gc-delivery-title"
            >
              {deliveryOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={details.delivery === option.value}
                  className={`fx-gc-delivery-option${details.delivery === option.value ? " is-selected" : ""}`}
                  onClick={() => {
                    set("delivery")(option.value);
                    setShowErrors(false);
                  }}
                >
                  <option.icon size={18} aria-hidden="true" />
                  <strong>{option.title}</strong>
                  <span>{option.text}</span>
                </button>
              ))}
            </div>

            <div className="fx-gc-fields">
              {needsEmail && (
                <div className="fx-gc-field">
                  <label htmlFor="fx-gc-email">{__("Recipient’s email")}</label>
                  <input
                    id="fx-gc-email"
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    placeholder={__("giulia@example.com")}
                    value={details.email}
                    aria-invalid={showErrors && Boolean(errors.email)}
                    aria-describedby={
                      showErrors && errors.email
                        ? "fx-gc-email-error"
                        : undefined
                    }
                    onChange={(event) => set("email")(event.target.value)}
                  />
                  {showErrors && errors.email && (
                    <small id="fx-gc-email-error" className="fx-gc-field-error">
                      {errors.email}
                    </small>
                  )}
                </div>
              )}
              {details.delivery === "date" && (
                <div className="fx-gc-field">
                  <label htmlFor="fx-gc-date">{__("Send on")}</label>
                  <input
                    id="fx-gc-date"
                    type="date"
                    min={tomorrow()}
                    value={details.sendDate}
                    aria-invalid={showErrors && Boolean(errors.date)}
                    aria-describedby={
                      showErrors && errors.date ? "fx-gc-date-error" : undefined
                    }
                    onChange={(event) => set("sendDate")(event.target.value)}
                  />
                  {showErrors && errors.date && (
                    <small id="fx-gc-date-error" className="fx-gc-field-error">
                      {errors.date}
                    </small>
                  )}
                </div>
              )}
            </div>
            {!needsEmail && (
              <p className="fx-gc-hint">
                {__(
                  "We email the PDF to you after payment, ready to print and give.",
                )}
              </p>
            )}
          </section>
        </div>

        <aside className="fx-gc-personalise-side">
          {/* Preview and colour */}
          <section className="fx-gc-box">
            <div className="fx-gc-box-head">
              <h3 className="fx-gc-box-title">{__("Preview")}</h3>
              <div
                className="fx-gc-colors"
                role="radiogroup"
                aria-label={__("Card colour")}
              >
                {PREVIEW_COLORS.map((color, index) => (
                  <button
                    key={color}
                    type="button"
                    role="radio"
                    aria-checked={details.color === color}
                    aria-label={sprintf(__("Colour %d"), index + 1)}
                    className={`fx-gc-color${details.color === color ? " is-selected" : ""}`}
                    style={{ "--fx-gc-color": color }}
                    onClick={() => set("color")(color)}
                  />
                ))}
              </div>
            </div>

            <GiftCardPreview
              amount={amount}
              currency={card.currency}
              details={details}
            />

            <p
              className={`fx-gc-message-preview${details.message.trim() ? "" : " is-empty"}`}
            >
              {details.message.trim() || __("Your message will appear here.")}
            </p>
          </section>
        </aside>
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
          value={__("Continue")}
          onClick={handleContinue}
        />
      </div>
    </div>
  );
}
