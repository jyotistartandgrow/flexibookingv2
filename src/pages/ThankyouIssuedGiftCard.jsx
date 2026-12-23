import { useEffect } from "react";
import { __, sprintf } from "../i18n";
import { decodeHtml } from "../Utils/Functions";
import { giftFontFamily, loadGiftFontsCss } from "../Utils/giftFonts";
import { DEFAULT_CARD_COLOR } from "../Utils/giftCard";

/**
 * Gift card purchase (#react_sgbm_gift_card): the card it issued, on the
 * thank-you page, as on the native confirmation page: the card, its code,
 * original value, remaining balance, expiry, status and the PDF download.
 * card: issued_gift_card from the thank-you API ({ issued: false } while
 * the card is not issued yet).
 */
export default function ThankyouIssuedGiftCard({ card }) {
  const fontCssUrl = card?.font_css_url;
  useEffect(() => {
    loadGiftFontsCss(fontCssUrl);
  }, [fontCssUrl]);

  if (!card || typeof card !== "object") return null;

  if (!card.issued) {
    return (
      <div className="fx-issued-gc">
        <h4>{__("Gift Card details")}</h4>
        <p className="fx-issued-gc-pending">
          {__(
            "Your gift card is being issued. It will be sent by email shortly.",
          )}
        </p>
      </div>
    );
  }

  const text = (value) => decodeHtml(String(value ?? ""));
  const code =
    card.code || (card.code_suffix ? `•••• ${card.code_suffix}` : "");
  const message = String(card.personal_message || "").trim();
  const details = [
    [__("Gift card code"), code, "fx-issued-gc-code"],
    [__("Original value"), text(card.amount_formatted)],
    [__("Remaining balance"), text(card.balance_formatted)],
    [__("Expires"), card.expires || __("No expiry")],
    [__("Status"), card.status_label],
  ].filter(([, value]) => value);

  return (
    <div className="fx-issued-gc">
      <h4>{__("Gift Card details")}</h4>

      <div
        className="fx-issued-gc-card"
        style={{
          "--fx-issued-gc-color": card.card_color || DEFAULT_CARD_COLOR,
        }}
      >
        <div className="fx-issued-gc-card-main">
          <span className="fx-issued-gc-brand">
            {card.business_name
              ? `${card.business_name} · ${__("Gift card")}`
              : __("Gift card")}
          </span>
          <strong className="fx-issued-gc-amount">
            {text(card.amount_formatted)}
          </strong>
          {card.product_name && (
            <span className="fx-issued-gc-product">{card.product_name}</span>
          )}
          {message && (
            <span
              className="fx-issued-gc-message"
              style={{ fontFamily: giftFontFamily(card.font_family) }}
            >
              {message}
            </span>
          )}
          <span className="fx-issued-gc-people">
            {card.recipient_name && (
              <span>{sprintf(__("For %s"), card.recipient_name)}</span>
            )}
            {card.purchaser_name && (
              <span>{sprintf(__("From %s"), card.purchaser_name)}</span>
            )}
          </span>
        </div>
        <div className="fx-issued-gc-card-side">
          {card.image_url && (
            <img
              src={card.image_url}
              alt=""
              className="fx-issued-gc-image"
              crossOrigin="anonymous"
            />
          )}
          {card.code && (
            <span className="fx-issued-gc-card-code">{card.code}</span>
          )}
        </div>
      </div>

      <dl className="fx-issued-gc-details">
        {details.map(([label, value, className]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={className}>{value}</dd>
          </div>
        ))}
      </dl>

      {card.pdf_url && (
        <a
          className="fx-issued-gc-download"
          href={card.pdf_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {__("Download gift card PDF")}
        </a>
      )}
    </div>
  );
}
