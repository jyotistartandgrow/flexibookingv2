import { forwardRef } from "react";
import { createPortal } from "react-dom";
import { __ } from "../i18n";
import logo from "../assets/logo.webp";
import {
  CARD_HEIGHT_MM,
  CARD_WIDTH_MM,
  MESSAGE_SIZES_PT,
} from "../Utils/giftCardPdf";

// A5 portrait gift card (148 x 210 mm), laid out in millimetres:
//   1. artwork panel, full width, 148 x 105 mm (A6 landscape)
//   2. message box, 116 x 52 mm, 10 mm below the artwork, centred
//   3. gift voucher info: product (9 pt), then code · valid until (8 pt)
//   4. venue logo, max 45 x 14 mm, 10 mm from the bottom edge
const mm = (value) => `${value}mm`;

const styles = {
  sheet: {
    position: "absolute",
    left: "-10000px",
    top: 0,
    width: mm(CARD_WIDTH_MM),
    height: mm(CARD_HEIGHT_MM),
    overflow: "hidden",
    background: "#F6F3EE",
    color: "#3a3a3a",
    fontFamily: "'DM Sans', sans-serif",
    boxSizing: "border-box",
  },
  art: {
    position: "absolute",
    left: 0,
    top: 0,
    width: mm(CARD_WIDTH_MM),
    height: mm(105),
    backgroundColor: "#E3ECEF",
    backgroundSize: "cover",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
  },
  message: {
    position: "absolute",
    left: mm(16),
    top: mm(115),
    width: mm(116),
    height: mm(52),
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  messageText: {
    margin: 0,
    width: "100%",
    textAlign: "center",
    lineHeight: 1.45,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  divider: {
    position: "absolute",
    left: mm(16),
    top: mm(171),
    width: mm(116),
    height: 0,
    borderTop: "0.3mm solid #D6D1C8",
  },
  info: {
    position: "absolute",
    left: mm(16),
    top: mm(174),
    width: mm(116),
    textAlign: "center",
  },
  infoProduct: {
    margin: 0,
    fontSize: "9pt",
    lineHeight: 1.35,
    color: "#3a3a3a",
  },
  infoMeta: {
    margin: "1mm 0 0",
    fontSize: "8pt",
    lineHeight: 1.35,
    color: "#3a3a3a",
  },
  infoLabel: { color: "#8C8C8C" },
  infoDot: { color: "#B5B0A8", margin: "0 2mm" },
  // The logo is a background so html2canvas scales it with "contain".
  brand: {
    position: "absolute",
    left: mm((CARD_WIDTH_MM - 45) / 2),
    bottom: mm(10),
    width: mm(45),
    height: mm(14),
    backgroundImage: `url("${logo}")`,
    backgroundSize: "contain",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
  },
};

/**
 * The printable card, rendered off screen. `card` is `gift_card` from the
 * /thankyou response.
 */
const GiftCardSheet = forwardRef(function GiftCardSheet({ card }, ref) {
  if (!card) return null;
  const fontFamily = card.font_family
    ? `'${card.font_family}', 'DM Sans', sans-serif`
    : undefined;

  // Rendered into <body> so no page container can clip or restyle it.
  return createPortal(
    <div ref={ref} style={styles.sheet} aria-hidden="true" translate="no">
      <div
        style={{
          ...styles.art,
          backgroundImage: card.image ? `url("${card.image}")` : "none",
        }}
      />
      <div style={styles.message}>
        <p
          data-gift-message
          style={{
            ...styles.messageText,
            fontFamily,
            fontSize: `${MESSAGE_SIZES_PT[0]}pt`,
          }}
        >
          {card.personal_message}
        </p>
      </div>
      <div style={styles.divider} />
      <div style={styles.info}>
        {card.product && <p style={styles.infoProduct}>{card.product}</p>}
        <p style={styles.infoMeta}>
          {card.voucher_code && (
            <>
              <span style={styles.infoLabel}>{__("Code")}</span>{" "}
              {card.voucher_code}
            </>
          )}
          {card.voucher_code && card.valid_until && (
            <span style={styles.infoDot}>·</span>
          )}
          {card.valid_until && (
            <>
              <span style={styles.infoLabel}>{__("Valid until")}</span>{" "}
              {card.valid_until}
            </>
          )}
        </p>
      </div>
      <div style={styles.brand} />
    </div>,
    document.body,
  );
});

export default GiftCardSheet;
