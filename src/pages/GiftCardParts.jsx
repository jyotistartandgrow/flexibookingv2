import { useEffect, useRef, useState } from "react";
import { sprintf, __ } from "../i18n";
import {
  cardTextColor,
  formatCardAmount,
  getDeliveryOptions,
} from "../Utils/giftCard";

// Pieces shared by the Personalise and Checkout steps of the gift card page.

/**
 * Order details at the top of the page: the same card as the other
 * shortcodes (OrderDetailsCard.jsx, orderdetails.scss), with the same edit
 * and delete icons on the card (onEdit / onDelete).
 */
export function GiftCardSummary({
  card,
  amount,
  details,
  recipient = "",
  onEdit,
  onDelete,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const cardRef = useRef(null);
  const money = formatCardAmount(card, amount);
  const recipientName = String(recipient).trim();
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
                {recipientName && ` · ${sprintf(__("for %s"), recipientName)}`}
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
                {recipientName && (
                  <div className="time">
                    {sprintf(__("For %s"), recipientName)}
                  </div>
                )}
                {delivery && <div className="time">{delivery}</div>}
                {onEdit && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={__("Edit")}
                    onClick={() => {
                      setIsOpen(false);
                      onEdit();
                    }}
                  >
                    <i className="pi pi-pencil"></i>
                  </span>
                )}{" "}
                {onDelete && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={__("Delete")}
                    onClick={() => {
                      setIsOpen(false);
                      onDelete();
                    }}
                  >
                    <i className="pi pi-trash"></i>
                  </span>
                )}{" "}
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

/** The personalised card: business, amount, recipient and code. */
export function GiftCardPreview({ card, amount, details, recipient = "" }) {
  const recipientName = String(recipient).trim() || __("Giulia");
  return (
    <div
      className="fx-gc-preview fx-gc-preview-wide"
      style={{
        "--fx-gc-color": details.color,
        "--fx-gc-text": cardTextColor(details.color),
      }}
      aria-hidden="true"
    >
      <span className="fx-gc-preview-name">
        {card.businessName
          ? `${card.businessName} · ${__("Gift card")}`
          : __("Gift card")}
      </span>
      <strong className="fx-gc-preview-amount">
        {formatCardAmount(card, amount)}
      </strong>
      <span className="fx-gc-preview-foot">
        <span>{sprintf(__("For %s"), recipientName)}</span>
        <span className="fx-gc-preview-code">GIFT-••••-••••</span>
      </span>
    </div>
  );
}
