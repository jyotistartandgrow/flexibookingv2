import { useEffect, useRef, useState } from "react";
import { sprintf, __ } from "../i18n";
import {
  BUSINESS_NAME,
  formatMoney,
  getDeliveryOptions,
} from "../Utils/giftCard";

// Pieces shared by the Personalise and Checkout steps of the gift card page.

/**
 * Order details at the top of the page: the same card as the other
 * shortcodes (OrderDetailsCard.jsx, orderdetails.scss).
 */
export function GiftCardSummary({ card, amount, details }) {
  const [isOpen, setIsOpen] = useState(false);
  const cardRef = useRef(null);
  const money = formatMoney(amount, card.currency);
  const recipient = details.recipient.trim();
  const sender = details.sender.trim();
  const delivery = getDeliveryOptions().find(
    (option) => option.value === details.delivery,
  )?.title;

  // Close when clicking outside, like the other order details cards.
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleClickOutside = (event) => {
      if (cardRef.current && !cardRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  return (
    <div className="fx-top-order-details-box">
      <div
        ref={cardRef}
        className={`fx-top-order-details-card ${isOpen ? "fx-is-open" : ""}`}
      >
        <div onClick={() => setIsOpen((value) => !value)}>
          <div className="fx-header-row">
            <span className="fx-title">{__("Order Details")}</span>
            <div className="fx-chevron"></div>
          </div>
          <div className="fx-summary-row">
            <div className="fx-info-group">
              <div className="fx-calendar-icon"></div>
              <span>
                {card.name}
                {recipient && ` · ${sprintf(__("for %s"), recipient)}`}
              </span>
            </div>
            <span className="fx-price">{money}</span>
          </div>
        </div>

        <div className="fx-collapsible-content">
          <div className="fx-servicelistbox">
            <div className="fx-serviceitem">
              <div className="itemname">
                {card.name}
                {(recipient || sender) && (
                  <div className="time">
                    {recipient && sprintf(__("For %s"), recipient)}
                    {recipient && sender && " · "}
                    {sender && sprintf(__("from %s"), sender)}
                  </div>
                )}
                {delivery && <div className="time">{delivery}</div>}
              </div>
              <div className="price">{money}</div>
            </div>
          </div>
          <div className="fx-totalbar">
            <p>
              {__("Total")} <span>{money}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The personalised card: business, amount, recipient, sender and code. */
export function GiftCardPreview({ amount, currency, details }) {
  const recipient = details.recipient.trim() || __("Giulia");
  const sender = details.sender.trim() || __("Marco");
  return (
    <div
      className="fx-gc-preview fx-gc-preview-wide"
      style={{ "--fx-gc-color": details.color }}
      aria-hidden="true"
    >
      <span className="fx-gc-preview-name">
        {BUSINESS_NAME} · {__("Gift card")}
      </span>
      <strong className="fx-gc-preview-amount">
        {formatMoney(amount, currency)}
      </strong>
      <span className="fx-gc-preview-foot">
        <span>{sprintf(__("For %1$s · from %2$s"), recipient, sender)}</span>
        <span className="fx-gc-preview-code">GIFT-••••-••••</span>
      </span>
    </div>
  );
}
