// Gift checkout groups (gift_details, gift_customization, gift_delivery), built
// in one place so /checkout and the FlexiCart capture draft send the same
// values (docs/checkout-rest-api.md, "Gift checkout drafts"), and read back
// from a recovery's data.gift_checkout.

/** "+<digits>", or "" when the phone input holds nothing but the dial code. */
export const recipientPhone = (phoneNumber, dialCode = "") => {
  const digits = String(phoneNumber || "").replace(/\D/g, "");
  return digits && digits !== String(dialCode || "") ? `+${digits}` : "";
};

/** Whether a gift needs the recipient / card groups (not open-date purchases). */
export const isGiftCardPurchase = (gift, opendatepurchase) =>
  Boolean(gift) && !opendatepurchase;

/**
 * The gift groups of the /checkout request. Open-date purchases name the buyer
 * (billing) as recipient and have no card; other non-gift bookings send empty
 * groups.
 */
export const buildGiftCheckout = ({
  gift,
  opendatepurchase,
  receiverInfo = {},
  giftCustomization = {},
  billdata = {},
  recipientContact = "",
}) => {
  const giftCard = isGiftCardPurchase(gift, opendatepurchase);
  const fromRecipient = (value) => (giftCard ? (value ?? "") : "");
  const gift_details = {
    recipient_first_name: opendatepurchase
      ? (billdata.sgbm_field_1 ?? "")
      : fromRecipient(receiverInfo.firstName),
    recipient_last_name: fromRecipient(receiverInfo.lastName),
    recipient_email: opendatepurchase
      ? (billdata.sgbm_field_3 ?? "")
      : fromRecipient(receiverInfo.email),
    recipient_contact: giftCard ? recipientContact : "",
    recipient_address: fromRecipient(receiverInfo.address),
    recipient_country: fromRecipient(receiverInfo.country),
    recipient_state: fromRecipient(receiverInfo.state),
    recipient_city: fromRecipient(receiverInfo.city),
    recipient_postcode: fromRecipient(
      receiverInfo.postcode ?? receiverInfo.zip,
    ),
  };
  const voucherDelivery =
    giftCustomization.delivery === "me" ? "me" : "recipient";
  return {
    gift_details,
    gift_customization: giftCard
      ? {
          occasion_id: giftCustomization.occasionId ?? "",
          template_id: giftCustomization.template ?? "",
          personal_message: giftCustomization.message ?? "",
          font_key: giftCustomization.font ?? "",
        }
      : {},
    gift_delivery: giftCard
      ? {
          channel: "email",
          target:
            voucherDelivery === "me" ? "purchaser_email" : "recipient_email",
          // Scheduled delivery is not offered yet.
          timing: "immediate",
        }
      : {},
    voucher_delivery: giftCard ? voucherDelivery : "",
  };
};

/**
 * The gift groups of the /checkout request for a gift card (balance), from the
 * gift card shortcode (#react_sgbm_gift_card), as the native gift card
 * checkout sends them: the recipient (gift_details) and the delivery, plus the
 * card's message and colour as checkout form values (gift_card_message,
 * gift_card_color). The server reads those two from the form; only the
 * message font goes in gift_customization (a gift card has no template).
 * details: step1.giftCard.details.
 */
export const buildGiftCardProductCheckout = ({
  receiverInfo = {},
  details = {},
  recipientContact = "",
}) => ({
  gift_details: buildGiftCheckout({
    gift: true,
    opendatepurchase: false,
    receiverInfo,
    recipientContact,
  }).gift_details,
  gift_customization: details.font ? { font_key: String(details.font) } : {},
  gift_delivery: {
    channel: "email",
    target:
      details.delivery === "purchaser_email"
        ? "purchaser_email"
        : "recipient_email",
    timing: "immediate",
  },
  voucher_delivery: "",
  form_values: {
    gift_card_message: String(details.message ?? ""),
    gift_card_color: String(details.color ?? ""),
  },
});

const text = (value) =>
  value === null || value === undefined ? "" : String(value);

/**
 * Redux values from a recovery's data.gift_checkout, or null when nothing was
 * captured (older carts). receiverInfo / giftCustomization hold only the
 * restored fields; the Customize step derives names and template settings
 * from the IDs when it loads the catalogue.
 */
export const giftStateFromRecovery = (giftCheckout) => {
  if (!giftCheckout || typeof giftCheckout !== "object") return null;
  const details = giftCheckout.gift_details || {};
  const custom = giftCheckout.gift_customization || {};
  const delivery = giftCheckout.gift_delivery || {};

  const receiverInfo = {};
  const setField = (key, value) => {
    if (value !== undefined && value !== null) receiverInfo[key] = text(value);
  };
  setField("firstName", details.recipient_first_name);
  setField("lastName", details.recipient_last_name);
  setField("email", details.recipient_email);
  if (details.recipient_contact !== undefined) {
    // The phone input keeps digits with the dial code, without "+".
    receiverInfo.phoneNumber = text(details.recipient_contact).replace(
      /\D/g,
      "",
    );
  }
  setField("address", details.recipient_address);
  setField("country", details.recipient_country);
  setField("state", details.recipient_state);
  setField("city", details.recipient_city);
  if (details.recipient_postcode !== undefined) {
    receiverInfo.postcode = text(details.recipient_postcode);
    receiverInfo.zip = receiverInfo.postcode;
  }

  const giftCustomization = {};
  if (text(custom.occasion_id))
    giftCustomization.occasionId = custom.occasion_id;
  if (text(custom.template_id)) giftCustomization.template = custom.template_id;
  if (custom.personal_message !== undefined) {
    giftCustomization.message = text(custom.personal_message);
  }
  if (text(custom.font_key)) giftCustomization.font = text(custom.font_key);
  if (delivery.target) {
    giftCustomization.delivery =
      delivery.target === "purchaser_email" ? "me" : "recipient";
  }

  const restored =
    Object.keys(receiverInfo).length > 0 ||
    Object.keys(giftCustomization).length > 0;
  return restored ? { receiverInfo, giftCustomization } : null;
};
