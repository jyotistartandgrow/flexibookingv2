import { useState, useEffect, useMemo, useRef } from "react";
import { useSelector, useDispatch, useStore } from "react-redux";
import { useNavigate } from "react-router-dom";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import Swal from "sweetalert2";
import axiosInstance, {
  cachedGet,
  isCached,
  SESSION_TTL,
} from "../Utils/Interceptor";
import useFetch from "../Utils/CustomHook";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import { InputSwitch } from "primereact/inputswitch";
import { Banknote, CreditCard, RefreshCw } from "lucide-react";
import {
  setReceiverInfo,
  setStep,
  setLoading,
  setBookingCoupons,
  setCouponlist,
  selectGiftCard,
  setGiftCardCredit,
} from "../store/step1Slice";
import { setCart } from "../store/step2Slice";
import { applyCouponToBooking } from "../Utils/coupons";
import closeicon from "../assets/close2.svg";
import {
  setBillingDetails,
  setCheckoutkey,
  setPaymentstring,
  setSelectedPaymentMethod,
  setSessionExpired,
  setRecoveredCustomer,
} from "../store/step4Slice";
import FlexiCartGdprNotice from "../components/FlexiCartGdprNotice";
import CheckoutFormField from "../components/CheckoutFormField";
import {
  defaultFieldValue,
  fieldValueForServer,
  isBlankValue,
  splitCheckoutForms,
} from "../Utils/checkoutForms";
import {
  currentPageUrl,
  customerFromBilling,
  queueCapture,
} from "../Utils/flexicart";
import GiftCardPreviewButton from "./Giftcardpreviewbutton";
import {
  buildGiftCardProductCheckout,
  buildGiftCheckout,
  isGiftCardPurchase,
  recipientPhone,
} from "../Utils/giftCheckout";
import {
  toPlainText,
  toSafeUrl,
  validateEmail,
  validatePhoneForCountry,
} from "../Utils/Functions";
import CouponSection from "./CouponSection";
import GiftCardCreditSection from "./GiftCardCreditSection";
import {
  creditCoversOrder,
  creditForBooking,
  isCreditPaymentCard,
} from "../Utils/giftCardCredit";
import { useRegionalPreferences } from "../Utils/regionalPreferences";
import { __, sprintf, withElement } from "../i18n";

// Gift recipient field settings used until /gift-recipient-fields answers (or
// if it fails): the backend's defaults, where every field is shown and only
// the first name and email are required.
const DEFAULT_RECIPIENT_FIELDS = {
  first_name: { enabled: true, required: true },
  last_name: { enabled: true, required: false },
  email: { enabled: true, required: true },
  phone: { enabled: true, required: false },
  address: { enabled: true, required: false },
  city: { enabled: true, required: false },
  state: { enabled: true, required: false },
  country: { enabled: true, required: false },
  postcode: { enabled: true, required: false },
};

// Gift card shortcode: recipient fields asked on its Personalise step, and
// the ones that can still be asked here.
const GIFT_CARD_PERSONALISE_RECIPIENT = ["first_name", "last_name", "email"];
const GIFT_RECIPIENT_EXTRA_FIELDS = [
  "phone",
  "address",
  "city",
  "state",
  "country",
  "postcode",
];

// /checkout validation field names -> the receiver error keys and billing /
// invoice fields of this form, so a server rejection highlights the right
// input. The server keys errors by the form's field_key (billing_address_1)
// or, for core-required data, by the field's mapping (customer.phone).
const SERVER_RECEIVER_FIELDS = {
  recipient_first_name: "firstName",
  recipient_last_name: "lastName",
  recipient_email: "email",
  recipient_phone: "phoneNumber",
  recipient_contact: "phoneNumber",
  recipient_address: "address",
  recipient_city: "city",
  recipient_state: "state",
  recipient_country: "country",
  recipient_postcode: "postcode",
  "gift_recipient.first_name": "firstName",
  "gift_recipient.last_name": "lastName",
  "gift_recipient.email": "email",
  "gift_recipient.phone": "phoneNumber",
  "gift_recipient.address": "address",
  "gift_recipient.city": "city",
  "gift_recipient.state": "state",
  "gift_recipient.country": "country",
  "gift_recipient.postcode": "postcode",
};
const SERVER_BILLING_FIELDS = {
  billing_first_name: "sgbm_field_1",
  billing_last_name: "sgbm_field_2",
  billing_email: "sgbm_field_3",
  billing_phone: "sgbm_field_4",
  billing_contact: "sgbm_field_4",
  billing_address: "sgbm_field_5",
  billing_address_1: "sgbm_field_5",
  billing_city: "sgbm_field_6",
  billing_state: "sgbm_field_7",
  billing_country: "sgbm_field_8",
  billing_postcode: "sgbm_field_9",
  "customer.first_name": "sgbm_field_1",
  "customer.last_name": "sgbm_field_2",
  "customer.email": "sgbm_field_3",
  "customer.phone": "sgbm_field_4",
  "billing.address_1": "sgbm_field_5",
  "billing.city": "sgbm_field_6",
  "billing.state": "sgbm_field_7",
  "billing.country": "sgbm_field_8",
  "billing.postcode": "sgbm_field_9",
  // Invoice fields use the same names in billing_details and on this form.
  invoice_company_name: "invoice_company_name",
  invoice_vat_id: "invoice_vat_id",
  invoice_company_address: "invoice_company_address",
  invoice_company_country: "invoice_company_country",
};

const formatInternationalPhone = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? `+${digits}` : "";
};

export default function Checkout(props) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.step);
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  const store = useStore();
  const couponcode = useSelector((state) => state.step1.couponcode);
  const bookingCoupons = useSelector((state) => state.step1.bookingCoupons);
  const checkoutkey = useSelector((state) => state.step4.checkoutkey);
  const receiverInfo = useSelector((state) => state.step1.receiverInfo);
  const gift = useSelector((state) => state.step1.gift);
  const giftCustomization = useSelector(
    (state) => state.step1.giftCustomization || { message: "" },
  );
  const opendatepurchase = useSelector((state) => state.step1.opendatepurchase);
  // Gift card shortcode (#react_sgbm_gift_card): a gift card (balance). Its
  // recipient name and email, message, colour and delivery come from the
  // Personalise step; this page adds the buyer, any other recipient fields
  // and the payment, like the native gift card checkout.
  const giftcardpurchase = useSelector((state) => state.step1.giftcardpurchase);
  const giftCardDetails = useSelector(selectGiftCard).details;
  // Gift recipient section and checks: service gifts and gift cards.
  const hasGiftRecipient = (gift && !opendatepurchase) || giftcardpurchase;
  // Gifts and gift cards are paid in full online.
  const onlinePaymentOnly = gift || giftcardpurchase;
  const voucherDetail = useSelector((state) => state.step3.voucherdetail);
  const redeemBooking = useSelector((state) => state.step1.redeemBooking);
  // Billing details restored from a FlexiCart recovery link (copied once).
  const recoveredCustomer = useSelector(
    (state) => state.step4.recoveredCustomer,
  );

  const { data: countries } = useFetch("/countries", {
    method: "get",
  });
  const [billdata, setBilldata] = useState({});
  const [states, setState] = useState({});
  const [term, setTerm] = useState(false);
  const [invoice, setInvoice] = useState(false);
  const [numberOnly, setNumberOnly] = useState("");
  // Remounts the billing PhoneInput after a prefill. When its country and
  // value props change together it only applies the country (showing just
  // the dial code), so a prefill that sets both needs a fresh input.
  const [billingPhoneKey, setBillingPhoneKey] = useState(0);
  // The prefilled phone (digits) until the visitor edits it. A later country
  // change (site country, /settings arriving) would make PhoneInput replace it
  // with the new dial code, so the input is remounted to keep it.
  const prefilledPhone = useRef("");
  const [phoneValid, setPhoneValid] = useState(true);
  const [rphoneValid, setRPhoneValid] = useState(true);
  const [errorlist, setErrorlist] = useState({});
  const [receiverErrors, setReceiverErrors] = useState({});
  // Messages /checkout gave for fields it refused, shown under those fields
  // instead of the default text. Keys: sgbm_field_N (billing), receiver
  // error keys (firstName, phoneNumber, ...) for the gift receiver.
  const [serverBillingMessages, setServerBillingMessages] = useState({});
  const [serverReceiverMessages, setServerReceiverMessages] = useState({});
  // Forms > Gift Recipient settings: which recipient fields show / are required.
  const [recipientFields, setRecipientFields] = useState(
    DEFAULT_RECIPIENT_FIELDS,
  );
  const recipientField = (key) =>
    recipientFields[key] || DEFAULT_RECIPIENT_FIELDS[key];
  // Gift card: the recipient's name and email are filled in on the
  // Personalise step, so only the other enabled recipient fields show here.
  const showRecipientField = (key) =>
    recipientField(key).enabled &&
    !(giftcardpurchase && GIFT_CARD_PERSONALISE_RECIPIENT.includes(key));
  const showGiftRecipientSection =
    hasGiftRecipient &&
    (!giftcardpurchase ||
      GIFT_RECIPIENT_EXTRA_FIELDS.some((key) => recipientField(key).enabled));
  const [configuredFields, setVisibleField] = useState({});
  // Checkout fields from Forms for this booking (/checkout-fields): the same
  // fields, labels, required flags and conditions as the native checkout.
  // null until loaded, for voucher redemption, and on servers without that
  // endpoint (then /get-fields says which standard fields show).
  const [checkoutForms, setCheckoutForms] = useState(null);
  const [refreshFieldKeys, setRefreshFieldKeys] = useState([]);
  // Fields with no fixed place on this page (Address Line 2, fields the admin
  // added, extra forms), keyed by Forms field key, and their errors.
  const [extraValues, setExtraValues] = useState({});
  const [extraErrors, setExtraErrors] = useState({});
  const formLayout = useMemo(
    () => splitCheckoutForms(checkoutForms),
    [checkoutForms],
  );
  const standardFields = formLayout.standard;
  const formsVisibleFields = useMemo(
    () =>
      Object.fromEntries(Object.keys(standardFields).map((key) => [key, true])),
    [standardFields],
  );
  const baseVisibleFields = checkoutForms
    ? formsVisibleFields
    : configuredFields;
  const visibleField = props.redeemBooking
    ? {
        ...baseVisibleFields,
        sgbm_field_5: true,
        sgbm_field_6: true,
        sgbm_field_7: true,
        sgbm_field_8: true,
        sgbm_field_9: true,
      }
    : baseVisibleFields;
  // Required as set in Forms. With /get-fields: every shown field except
  // Last Name and State, as before.
  const isRequiredField = (key) =>
    checkoutForms
      ? Boolean(standardFields[key]?.required)
      : Boolean(visibleField[key]) &&
        !["sgbm_field_2", "sgbm_field_7"].includes(key);
  // The admin's label (Forms) for a standard field, else this page's own.
  const fieldLabel = (key, fallback) => standardFields[key]?.label || fallback;
  const fieldPlaceholder = (key, fallback) =>
    standardFields[key]?.placeholder || fieldLabel(key, fallback);
  const requiredMark = (key) =>
    isRequiredField(key) ? (
      <span className="fx-required-mark" aria-hidden="true">
        {" *"}
      </span>
    ) : null;
  // Values for the /checkout-fields conditions, keyed by Forms field key.
  const formsValues = useMemo(() => {
    const values = { ...extraValues };
    Object.entries(standardFields).forEach(([key, field]) => {
      values[field.key] = billdata[key] ?? "";
    });
    return values;
  }, [billdata, extraValues, standardFields]);
  const setExtraValue = (key, value) => {
    setExtraValues((current) => ({ ...current, [key]: value }));
    setExtraErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };
  // The country of an extra field's address: its linked country field, or
  // the country field of the same address (billing: the billing Country).
  const countryFor = (field) => {
    const valueOf = (fieldKey) => {
      const standard = Object.entries(standardFields).find(
        ([, item]) => item.key === fieldKey,
      );
      return standard ? billdata[standard[0]] : extraValues[fieldKey];
    };
    if (field.country_field) return valueOf(field.country_field) || "";
    const prefix = String(field.mapping || "").split(".")[0];
    if (prefix === "billing" || prefix === "customer") {
      return billdata.sgbm_field_8 || "";
    }
    const country = formLayout.extraFields.find(
      (item) =>
        item.type === "country" &&
        String(item.mapping || "").startsWith(`${prefix}.`),
    );
    return country ? extraValues[country.key] || "" : "";
  };
  // A half-width field that would be alone on its row (no half-width field
  // after it) takes the full row instead of leaving half of it blank.
  const fillRows = (fields) => {
    let rowOpen = false;
    return fields.map((field, index) => {
      if (field.width === "full") {
        rowOpen = false;
        return field;
      }
      if (rowOpen) {
        rowOpen = false;
        return field;
      }
      const next = fields[index + 1];
      if (!next || next.width === "full") return { ...field, width: "full" };
      rowOpen = true;
      return field;
    });
  };
  const renderExtraFields = (fields) =>
    fields.length > 0 && (
      <div className="fx-inputgroup fx-form-fields">
        {fillRows(fields).map((field) => (
          <CheckoutFormField
            key={field.key}
            field={field}
            value={extraValues[field.key] ?? defaultFieldValue(field)}
            onChange={(value) => setExtraValue(field.key, value)}
            error={extraErrors[field.key]}
            countries={countries?.data}
            countryValue={countryFor(field)}
            phoneCountry={countryFor(field).toLowerCase() || phoneCountry}
          />
        ))}
      </div>
    );
  // Defaults from /settings regional_preferences (country, phone country).
  const { country: siteCountry, phoneCountry } = useRegionalPreferences();
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [paymentGroups, setPaymentGroups] = useState([]);
  const [selectedPaymentCard, setSelectedPaymentCard] = useState(null);
  const [paymentMethodsLoading, setPaymentMethodsLoading] = useState(false);
  const [paymentMethodsError, setPaymentMethodsError] = useState("");
  // Gift card credit for this booking (GiftCardCreditSection). While it is
  // applied only card payment is offered, for the remaining amount; when it
  // covers the whole order the booking is confirmed without payment.
  const giftCardCredit = creditForBooking(
    useSelector((state) => state.step1.giftCardCredit),
    bookingkey,
  );
  const creditApplied = Boolean(giftCardCredit?.applied);
  const creditCoversAll = creditCoversOrder(giftCardCredit);
  const visiblePaymentGroups = useMemo(
    () =>
      creditApplied
        ? paymentGroups
            .map((group) => ({
              ...group,
              cards: (group.cards || []).filter(isCreditPaymentCard),
            }))
            .filter((group) => group.cards.length > 0)
        : paymentGroups,
    [paymentGroups, creditApplied],
  );

  useEffect(() => {
    setErrorlist({});
    setServerBillingMessages({});
  }, [billdata]);

  useEffect(() => {
    setServerReceiverMessages({});
  }, [receiverInfo]);

  useEffect(() => {
    if (step != "checkoutstep") {
      return;
    }
    getFields();
    getRecipientFields();
  }, [step, bookingkey]);

  // Extra fields start with their Forms default.
  useEffect(() => {
    if (!formLayout.extraFields.length) return;
    setExtraValues((current) => {
      let changed = false;
      const next = { ...current };
      formLayout.extraFields.forEach((field) => {
        if (!(field.key in next)) {
          next[field.key] = defaultFieldValue(field);
          changed = true;
        }
      });
      return changed ? next : current;
    });
  }, [formLayout]);

  // Fields shown on a condition: ask again when a field the conditions use
  // (refresh_fields) or the payment method changes, after a short pause.
  const refreshSignature =
    checkoutForms && step === "checkoutstep"
      ? JSON.stringify([
          selectedPaymentCard?.method || "",
          refreshFieldKeys.map((key) => formsValues[key] ?? ""),
        ])
      : "";
  const formsRefreshedWith = useRef("");
  useEffect(() => {
    if (!refreshSignature) return undefined;
    if (!formsRefreshedWith.current) {
      formsRefreshedWith.current = refreshSignature;
      return undefined;
    }
    if (formsRefreshedWith.current === refreshSignature) return undefined;
    const timer = setTimeout(() => {
      formsRefreshedWith.current = refreshSignature;
      loadCheckoutForms({ quiet: true });
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignature]);

  useEffect(() => {
    if (step != "checkoutstep" || !bookingkey) {
      return;
    }
    getPaymentMethods();
  }, [step, gift, bookingkey]);

  // With gift card credit, a payment choice other than card payment is
  // replaced by the first card payment.
  useEffect(() => {
    if (!creditApplied || isCreditPaymentCard(selectedPaymentCard)) return;
    const card =
      visiblePaymentGroups.flatMap((group) => group.cards || [])[0] || null;
    setSelectedPaymentCard(card);
    dispatch(setSelectedPaymentMethod(card?.method || null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditApplied, visiblePaymentGroups]);

  useEffect(() => {
    if (step !== "checkoutstep" || !props.redeemBooking) return;

    const recipient = voucherDetail?.recepient_data;
    if (!recipient) return;

    setBilldata((current) => ({
      ...current,
      sgbm_field_1: recipient.recipient_first_name || "",
      sgbm_field_2: recipient.recipient_last_name || "",
      sgbm_field_3: recipient.recipient_email || "",
      sgbm_field_4: recipient.recipient_contact || "",
      sgbm_field_5: recipient.recipient_address || "",
      sgbm_field_6: recipient.recipient_city || "",
      sgbm_field_7: recipient.recipient_state || "",
      sgbm_field_8: recipient.recipient_country || "",
      sgbm_field_9: recipient.recipient_postcode || "",
    }));
    setNumberOnly(recipient.recipient_contact || "");
    prefilledPhone.current = String(recipient.recipient_contact || "");
    setBillingPhoneKey((key) => key + 1);

    if (recipient.recipient_country) {
      getState(recipient.recipient_country);
    }
  }, [step, props.redeemBooking, voucherDetail]);

  // Pre-select the site country (/settings regional_preferences) in an empty,
  // visible billing Country field — once per booking, so a visitor who clears
  // it isn't overridden. A voucher recipient's own country takes priority.
  // Coupons checked on the date screen ("Checked"): apply them to this
  // booking as soon as checkout opens, so the discount shows in the order
  // summary before paying. Accepted ones are recorded as applied to this
  // booking (the payment step skips them); refused ones show their error and
  // are dropped so they aren't retried.
  const couponsAppliedFor = useRef(null);
  useEffect(() => {
    if (step !== "checkoutstep" || !bookingkey) return;
    const applied =
      bookingCoupons?.bookingKey === bookingkey ? bookingCoupons.codes : [];
    const pending = (couponcode || []).filter(
      (code) => !applied.includes(code),
    );
    if (pending.length === 0) return;
    const runKey = `${bookingkey}|${pending.join(",")}`;
    if (couponsAppliedFor.current === runKey) return;
    couponsAppliedFor.current = runKey;

    (async () => {
      dispatch(setLoading(true));
      let latestCart = store.getState().step2.cart;
      const accepted = [...applied];
      const refused = [];
      try {
        for (const code of pending) {
          const result = await applyCouponToBooking(
            bookingkey,
            code,
            latestCart,
          );
          if (result.ok) {
            latestCart = result.cart;
            dispatch(setCart(latestCart));
            accepted.push(code);
          } else {
            refused.push(code);
            Swal.fire({
              iconHtml: `<img class="fx-coupon-close-icon" src="${closeicon}">`,
              titleText: toPlainText(sprintf(__("%s Coupon Error"), code)),
              text: result.error,
              customClass: { popup: "fx-coupon-box-popup" },
            });
          }
        }
      } catch (error) {
        // Network error: leave the rest for the payment step to try again.
        console.error("Unable to apply the coupons.", error);
      } finally {
        dispatch(
          setBookingCoupons({
            bookingKey: bookingkey,
            codes: [...new Set(accepted)],
          }),
        );
        if (refused.length > 0) {
          dispatch(
            setCouponlist(
              (store.getState().step1.couponcode || []).filter(
                (code) => !refused.includes(code),
              ),
            ),
          );
        }
        dispatch(setLoading(false));
      }
    })();
  }, [step, bookingkey, couponcode, bookingCoupons, dispatch, store]);

  const countryPrefilledFor = useRef(null);

  // FlexiCart recovery link: fill the billing form with the details saved
  // with the abandoned cart. Runs before the site-country prefill below, and
  // marks this booking as prefilled so the saved country is kept.
  useEffect(() => {
    if (step !== "checkoutstep" || !recoveredCustomer) return;
    const customer = recoveredCustomer;
    const phoneDigits = String(customer.phone || "").replace(/\D/g, "");
    setBilldata((current) => ({
      ...current,
      sgbm_field_1: customer.first_name || current.sgbm_field_1 || "",
      sgbm_field_2: customer.last_name || current.sgbm_field_2 || "",
      sgbm_field_3: customer.email || current.sgbm_field_3 || "",
      sgbm_field_4: phoneDigits || current.sgbm_field_4 || "",
      sgbm_field_5: customer.address || current.sgbm_field_5 || "",
      sgbm_field_6: customer.city || current.sgbm_field_6 || "",
      ...(customer.country
        ? { sgbm_field_8: customer.country, sgbm_field_7: "" }
        : {}),
      sgbm_field_9: customer.postcode || current.sgbm_field_9 || "",
    }));
    if (phoneDigits) {
      setNumberOnly(phoneDigits);
      prefilledPhone.current = phoneDigits;
      setBillingPhoneKey((key) => key + 1);
    }
    if (customer.country) {
      countryPrefilledFor.current = bookingkey;
      getState(customer.country);
    }
    dispatch(setRecoveredCustomer(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, recoveredCustomer]);

  // FlexiCart: save what the visitor types, once they pause (1s), so an
  // abandoned checkout can be recovered by email. Invalid emails and phone
  // numbers are not sent; the state field has no FlexiCart equivalent.
  useEffect(() => {
    if (step !== "checkoutstep" || !bookingkey || props.redeemBooking) return;
    const phoneDigits = String(billdata.sgbm_field_4 || "").replace(/\D/g, "");
    const customer = customerFromBilling(billdata, {
      emailValid: validateEmail(String(billdata.sgbm_field_3 || "").trim()),
      phone:
        phoneValid && phoneDigits.length > 4
          ? formatInternationalPhone(phoneDigits)
          : "",
    });
    if (!Object.values(customer).some((value) => String(value).trim())) return;
    queueCapture(
      {
        booking_key: bookingkey,
        react_flow: props.flowId,
        checkout_page_url: currentPageUrl(),
        ...customer,
      },
      { delay: 1000 },
    );
  }, [
    step,
    bookingkey,
    billdata,
    phoneValid,
    props.redeemBooking,
    props.flowId,
  ]);

  // FlexiCart gift draft: FlexiCartTracker sends the gift groups, with a
  // rough check of the recipient phone. When the phone field is shown here,
  // its country is known: send the properly checked value too (queued after
  // the tracker's, so it wins). A half-typed number is not sent; a cleared
  // one is sent as "" and clears the saved value.
  const recipientPhoneEnabled = recipientField("phone").enabled;
  useEffect(() => {
    if (
      step !== "checkoutstep" ||
      !bookingkey ||
      props.redeemBooking ||
      !isGiftCardPurchase(gift, opendatepurchase) ||
      !recipientPhoneEnabled ||
      !selectedCountry
    )
      return;
    const contact = recipientPhone(
      receiverInfo.phoneNumber,
      selectedCountry.dialCode,
    );
    if (contact && !rphoneValid) return;
    queueCapture(
      {
        booking_key: bookingkey,
        react_flow: props.flowId,
        gift_details: { recipient_contact: contact },
      },
      { delay: 1000 },
    );
  }, [
    step,
    bookingkey,
    gift,
    opendatepurchase,
    receiverInfo.phoneNumber,
    selectedCountry,
    rphoneValid,
    recipientPhoneEnabled,
    props.redeemBooking,
    props.flowId,
  ]);

  useEffect(() => {
    if (step !== "checkoutstep" || !siteCountry || !visibleField.sgbm_field_8)
      return;
    if (billdata.sgbm_field_8 || countryPrefilledFor.current === bookingkey)
      return;
    if (props.redeemBooking && voucherDetail?.recepient_data?.recipient_country)
      return;
    countryPrefilledFor.current = bookingkey;
    setBilldata((current) =>
      current.sgbm_field_8
        ? current
        : { ...current, sgbm_field_8: siteCountry, sgbm_field_7: "" },
    );
    getState(siteCountry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    step,
    siteCountry,
    visibleField.sgbm_field_8,
    billdata.sgbm_field_8,
    bookingkey,
    props.redeemBooking,
    voucherDetail,
  ]);

  // A prefilled phone survives a later country change (see prefilledPhone).
  const billingPhoneCountry =
    billdata.sgbm_field_8?.toLowerCase() || phoneCountry;
  const phoneCountryShown = useRef(billingPhoneCountry);
  useEffect(() => {
    if (phoneCountryShown.current === billingPhoneCountry) return;
    phoneCountryShown.current = billingPhoneCountry;
    if (
      prefilledPhone.current &&
      String(billdata.sgbm_field_4 || "") === prefilledPhone.current
    ) {
      setBillingPhoneKey((key) => key + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billingPhoneCountry]);

  // Gift Recipient form settings. Not critical: on failure the defaults stay.
  const getRecipientFields = async () => {
    try {
      const { data } = await cachedGet("/gift-recipient-fields", {
        ttl: SESSION_TTL,
      });
      const fields = data?.data;
      if (fields && typeof fields === "object" && !Array.isArray(fields)) {
        // A field the Gift Recipient form doesn't have (e.g. its address
        // fields were removed) isn't in the response: hide it. First name and
        // email are always required by the server, so they always show.
        const next = {};
        Object.keys(DEFAULT_RECIPIENT_FIELDS).forEach((key) => {
          const setting = fields[key];
          next[key] =
            setting && typeof setting === "object"
              ? {
                  enabled: Boolean(setting.enabled),
                  required: Boolean(setting.enabled && setting.required),
                }
              : { enabled: false, required: false };
        });
        next.first_name = { enabled: true, required: true };
        next.email = { enabled: true, required: true };
        setRecipientFields(next);
      }
    } catch (error) {
      console.error("Unable to load gift recipient fields", error);
    }
  };

  // Checkout fields from Forms for this booking. false when the server has
  // no /checkout-fields (older plugin) or it could not answer.
  const loadCheckoutForms = async ({ quiet = false } = {}) => {
    const key = bookingkey;
    if (!quiet) {
      dispatch(setLoading(true));
      formsRefreshedWith.current = "";
    }
    try {
      const { data } = await axiosInstance.post("/checkout-fields", {
        booking_key: key,
        values: formsValues,
        payment_method: selectedPaymentCard?.method || "",
      });
      const forms = data?.data?.forms;
      if (!Array.isArray(forms)) return false;
      // A newer booking replaced this one meanwhile.
      if (key !== store.getState().step3.bookingkey) return true;
      setCheckoutForms(forms);
      setRefreshFieldKeys(
        Array.isArray(data.data.refresh_fields) ? data.data.refresh_fields : [],
      );
      return true;
    } catch (error) {
      if (!quiet) console.warn("Checkout fields from Forms unavailable", error);
      return false;
    } finally {
      if (!quiet) dispatch(setLoading(false));
    }
  };

  // Forms for this booking; else the standard fields shown per /get-fields,
  // which don't change during a visit: loaded once.
  const getFieldsRequest = async () => {
    if (!props.redeemBooking && bookingkey && (await loadCheckoutForms())) {
      return;
    }
    setCheckoutForms(null);
    const cached = isCached("/get-fields");
    if (!cached) dispatch(setLoading(true));
    const { data } = await cachedGet("/get-fields", { ttl: SESSION_TTL });
    if (data) {
      const fields = data.data; // Handle nested data structure
      if (Array.isArray(fields)) {
        fields.forEach((field) => {
          if (field.field_options && field.field_options.is_visible == 1) {
            setVisibleField((prev) => ({ ...prev, [field.field_key]: true }));
          }
        });
      }
    }

    if (!cached) dispatch(setLoading(false));
  };

  const getPaymentMethods = async () => {
    if (!bookingkey) {
      return;
    }

    setPaymentMethodsLoading(true);
    setPaymentMethodsError("");
    dispatch(setSelectedPaymentMethod(null));

    try {
      const { data } = await axiosInstance.post(`/payment-methods`, {
        booking_key: bookingkey,
        checkout_key: checkoutkey,
      });
      const paymentData = data?.data;
      const responseGroups = Array.isArray(paymentData?.groups)
        ? paymentData.groups
        : [];
      const responseCards = Array.isArray(paymentData?.cards)
        ? paymentData.cards
        : [];
      const groups = onlinePaymentOnly
        ? responseGroups
            .map((group) => ({
              ...group,
              cards: (group.cards || []).filter(
                (card) =>
                  card.method === "online" && card.id != "partial_payment",
              ),
            }))
            .filter((group) => group.cards.length > 0)
        : responseGroups;
      const cards = onlinePaymentOnly
        ? responseCards.filter(
            (card) => card.method === "online" && card.id != "partial_payment",
          )
        : responseCards;
      const selectedCardIsAvailable = cards.some(
        (card) => card.id === paymentData?.selected_card?.id,
      );
      const defaultCard =
        (selectedCardIsAvailable ? paymentData.selected_card : null) ||
        cards.find((card) => card.selected) ||
        groups
          .flatMap((group) => group.cards || [])
          .find((card) => card.selected) ||
        cards[0] ||
        groups.flatMap((group) => group.cards || [])[0] ||
        null;
      setPaymentGroups(groups);
      setSelectedPaymentCard(defaultCard);
      dispatch(setSelectedPaymentMethod(defaultCard?.method || null));

      if (groups.length === 0) {
        setPaymentMethodsError(
          __("No payment methods are currently available."),
        );
      }
    } catch (error) {
      setPaymentGroups([]);
      setSelectedPaymentCard(null);
      setPaymentMethodsError(
        error?.data?.message ||
          error?.message ||
          __("Unable to load payment methods. Please try again."),
      );
    } finally {
      setPaymentMethodsLoading(false);
    }
  };

  const getStateRequest = async (country) => {
    dispatch(setLoading(true));
    const { data } = await axiosInstance(`/states?country_code=${country}`, {
      method: "get",
    });

    if (data?.data) {
      setState(data?.data);
      dispatch(setLoading(false));
    }
  };

  const checkoutRequest = async () => {
    setServerBillingMessages({});
    setServerReceiverMessages({});
    // Gift card credit that can no longer be used must be removed first.
    if (giftCardCredit?.needsRemoval) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 4000,
        icon: "error",
        title:
          giftCardCredit.error ||
          __("Your gift card reservation expired. Apply the code again."),
      });
      return;
    }
    if (!selectedPaymentCard && !creditCoversAll) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title: __("Please choose a payment method before proceeding"),
      });
      return;
    }

    // Validate gift receiver information for gifts and gift cards
    if (hasGiftRecipient) {
      const errors = {};

      // Shown / required per the Gift Recipient form settings
      // (/gift-recipient-fields). First name and email are always required.
      const isBlank = (value) => !String(value || "").trim();
      const requiredBlank = (key, value) =>
        recipientField(key).enabled &&
        recipientField(key).required &&
        isBlank(value);

      if (requiredBlank("first_name", receiverInfo.firstName)) {
        errors.firstName = true;
      }
      if (requiredBlank("last_name", receiverInfo.lastName)) {
        errors.lastName = true;
      }

      if (
        recipientField("email").enabled &&
        (recipientField("email").required || !isBlank(receiverInfo.email)) &&
        !validateEmail(receiverInfo.email || "")
      ) {
        errors.email = true;
      }

      if (recipientField("phone").enabled) {
        // The phone input holds the dial code even when no number is typed.
        const phoneDigits = String(receiverInfo.phoneNumber || "").replace(
          /\D/g,
          "",
        );
        const dialCode = String(selectedCountry?.dialCode || "");
        const phoneBlank = !phoneDigits || phoneDigits === dialCode;
        if (
          (recipientField("phone").required && phoneBlank) ||
          (!phoneBlank && !rphoneValid)
        ) {
          errors.phoneNumber = true;
        }
      }

      if (requiredBlank("address", receiverInfo.address)) {
        errors.address = true;
      }
      if (requiredBlank("country", receiverInfo.country)) {
        errors.country = true;
      }
      if (requiredBlank("state", receiverInfo.state)) {
        errors.state = true;
      }
      if (requiredBlank("city", receiverInfo.city)) {
        errors.city = true;
      }
      if (
        requiredBlank("postcode", receiverInfo.postcode || receiverInfo.zip)
      ) {
        errors.postcode = true;
      }

      if (Object.keys(errors).length > 0) {
        setReceiverErrors(errors);
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          title: __("Please complete the gift receiver information"),
        });
        return;
      }
      setReceiverErrors({});
    }

    // Standard fields: shown per Forms (or /get-fields), required per Forms.
    const isBlank = (value) => !String(value ?? "").trim();
    const requiredBlank = (key) =>
      isRequiredField(key) && isBlank(billdata[key]);
    if (requiredBlank("sgbm_field_1")) {
      setErrorlist({ sgbm_field_1: true });
      return;
    }
    if (requiredBlank("sgbm_field_2")) {
      setErrorlist({ sgbm_field_2: true });
      return;
    }
    if (
      visibleField.sgbm_field_3 &&
      (requiredBlank("sgbm_field_3") ||
        (!isBlank(billdata.sgbm_field_3) &&
          !validateEmail(String(billdata.sgbm_field_3).trim())))
    ) {
      setErrorlist({ sgbm_field_3: true });
      return;
    }
    if (visibleField.sgbm_field_4) {
      const phoneBlank = numberOnly.trim() == "";
      if (
        (isRequiredField("sgbm_field_4") && phoneBlank) ||
        (!phoneBlank && !phoneValid)
      ) {
        setErrorlist({ sgbm_field_4: true });
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          title: __(
            "Please enter a valid phone number for the selected country",
          ),
        });
        return;
      }
    }
    for (const key of ["sgbm_field_5", "sgbm_field_6", "sgbm_field_8"]) {
      if (requiredBlank(key)) {
        setErrorlist({ [key]: true });
        return;
      }
    }
    if (
      (props.redeemBooking && !billdata.sgbm_field_7) ||
      requiredBlank("sgbm_field_7")
    ) {
      setErrorlist({ sgbm_field_7: true });
      return;
    }
    for (const key of ["sgbm_field_9", "sgbm_field_10"]) {
      if (requiredBlank(key)) {
        setErrorlist({ [key]: true });
        return;
      }
    }

    // Other Forms fields: required ones filled in, emails valid. The server
    // checks the rest (lengths, options) and names any field it refuses.
    const extraFieldErrors = {};
    formLayout.extraFields.forEach((field) => {
      const value = extraValues[field.key] ?? defaultFieldValue(field);
      if (field.required && isBlankValue(value)) {
        extraFieldErrors[field.key] = true;
      } else if (
        field.type === "email" &&
        !isBlankValue(value) &&
        !validateEmail(String(value).trim())
      ) {
        extraFieldErrors[field.key] = true;
      }
    });
    if (Object.keys(extraFieldErrors).length > 0) {
      setExtraErrors(extraFieldErrors);
      window.requestAnimationFrame(() => {
        document
          .querySelector(".fx-checkoutpage .fx-form-fields .fx-errortext")
          ?.closest(".fx-element-box")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }

    if (invoice) {
      const invoiceErrors = {};
      if (!billdata.invoice_company_name?.trim())
        invoiceErrors.invoice_company_name = true;
      if (!billdata.invoice_company_address?.trim())
        invoiceErrors.invoice_company_address = true;
      if (!billdata.invoice_company_country)
        invoiceErrors.invoice_company_country = true;
      if (!billdata.invoice_vat_id?.trim()) invoiceErrors.invoice_vat_id = true;
      if (Object.keys(invoiceErrors).length > 0) {
        setErrorlist(invoiceErrors);
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          title: __("Please fill in all invoice fields"),
        });
        return;
      }
    }

    if (!term) {
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "warning", // 'success', 'error', 'warning', 'info', 'question'
        title: __("Please accept terms and conditions before proceeding"),
      });
      return;
    }

    dispatch(setLoading(true));
    // An untouched phone input still holds the dial code: send nothing
    // rather than "+39", which the server rejects.
    const recipientContact = recipientPhone(
      receiverInfo.phoneNumber,
      selectedCountry?.dialCode,
    );
    const {
      gift_details: gift_info,
      gift_customization: giftCustomizationData,
      gift_delivery: giftDeliveryData,
      voucher_delivery: voucherDeliveryData,
      // Gift card message and colour (checkout form values).
      form_values: formValues,
    } = giftcardpurchase
      ? buildGiftCardProductCheckout({
          receiverInfo,
          details: giftCardDetails,
          recipientContact,
        })
      : buildGiftCheckout({
          gift,
          opendatepurchase,
          receiverInfo,
          giftCustomization,
          billdata,
          recipientContact,
        });

    const billingDataForRequest = {
      ...billdata,
      sgbm_field_4: formatInternationalPhone(billdata.sgbm_field_4),
      country_code: billdata.sgbm_field_8,
    };
    // Invoice details typed before the invoice option was switched off are
    // not sent: the server checks them whenever request_invoice is set.
    if (!invoice) {
      [
        "invoice_company_name",
        "invoice_vat_id",
        "invoice_company_address",
        "invoice_company_country",
      ].forEach((key) => delete billingDataForRequest[key]);
    }

    // Forms values: the gift card message and colour, the extra fields, and
    // standard fields whose Forms key isn't the billing_details key.
    const checkoutFormValues = { ...(formValues || {}) };
    formLayout.extraFields.forEach((field) => {
      checkoutFormValues[field.key] = fieldValueForServer(
        field,
        extraValues[field.key] ?? defaultFieldValue(field),
      );
    });
    Object.entries(standardFields).forEach(([key, field]) => {
      if (field.key !== key) {
        checkoutFormValues[field.key] = billingDataForRequest[key] ?? "";
      }
    });

    // Paid in full with gift card credit: no payment choice.
    const paymentCard = creditCoversAll ? null : selectedPaymentCard;
    const checkoutPayload = {
      booking_data: bookingkey,
      payment_method: paymentCard?.method || "",
      payment_mode: paymentCard?.choice || "",
      payment_gateway: paymentCard?.gateway || "",
      billing_details: billingDataForRequest,
      request_invoice: Boolean(invoice),
      shipping_details: {
        shipping_first_name: "",
        shipping_last_name: "",
        shipping_email: "",
        shipping_contact: "",
        shipping_address: "",
        shipping_country: siteCountry,
        shipping_state: "",
        shipping_city: "",
        shipping_postcode: "",
      },
      gift_details: gift_info,
      gift_customization: giftCustomizationData,
      gift_delivery: giftDeliveryData,
      voucher_delivery: voucherDeliveryData,
      ...(Object.keys(checkoutFormValues).length > 0
        ? { form_values: checkoutFormValues }
        : {}),
      is_gift: gift || giftcardpurchase,
      is_open_date_purchase: Boolean(opendatepurchase),
      other_data: {
        terms_conditions: 1,
        booking_acknowledgement: true,
        shipping_same_as_billing: 1,
        age_group_from_0: 0,
        age_group_to_0: 2,
        age_group_total_0: 0,
        age_group_from_1: 3,
        age_group_to_1: 17,
        age_group_total_1: 0,
        age_group_from_2: 18,
        age_group_to_2: 40,
        age_group_total_2: 0,
        age_group_from_3: 41,
        age_group_to_3: 100,
        age_group_total_3: 0,
        input_coupon_code: "",
        is_gift: gift || giftcardpurchase,
      },
      payment_method_id: paymentCard?.id || "",
    };

    // The gift card pays the whole order: confirm the booking now, with the
    // same checkout details (/gift-card-complete), and show the thank-you page.
    if (creditCoversAll) {
      const { data: completed } = await axiosInstance.post(
        "/gift-card-complete",
        {
          booking_key: bookingkey,
          request_invoice: Boolean(invoice),
          checkout_data: checkoutPayload,
        },
      );
      if (completed?.data?.status === "success") {
        dispatch(setBillingDetails(billingDataForRequest));
        dispatch(setGiftCardCredit(null));
        dispatch(setLoading(false));
        navigate(
          opendatepurchase
            ? `/opendate-thankyou?pid=${bookingkey}`
            : `/thankyou?pid=${bookingkey}`,
        );
      } else {
        showCheckoutError(completed);
        dispatch(setLoading(false));
      }
      return;
    }

    const { data } = await axiosInstance.post(`/checkout`, checkoutPayload);

    if (data && data.status == 200 && data.data.status == "success") {
      dispatch(setBillingDetails(billingDataForRequest));
      if (
        paymentCard.method === "offline" ||
        paymentCard.method === "cash_on_delivery" ||
        paymentCard.method === "payment_link"
      ) {
        if (redeemBooking) {
          dispatch(setLoading(false));
          navigate(`/redeem-thankyou`);
        } else if (opendatepurchase) {
          dispatch(setLoading(false));
          navigate(`/opendate-thankyou?pid=${bookingkey}`);
        } else {
          dispatch(setLoading(false));
          navigate(`/thankyou?pid=${bookingkey}`);
        }
      } else {
        dispatch(setCheckoutkey(data.data.checkout));
        dispatch(setPaymentstring(data.data.data));
        dispatch(setSessionExpired(false));
        dispatch(setStep("paymentstep"));
      }
    } else {
      showCheckoutError(data);
      if (data?.message == "Error Fetching Booking Information !!") {
        Swal.fire({
          icon: "error",
          title: __("Session Expired"),
          text: __(
            "Your session has expired. Please start the booking process again.",
          ),
        });
      }
    }
    dispatch(setLoading(false));
  };
  // A refused /checkout: highlight the fields the server names (validation.fields)
  // and show its messages, so the visitor knows what to fix.
  const showCheckoutError = (data) => {
    const body = data?.data && typeof data.data === "object" ? data.data : {};
    // { data: { validation: { fields } } } from /checkout, or
    // { data: { fields } } from a WordPress REST error.
    const rawFields = body.validation?.fields ?? body.fields;
    const fields =
      rawFields && typeof rawFields === "object" && !Array.isArray(rawFields)
        ? rawFields
        : {};
    const receiverFlags = {};
    const billingFlags = {};
    const receiverMessages = {};
    const billingMessages = {};
    const extraFlags = {};
    // Forms field key or mapping -> standard billdata key.
    const standardKeyByName = {};
    Object.entries(standardFields).forEach(([key, field]) => {
      standardKeyByName[field.key] = key;
      if (field.mapping) standardKeyByName[field.mapping] = key;
    });
    const extraKeys = new Set(formLayout.extraFields.map((field) => field.key));
    Object.entries(fields).forEach(([name, text]) => {
      const message =
        typeof text === "string" && text.trim() ? toPlainText(text) : "";
      const billingKey = SERVER_BILLING_FIELDS[name] || standardKeyByName[name];
      if (SERVER_RECEIVER_FIELDS[name]) {
        receiverFlags[SERVER_RECEIVER_FIELDS[name]] = true;
        if (message) receiverMessages[SERVER_RECEIVER_FIELDS[name]] = message;
      } else if (billingKey) {
        billingFlags[billingKey] = true;
        if (message) billingMessages[billingKey] = message;
      } else if (extraKeys.has(name)) {
        extraFlags[name] = message || true;
      }
    });
    if (Object.keys(extraFlags).length) {
      setExtraErrors(extraFlags);
    }
    if (Object.keys(receiverFlags).length) {
      setReceiverErrors((prev) => ({ ...prev, ...receiverFlags }));
    }
    if (Object.keys(billingFlags).length) {
      setErrorlist(billingFlags);
    }
    // Set after the error flags: the effects that clear these run on input
    // changes only, not on this update.
    setServerReceiverMessages(receiverMessages);
    setServerBillingMessages(billingMessages);

    const summary =
      data?.message ||
      body.data?.message ||
      body.message ||
      __("There is some error , please try again");
    const details = Object.values(fields)
      .filter((text) => typeof text === "string" && text.trim())
      .map((text) => toPlainText(text));
    Swal.fire({
      toast: true,
      position: "top-end",
      showConfirmButton: false,
      showCloseButton: true,
      // Long enough to read the field messages.
      timer: details.length ? 8000 : 5000,
      timerProgressBar: true,
      icon: "error",
      titleText: toPlainText(summary),
      ...(details.length ? { text: details.join("\n") } : {}),
    });

    // Bring the first highlighted field into view.
    window.requestAnimationFrame(() => {
      document
        .querySelector(".fx-checkoutpage .fx-invalid")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  // A rejected request would otherwise leave the fullscreen loader on forever.
  const guardRequest =
    (request, fallbackMessage) =>
    async (...args) => {
      try {
        return await request(...args);
      } catch (error) {
        console.error(fallbackMessage, error);
        dispatch(setLoading(false));
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          titleText: toPlainText(
            error?.data?.message ||
              error?.response?.data?.message ||
              fallbackMessage,
          ),
        });
        return undefined;
      }
    };
  const getFields = guardRequest(
    getFieldsRequest,
    __("Unable to load checkout fields"),
  );
  const getState = guardRequest(getStateRequest, __("Unable to load states"));
  // Like guardRequest, but an HTTP error body (e.g. a 422 with
  // validation.fields) is shown field by field as well.
  const checkout = async (...args) => {
    try {
      return await checkoutRequest(...args);
    } catch (error) {
      console.error("Unable to complete checkout", error);
      dispatch(setLoading(false));
      const body = error?.data ?? error?.response?.data;
      showCheckoutError(
        body && typeof body === "object"
          ? {
              ...body,
              message:
                body.message ||
                __("Unable to complete checkout, please try again"),
            }
          : { message: __("Unable to complete checkout, please try again") },
      );
      return undefined;
    }
  };

  return (
    <div
      className="fx-leftcontentbox fx-checkoutpage"
      style={{ display: step === "checkoutstep" ? "block" : "none" }}
    >
      {props.stepsVisibility?.step_4_title_visible == "true" && (
        <h1 className="fx-all-main-heading">
          {props.stepTitles?.step_4_title ||
            (redeemBooking ? __("Information") : __("Checkout"))}
        </h1>
      )}
      {!props.redeemBooking && <FlexiCartGdprNotice />}
      <div className="fx-commoninput">
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_1 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_1", __("First Name"))}
              {requiredMark("sgbm_field_1")}
            </label>
            <input
              type="text"
              placeholder={fieldPlaceholder("sgbm_field_1", __("First Name"))}
              value={billdata.sgbm_field_1 || ""}
              className={errorlist.sgbm_field_1 ? "fx-invalid" : ""}
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_1: e.target.value })
              }
            />
            {errorlist.sgbm_field_1 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_1 || __("Enter First Name")}
              </span>
            )}
          </div>
          <div
            className={`fx-element-box ${visibleField.sgbm_field_2 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_2", __("Last Name"))}
              {requiredMark("sgbm_field_2")}
            </label>
            <input
              type="text"
              placeholder={fieldPlaceholder("sgbm_field_2", __("Last Name"))}
              value={billdata.sgbm_field_2 || ""}
              className={errorlist.sgbm_field_2 ? "fx-invalid" : ""}
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_2: e.target.value })
              }
            />
            {errorlist.sgbm_field_2 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_2 || __("Enter Last Name")}
              </span>
            )}
          </div>
        </div>
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_3 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_3", __("Email"))}
              {requiredMark("sgbm_field_3")}
            </label>
            <input
              type="email"
              placeholder={fieldPlaceholder("sgbm_field_3", __("Email"))}
              value={billdata.sgbm_field_3 || ""}
              className={errorlist.sgbm_field_3 ? "fx-invalid" : ""}
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_3: e.target.value })
              }
              onBlur={(e) => {
                if (e.target.value && !validateEmail(e.target.value)) {
                  setErrorlist({ ...errorlist, sgbm_field_3: true });
                } else {
                  setErrorlist({ ...errorlist, sgbm_field_3: false });
                }
              }}
            />
            {errorlist.sgbm_field_3 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_3 ||
                  __("Enter a valid email address")}
              </span>
            )}
          </div>
          <div
            className={`fx-element-box ${visibleField.sgbm_field_4 ? "" : "fx-hidden"}`}
          >
            <label className="fx-mobile-input">
              {fieldLabel("sgbm_field_4", __("Mobile"))}
              {requiredMark("sgbm_field_4")}
            </label>
            <div className="fx-phone-input">
              <PhoneInput
                key={billingPhoneKey}
                country={billingPhoneCountry}
                value={billdata.sgbm_field_4}
                className={errorlist.sgbm_field_4 ? "fx-invalid" : ""}
                onChange={(phone, country) => {
                  if (phone !== prefilledPhone.current) {
                    prefilledPhone.current = "";
                  }
                  setBilldata({ ...billdata, sgbm_field_4: phone });
                  // Remove dial code to check number only
                  const number = phone.replace("+" + country.dialCode, "");
                  setNumberOnly(number);

                  // Validate phone for country
                  const isValid = validatePhoneForCountry(phone, country);
                  setPhoneValid(isValid);

                  // Clear error if valid
                  if (isValid && errorlist.sgbm_field_4) {
                    setErrorlist({ ...errorlist, sgbm_field_4: false });
                  }
                }}
                enableSearch={true} // search country
                disableDropdown={false} // keep dropdown
                inputStyle={{ width: "100%" }}
                isValid={(value, country) => {
                  return validatePhoneForCountry(value, country);
                }}
              />
              {errorlist.sgbm_field_4 && (
                <span class="fx-errortext">
                  {serverBillingMessages.sgbm_field_4 ||
                    __("Enter a valid phone number for the selected country")}
                </span>
              )}
            </div>
          </div>
        </div>
        {/* Other Customer Details fields (Forms). */}
        {renderExtraFields(formLayout.customerFields)}
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_5 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_5", __("Address"))}
              {requiredMark("sgbm_field_5")}
            </label>
            <input
              type="text"
              placeholder={fieldPlaceholder("sgbm_field_5", __("Address"))}
              value={billdata.sgbm_field_5 || ""}
              className={
                errorlist.sgbm_field_5 ? "fx-invalid bigtextbox" : "bigtextbox"
              }
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_5: e.target.value })
              }
            />
            {errorlist.sgbm_field_5 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_5 || __("Enter Address")}
              </span>
            )}
          </div>
        </div>
        {/* Other Billing Address fields (Forms), e.g. Address Line 2. */}
        {renderExtraFields(formLayout.billingFields)}
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box fx-selectwrapper ${visibleField.sgbm_field_8 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_8", __("Country"))}
              {requiredMark("sgbm_field_8")}
            </label>
            <select
              value={billdata.sgbm_field_8 || ""}
              onChange={(e) => {
                setBilldata({
                  ...billdata,
                  sgbm_field_8: e.target.value,
                  sgbm_field_7: "",
                });
                setState([]);
                if (e.target.value) getState(e.target.value);
              }}
              className={errorlist.sgbm_field_8 ? "fx-invalid" : ""}
            >
              <option value="">{__("Select Country")}</option>
              {countries &&
                Object.keys(countries.data).map((code) => (
                  <option key={code} value={code}>
                    {countries.data[code]}
                  </option>
                ))}
            </select>
            {errorlist.sgbm_field_8 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_8 || __("Enter Country")}
              </span>
            )}
          </div>
          <div
            className={`fx-element-box fx-selectwrapper ${visibleField.sgbm_field_7 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_7", __("State"))}
              {requiredMark("sgbm_field_7")}
            </label>
            <select
              value={billdata.sgbm_field_7 || ""}
              onChange={(e) => {
                setBilldata({ ...billdata, sgbm_field_7: e.target.value });
              }}
              className={errorlist.sgbm_field_7 ? "fx-invalid" : ""}
            >
              <option value="">{__("Select State")}</option>
              {states.length > 0 &&
                Object.keys(states).map((key) => (
                  <option key={states[key].code} value={states[key].code}>
                    {states[key].name}
                  </option>
                ))}
            </select>
            {errorlist.sgbm_field_7 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_7 || __("Enter State")}
              </span>
            )}
          </div>
        </div>
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_6 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_6", __("City"))}
              {requiredMark("sgbm_field_6")}
            </label>
            <input
              type="text"
              placeholder={fieldPlaceholder("sgbm_field_6", __("City"))}
              value={billdata.sgbm_field_6 || ""}
              className={errorlist.sgbm_field_6 ? "fx-invalid" : ""}
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_6: e.target.value })
              }
            />
            {errorlist.sgbm_field_6 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_6 || __("Enter City")}
              </span>
            )}
          </div>
          <div
            className={`fx-element-box ${visibleField.sgbm_field_9 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_9", __("Postcode"))}
              {requiredMark("sgbm_field_9")}
            </label>
            <input
              type="text"
              placeholder={fieldPlaceholder("sgbm_field_9", __("Postcode"))}
              value={billdata.sgbm_field_9 || ""}
              className={errorlist.sgbm_field_9 ? "fx-invalid" : ""}
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_9: e.target.value })
              }
            />
            {errorlist.sgbm_field_9 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_9 || __("Enter Postcode")}
              </span>
            )}
          </div>
        </div>
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_10 ? "" : "fx-hidden"}`}
          >
            <label>
              {fieldLabel("sgbm_field_10", __("Order Notes"))}
              {requiredMark("sgbm_field_10")}
            </label>
            <input
              type="text"
              placeholder={fieldPlaceholder("sgbm_field_10", __("Note"))}
              value={billdata.sgbm_field_10 || ""}
              className={
                errorlist.sgbm_field_10 ? "bigtextbox fx-invalid" : "bigtextbox"
              }
              onChange={(e) =>
                setBilldata({ ...billdata, sgbm_field_10: e.target.value })
              }
            />
            {errorlist.sgbm_field_10 && (
              <span class="fx-errortext">
                {serverBillingMessages.sgbm_field_10 || __("Enter Order Notes")}
              </span>
            )}
          </div>
        </div>
        {/* Fields of the other checkout forms (Forms), under their names. */}
        {formLayout.sections.map((section) => (
          <div key={section.id} className="fx-form-section">
            {section.name && (
              <h3 className="fx-form-section-title">{section.name}</h3>
            )}
            {renderExtraFields(section.fields)}
          </div>
        ))}

        <div className="fx-toggleswitch">
          {showGiftRecipientSection && (
            <>
              {/* <label htmlFor="option1">Gift</label>
              <InputSwitch
                checked={gift ? true : false}
                onChange={() => dispatch(setGift(!gift))}
                inputId="option1"
              /> */}

              <div className="fx-gift-receiver-header">
                <h3>{__("Gift Receiver Information")}</h3>
                {/* Preview Button */}
              </div>
              <div className="fx-commoninput">
                <div class="fx-inputgroup">
                  <div
                    className={`fx-element-box ${showRecipientField("first_name") ? "" : "fx-hidden"}`}
                  >
                    <label>{__("First Name")}</label>
                    <input
                      placeholder={__("First Name")}
                      type="text"
                      value={receiverInfo.firstName}
                      className={receiverErrors.firstName ? "fx-invalid" : ""}
                      onBlur={(e) => {
                        dispatch(
                          setReceiverInfo({
                            ...receiverInfo,
                            firstName: e.target.value,
                          }),
                        );
                        if (e.target.value.trim() && receiverErrors.firstName) {
                          setReceiverErrors({
                            ...receiverErrors,
                            firstName: false,
                          });
                        }
                      }}
                    ></input>
                    {receiverErrors.firstName && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.firstName ||
                          __("Enter First Name")}
                      </span>
                    )}
                  </div>
                  <div
                    className={`fx-element-box ${showRecipientField("last_name") ? "" : "fx-hidden"}`}
                  >
                    <label>{__("Last Name")}</label>
                    <input
                      placeholder={__("Last Name")}
                      type="text"
                      value={receiverInfo.lastName}
                      className={receiverErrors.lastName ? "fx-invalid" : ""}
                      onBlur={(e) => {
                        dispatch(
                          setReceiverInfo({
                            ...receiverInfo,
                            lastName: e.target.value,
                          }),
                        );
                        if (e.target.value.trim() && receiverErrors.lastName) {
                          setReceiverErrors({
                            ...receiverErrors,
                            lastName: false,
                          });
                        }
                      }}
                    ></input>
                    {receiverErrors.lastName && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.lastName ||
                          __("Enter Last Name")}
                      </span>
                    )}
                  </div>
                </div>
                <div class="fx-inputgroup">
                  <div
                    className={`fx-element-box ${showRecipientField("email") ? "" : "fx-hidden"}`}
                  >
                    <label>{__("Email")}</label>
                    <input
                      placeholder={__("Email")}
                      type="email"
                      value={receiverInfo.email}
                      className={receiverErrors.email ? "fx-invalid" : ""}
                      onChange={(e) =>
                        dispatch(
                          setReceiverInfo({
                            ...receiverInfo,
                            email: e.target.value,
                          }),
                        )
                      }
                      onBlur={(e) => {
                        if (e.target.value && !validateEmail(e.target.value)) {
                          setReceiverErrors({ ...receiverErrors, email: true });
                        } else {
                          setReceiverErrors({
                            ...receiverErrors,
                            email: false,
                          });
                        }
                      }}
                    ></input>
                    {receiverErrors.email && (
                      <span class="fx-errortext">
                        {serverReceiverMessages.email ||
                          __("Enter a valid email address")}
                      </span>
                    )}
                  </div>
                  <div
                    className={`fx-element-box ${recipientField("phone").enabled ? "" : "fx-hidden"}`}
                  >
                    <label>{__("Phone Number")}</label>
                    <div className="fx-phone-input">
                      <PhoneInput
                        key={phoneCountry || "default"}
                        country={phoneCountry}
                        onMount={(_value, countryData) =>
                          setSelectedCountry(countryData)
                        }
                        value={receiverInfo.phoneNumber}
                        className={
                          receiverErrors.phoneNumber ? "fx-invalid" : ""
                        }
                        onChange={(phone, country) => {
                          setSelectedCountry(country);
                          dispatch(
                            setReceiverInfo({
                              ...receiverInfo,
                              phoneNumber: phone,
                            }),
                          );
                          const isValid = validatePhoneForCountry(
                            phone,
                            country,
                          );
                          setRPhoneValid(isValid);
                          if (isValid && errorlist.phoneNumber) {
                            setErrorlist((prev) => ({
                              ...prev,
                              phoneNumber: false,
                            }));
                          }
                          if (isValid && receiverErrors.phoneNumber) {
                            setReceiverErrors((prev) => ({
                              ...prev,
                              phoneNumber: false,
                            }));
                          }
                        }}
                        onBlur={() => {
                          const isValid = validatePhoneForCountry(
                            receiverInfo.phoneNumber,
                            selectedCountry,
                          );
                          setErrorlist((prev) => ({
                            ...prev,
                            phoneNumber: !isValid,
                          }));
                        }}
                        enableSearch={true}
                        disableDropdown={false}
                        inputStyle={{ width: "100%" }}
                        isValid={(value, country) =>
                          validatePhoneForCountry(value, country)
                        }
                      />
                      {receiverErrors.phoneNumber && (
                        <span className="fx-errortext">
                          {serverReceiverMessages.phoneNumber ||
                            __(
                              "Enter a valid phone number for the selected country",
                            )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div
                  className={`fx-inputgroup ${recipientField("address").enabled ? "" : "fx-hidden"}`}
                >
                  <div
                    className={`fx-element-box ${recipientField("address").enabled ? "" : "fx-hidden"}`}
                  >
                    <label>{__("Address")}</label>
                    <input
                      placeholder={__("Address")}
                      type="text"
                      value={receiverInfo.address || ""}
                      className={
                        receiverErrors.address
                          ? "bigtextbox fx-invalid"
                          : "bigtextbox"
                      }
                      onChange={(e) =>
                        dispatch(setReceiverInfo({ address: e.target.value }))
                      }
                    />
                    {receiverErrors.address && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.address || __("Enter Address")}
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className={`fx-inputgroup ${recipientField("country").enabled || recipientField("state").enabled ? "" : "fx-hidden"}`}
                >
                  <div
                    className={`fx-element-box fx-selectwrapper ${recipientField("country").enabled ? "" : "fx-hidden"}`}
                  >
                    <label>{__("Country")}</label>
                    <select
                      value={receiverInfo.country || ""}
                      className={receiverErrors.country ? "fx-invalid" : ""}
                      onChange={(e) => {
                        const country = e.target.value;
                        dispatch(
                          setReceiverInfo({
                            country,
                            state: "",
                          }),
                        );
                        setState([]);
                        if (country) getState(country);
                      }}
                    >
                      <option value="">{__("Select Country")}</option>
                      {countries?.data &&
                        Object.keys(countries.data).map((code) => (
                          <option key={code} value={code}>
                            {countries.data[code]}
                          </option>
                        ))}
                    </select>
                    {receiverErrors.country && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.country || __("Enter Country")}
                      </span>
                    )}
                  </div>
                  <div
                    className={`fx-element-box fx-selectwrapper ${recipientField("state").enabled ? "" : "fx-hidden"}`}
                  >
                    <label>{__("State")}</label>
                    <select
                      value={receiverInfo.state || ""}
                      className={receiverErrors.state ? "fx-invalid" : ""}
                      onChange={(e) =>
                        dispatch(setReceiverInfo({ state: e.target.value }))
                      }
                    >
                      <option value="">{__("Select State")}</option>
                      {Array.isArray(states) &&
                        states.map((stateOption) => (
                          <option
                            key={stateOption.code}
                            value={stateOption.code}
                          >
                            {stateOption.name}
                          </option>
                        ))}
                    </select>
                    {receiverErrors.state && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.state || __("Enter State")}
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className={`fx-inputgroup ${recipientField("city").enabled || recipientField("postcode").enabled ? "" : "fx-hidden"}`}
                >
                  <div
                    className={`fx-element-box ${recipientField("city").enabled ? "" : "fx-hidden"}`}
                  >
                    <label>{__("City")}</label>
                    <input
                      placeholder={__("City")}
                      type="text"
                      value={receiverInfo.city || ""}
                      className={receiverErrors.city ? "fx-invalid" : ""}
                      onChange={(e) =>
                        dispatch(setReceiverInfo({ city: e.target.value }))
                      }
                    />
                    {receiverErrors.city && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.city || __("Enter City")}
                      </span>
                    )}
                  </div>
                  <div
                    className={`fx-element-box ${recipientField("postcode").enabled ? "" : "fx-hidden"}`}
                  >
                    <label>{__("Postcode")}</label>
                    <input
                      placeholder={__("Postcode")}
                      type="text"
                      value={receiverInfo.postcode || receiverInfo.zip || ""}
                      className={receiverErrors.postcode ? "fx-invalid" : ""}
                      onChange={(e) =>
                        dispatch(
                          setReceiverInfo({
                            postcode: e.target.value,
                            zip: e.target.value,
                          }),
                        )
                      }
                    />
                    {receiverErrors.postcode && (
                      <span className="fx-errortext">
                        {serverReceiverMessages.postcode ||
                          __("Enter Postcode")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
          {/* No coupons on gift cards, as on the native gift card checkout. */}
          {!giftcardpurchase && <CouponSection bookingKey={bookingkey} />}
          {/* Pay with a gift card code; not when buying a gift card. */}
          {!giftcardpurchase && !props.redeemBooking && (
            <GiftCardCreditSection bookingKey={bookingkey} />
          )}
          <section
            className="fx-payment-methods"
            aria-labelledby="payment-methods-title"
            // Paid in full with a gift card: no payment to choose.
            style={creditCoversAll ? { display: "none" } : undefined}
          >
            <div className="fx-payment-methods-heading">
              <h2 id="payment-methods-title">{__("Choose payment method")}</h2>
              <p>{__("Select how you’d like to pay for this booking.")}</p>
            </div>

            {paymentMethodsLoading && (
              <div className="fx-payment-methods-status" role="status">
                {__("Loading payment methods...")}
              </div>
            )}

            {!paymentMethodsLoading && paymentMethodsError && (
              <div className="fx-payment-methods-error" role="alert">
                <span>{paymentMethodsError}</span>
                <button
                  type="button"
                  className="fx-payment-methods-retry"
                  onClick={getPaymentMethods}
                  aria-label={__("Retry loading payment methods")}
                  title={__("Retry")}
                >
                  <RefreshCw size={17} aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Gift card credit allows card payment only. */}
            {!paymentMethodsLoading &&
              creditApplied &&
              paymentGroups.length > 0 &&
              visiblePaymentGroups.length === 0 && (
                <div className="fx-payment-methods-error" role="alert">
                  <span>
                    {__(
                      "Card payment is unavailable for the remaining amount. Remove or replace the gift card.",
                    )}
                  </span>
                </div>
              )}

            {!paymentMethodsLoading && visiblePaymentGroups.length > 0 && (
              <div
                className="fx-payment-methods-list"
                role="radiogroup"
                aria-labelledby="payment-methods-title"
              >
                {visiblePaymentGroups.map((group) => {
                  const cards = group.cards || [];
                  const hasMultiCardGroup = visiblePaymentGroups.some(
                    (item) => (item.cards || []).length > 1,
                  );
                  const showGroupHeading =
                    cards.length > 1 ||
                    (visiblePaymentGroups.length > 1 && hasMultiCardGroup);

                  return (
                    <div className="fx-payment-method-group" key={group.id}>
                      {showGroupHeading && (
                        <div className="fx-payment-method-group-heading">
                          <h3>{group.title}</h3>
                          {group.description && <p>{group.description}</p>}
                        </div>
                      )}
                      <div className="fx-payment-method-card-list">
                        {cards.map((card) => {
                          const isSelected =
                            selectedPaymentCard?.id === card.id;
                          const PaymentIcon =
                            card.method === "online" ? CreditCard : Banknote;

                          return (
                            <button
                              type="button"
                              className={`fx-payment-method-card ${isSelected ? "selected" : ""}`}
                              key={card.id}
                              onClick={() => {
                                setSelectedPaymentCard(card);
                                dispatch(setSelectedPaymentMethod(card.method));
                              }}
                              role="radio"
                              aria-checked={isSelected}
                            >
                              <span
                                className="fx-payment-method-icon"
                                aria-hidden="true"
                              >
                                <PaymentIcon size={20} />
                              </span>
                              <span className="fx-payment-method-copy">
                                <span className="fx-payment-method-title-row">
                                  <strong>{card.title}</strong>
                                  {card.provider && (
                                    <span className="fx-payment-method-provider">
                                      {card.provider}
                                    </span>
                                  )}
                                </span>
                                {card.description && (
                                  <span className="fx-payment-method-desc">
                                    {card.description}
                                  </span>
                                )}
                              </span>
                              <span
                                className="fx-payment-method-radio"
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <label htmlFor="option2">{__("Invoice Request")}</label>
          <InputSwitch
            checked={invoice ? true : false}
            onChange={() => setInvoice(!invoice)}
            inputId="option2"
          />
        </div>
        {invoice && (
          <div className="fx-commoninput fx-invoice-fields">
            <div className="fx-inputgroup">
              <div className="fx-element-box">
                <label>{__("Company Name")}</label>
                <input
                  type="text"
                  placeholder={__("Company Name")}
                  value={billdata.invoice_company_name || ""}
                  className={errorlist.invoice_company_name ? "fx-invalid" : ""}
                  onChange={(e) =>
                    setBilldata({
                      ...billdata,
                      invoice_company_name: e.target.value,
                    })
                  }
                />
                {errorlist.invoice_company_name && (
                  <span className="fx-errortext">
                    {serverBillingMessages.invoice_company_name ||
                      __("Enter Company Name")}
                  </span>
                )}
              </div>
              <div className="fx-element-box">
                <label>{__("VAT ID")}</label>
                <input
                  type="text"
                  placeholder={__("VAT ID")}
                  value={billdata.invoice_vat_id || ""}
                  className={errorlist.invoice_vat_id ? "fx-invalid" : ""}
                  onChange={(e) =>
                    setBilldata({ ...billdata, invoice_vat_id: e.target.value })
                  }
                />
                {errorlist.invoice_vat_id && (
                  <span className="fx-errortext">
                    {serverBillingMessages.invoice_vat_id || __("Enter VAT ID")}
                  </span>
                )}
              </div>
            </div>
            <div className="fx-inputgroup">
              <div className="fx-element-box">
                <label>{__("Company Address")}</label>
                <input
                  type="text"
                  placeholder={__("Company Address")}
                  className={
                    errorlist.invoice_company_address
                      ? "fx-invalid bigtextbox"
                      : "bigtextbox"
                  }
                  value={billdata.invoice_company_address || ""}
                  onChange={(e) =>
                    setBilldata({
                      ...billdata,
                      invoice_company_address: e.target.value,
                    })
                  }
                />
                {errorlist.invoice_company_address && (
                  <span className="fx-errortext">
                    {serverBillingMessages.invoice_company_address ||
                      __("Enter Company Address")}
                  </span>
                )}
              </div>
            </div>
            <div className="fx-inputgroup">
              <div className="fx-element-box fx-selectwrapper">
                <label>{__("Company Country")}</label>
                <select
                  value={billdata.invoice_company_country || ""}
                  className={
                    errorlist.invoice_company_country ? "fx-invalid" : ""
                  }
                  onChange={(e) =>
                    setBilldata({
                      ...billdata,
                      invoice_company_country: e.target.value,
                    })
                  }
                >
                  <option value="">{__("Select Country")}</option>
                  {countries &&
                    Object.keys(countries.data).map((code) => (
                      <option key={code} value={code}>
                        {countries.data[code]}
                      </option>
                    ))}
                </select>
                {errorlist.invoice_company_country && (
                  <span className="fx-errortext">
                    {serverBillingMessages.invoice_company_country ||
                      __("Select Company Country")}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="fx-inputgroup fx-checkboxcontainer">
          <input
            type="checkbox"
            id="terms-checkbox"
            defaultChecked={term ? "checked" : ""}
            onClick={() => setTerm(!term)}
          />
          <label htmlFor="terms-checkbox" className="checkbox-label">
            {withElement(
              __(
                "You are making a direct booking.Please accept %s before proceeding",
              ),
              <a
                href={toSafeUrl(props.termsAndConditionLink) || undefined}
                target="_blank"
                rel="noopener noreferrer"
              >
                {__("terms and conditions")}
              </a>,
            )}
          </label>
        </div>
        <div className="fx-element-box fx-checkoutbuttonbar">
          <input
            type="button"
            className="btn-primary"
            value={
              creditCoversAll
                ? __("Confirm booking with gift card")
                : __("Continue")
            }
            disabled={
              !creditCoversAll &&
              (paymentMethodsLoading || !selectedPaymentCard)
            }
            onClick={() => checkout()}
          />
        </div>
      </div>
    </div>
  );
}
