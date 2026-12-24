import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { sprintf, __ } from "../i18n";
import {
  getDeliveryOptions,
  isEmail,
  isHexColor,
  normalizeFonts,
  PREVIEW_COLORS,
} from "../Utils/giftCard";
import { cachedGet, SESSION_TTL } from "../Utils/Interceptor";
import { giftFontFamily, loadGiftFontsCss } from "../Utils/giftFonts";
import {
  setGiftCardDetails,
  setGiftCardSelection,
  setReceiverInfo,
  setStep,
  selectGiftCard,
} from "../store/step1Slice";
import { GiftCardPreview } from "./GiftCardParts";

// Step 2 of the gift card shortcode (SgbmGiftCard.jsx): the recipient, the
// message, the card colour and how the card is sent, as on the native gift
// card checkout. Shown while step1.step is "personalisestep".
// The recipient's name and email go to step1.receiverInfo (sent and checked
// by Checkout, like a service gift's recipient); message, colour and
// delivery to step1.giftCard.details. The server always needs the
// recipient's first name and email, whichever delivery is chosen.

const MESSAGE_LIMIT = 200;

export default function GiftCardPersonalise({ giftCardIds = [] }) {
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.step);
  const { card, amount, details } = useSelector(selectGiftCard);
  const receiverInfo = useSelector((state) => state.step1.receiverInfo);
  const [showErrors, setShowErrors] = useState(false);
  // Gift Recipient form settings for the last name (shown / required).
  const [lastName, setLastName] = useState({ enabled: true, required: false });
  const set = (field) => (value) =>
    dispatch(setGiftCardDetails({ [field]: value }));
  const setRecipient = (field) => (value) =>
    dispatch(setReceiverInfo({ [field]: value }));

  useEffect(() => {
    if (step !== "personalisestep") return undefined;
    let active = true;
    // Same request as Checkout (cached for the session).
    cachedGet("/gift-recipient-fields", { ttl: SESSION_TTL })
      .then(({ data }) => {
        const setting = data?.data?.last_name;
        if (!active || !data?.data || typeof data.data !== "object") return;
        setLastName(
          setting && typeof setting === "object"
            ? {
                enabled: Boolean(setting.enabled),
                required: Boolean(setting.enabled && setting.required),
              }
            : { enabled: false, required: false },
        );
      })
      .catch((error) => {
        console.error("Unable to load gift recipient fields", error);
      });
    return () => {
      active = false;
    };
  }, [step]);

  // Message fonts (same list as the native checkout). Their "BM Gift Print"
  // families come from the plugin stylesheet, loaded once per page.
  const fonts = card?.fonts || [];
  const fontCssUrl = card?.fontCssUrl || "";
  useEffect(() => {
    if (step === "personalisestep") loadGiftFontsCss(fontCssUrl);
  }, [step, fontCssUrl]);
  // A card chosen before the fonts were sent with it (saved in this browser
  // session) has none: load them from the same /gift-cards list (cached
  // from step 1) and keep them with the card.
  const idsParam = giftCardIds.join(",");
  const needsFonts =
    step === "personalisestep" && Boolean(card) && !fonts.length;
  useEffect(() => {
    if (!needsFonts) return undefined;
    let active = true;
    cachedGet(`/gift-cards${idsParam ? `?ids=${idsParam}` : ""}`)
      .then(({ data }) => {
        const loaded = normalizeFonts(data?.data?.fonts);
        if (!active || !loaded.length) return;
        dispatch(
          setGiftCardSelection({
            card: {
              ...card,
              fonts: loaded,
              fontCssUrl: String(data.data.font_css_url || ""),
            },
          }),
        );
      })
      .catch((error) => {
        console.error("Unable to load gift card fonts", error);
      });
    return () => {
      active = false;
    };
  }, [needsFonts, idsParam, card, dispatch]);
  const selectedFont =
    fonts.find((font) => font.key === details.font) || fonts[0] || null;

  const quickMessages = [
    __("Happy birthday"),
    __("Thank you so much"),
    __("Best wishes"),
  ];
  const deliveryOptions = getDeliveryOptions();
  const firstName = receiverInfo.firstName || "";
  const recipientLastName = receiverInfo.lastName || "";
  const recipientEmail = receiverInfo.email || "";

  const errors = {
    firstName: firstName.trim() ? "" : __("Enter the recipient’s first name."),
    lastName:
      lastName.required && !recipientLastName.trim()
        ? __("Enter the recipient’s last name.")
        : "",
    email: isEmail(recipientEmail) ? "" : __("Enter a valid email address."),
  };

  const handleContinue = () => {
    if (errors.firstName || errors.lastName || errors.email) {
      setShowErrors(true);
      return;
    }
    dispatch(setStep("checkoutstep"));
  };

  // Nothing to personalise until a card and amount are chosen (step 1).
  if (step !== "personalisestep" || !card || amount === null) return null;

  // Error text under a field, linked with aria-describedby.
  const fieldError = (key, id) =>
    showErrors && errors[key] ? (
      <small id={id} className="fx-gc-field-error">
        {errors[key]}
      </small>
    ) : null;
  const errorProps = (key, id) => ({
    "aria-invalid": showErrors && Boolean(errors[key]),
    "aria-describedby": showErrors && errors[key] ? id : undefined,
  });

  return (
    <div className="fx-leftcontentbox fx-gc-flow">
      <div className="fx-gc-personalise">
        {/* Details on the left, card preview on the right. */}
        <div className="fx-gc-personalise-grid">
          <div className="fx-gc-personalise-main">
            {/* Recipient and message */}
            <section className="fx-gc-box">
              <h3 className="fx-gc-box-title">{__("Who is it for?")}</h3>
              <div className="fx-gc-fields">
                <div className="fx-gc-field">
                  <label htmlFor="fx-gc-recipient-first">
                    {__("Recipient’s first name")}
                  </label>
                  <input
                    id="fx-gc-recipient-first"
                    type="text"
                    placeholder={__("Giulia")}
                    autoComplete="off"
                    value={firstName}
                    {...errorProps("firstName", "fx-gc-recipient-first-error")}
                    onChange={(event) =>
                      setRecipient("firstName")(event.target.value)
                    }
                  />
                  {fieldError("firstName", "fx-gc-recipient-first-error")}
                </div>
                {lastName.enabled && (
                  <div className="fx-gc-field">
                    <label htmlFor="fx-gc-recipient-last">
                      {lastName.required
                        ? __("Recipient’s last name")
                        : __("Recipient’s last name (optional)")}
                    </label>
                    <input
                      id="fx-gc-recipient-last"
                      type="text"
                      placeholder={__("Rossi")}
                      autoComplete="off"
                      value={recipientLastName}
                      {...errorProps("lastName", "fx-gc-recipient-last-error")}
                      onChange={(event) =>
                        setRecipient("lastName")(event.target.value)
                      }
                    />
                    {fieldError("lastName", "fx-gc-recipient-last-error")}
                  </div>
                )}
                <div className="fx-gc-field fx-gc-field-full">
                  <label htmlFor="fx-gc-email">{__("Recipient’s email")}</label>
                  <input
                    id="fx-gc-email"
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    placeholder={__("giulia@example.com")}
                    value={recipientEmail}
                    {...errorProps("email", "fx-gc-email-error")}
                    onChange={(event) =>
                      setRecipient("email")(event.target.value)
                    }
                  />
                  {fieldError("email", "fx-gc-email-error")}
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
              {fonts.length > 0 && (
                <div className="fx-gc-fields fx-gc-font-field">
                  <div className="fx-gc-field fx-gc-field-full">
                    <label htmlFor="fx-gc-font">{__("Message font")}</label>
                    <select
                      id="fx-gc-font"
                      value={selectedFont?.key || ""}
                      style={{
                        fontFamily: giftFontFamily(selectedFont?.family),
                      }}
                      onChange={(event) => set("font")(event.target.value)}
                    >
                      {fonts.map((font) => (
                        <option
                          key={font.key}
                          value={font.key}
                          style={{ fontFamily: giftFontFamily(font.family) }}
                        >
                          {font.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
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
                    onClick={() => set("delivery")(option.value)}
                  >
                    <option.icon size={18} aria-hidden="true" />
                    <strong>{option.title}</strong>
                    <span>{option.text}</span>
                  </button>
                ))}
              </div>
              <p className="fx-gc-hint">
                {details.delivery === "purchaser_email"
                  ? __(
                      "We email the gift card to you as a PDF after payment, ready to print or forward.",
                    )
                  : __(
                      "We email the gift card to the recipient as soon as the payment is complete.",
                    )}
              </p>
            </section>
          </div>

          <aside className="fx-gc-personalise-side">
            {/* Preview and colour */}
            <section className="fx-gc-box">
              <div className="fx-gc-box-head">
                <h3 className="fx-gc-box-title">{__("Preview")}</h3>
                <label
                  className="fx-gc-color-picker"
                  title={__("Choose card colour")}
                >
                  <span
                    className="fx-gc-color"
                    style={{
                      "--fx-gc-color": isHexColor(details.color)
                        ? details.color
                        : PREVIEW_COLORS[0],
                    }}
                    aria-hidden="true"
                  />
                  <input
                    type="color"
                    aria-label={__("Card colour")}
                    value={
                      isHexColor(details.color)
                        ? details.color.toLowerCase()
                        : PREVIEW_COLORS[0]
                    }
                    onChange={(event) =>
                      set("color")(event.target.value.toLowerCase())
                    }
                  />
                </label>
              </div>

              <GiftCardPreview
                card={card}
                amount={amount}
                details={details}
                recipient={firstName}
              />

              <p
                className={`fx-gc-message-preview${details.message.trim() ? "" : " is-empty"}`}
                style={
                  selectedFont
                    ? { fontFamily: giftFontFamily(selectedFont.family) }
                    : undefined
                }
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
            onClick={() => dispatch(setStep("giftcardstep"))}
          />
          <input
            type="submit"
            className="btn-primary fx-continue"
            value={__("Continue")}
            onClick={handleContinue}
          />
        </div>
      </div>
    </div>
  );
}
