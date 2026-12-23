// Checkout fields from Forms (POST /checkout-fields): the same forms and
// fields the native checkout shows for a booking, with the admin's labels,
// required flags and conditions.
//
// The checkout page keeps its own layout for the standard customer and
// billing fields (billdata keys sgbm_field_1…10) and takes only their
// visibility, required flag and label from Forms. Every other field (Address
// Line 2, fields the admin added, extra forms) is shown with
// CheckoutFormField and sent to /checkout in form_values, keyed by its Forms
// field key.

// Forms mapping -> billdata key of the standard field.
const STANDARD_FIELD_MAPPINGS = {
  "customer.first_name": "sgbm_field_1",
  "customer.last_name": "sgbm_field_2",
  "customer.email": "sgbm_field_3",
  "customer.phone": "sgbm_field_4",
  "billing.address_1": "sgbm_field_5",
  "billing.city": "sgbm_field_6",
  "billing.state": "sgbm_field_7",
  "billing.country": "sgbm_field_8",
  "billing.postcode": "sgbm_field_9",
};
const STANDARD_FIELD_KEYS = Array.from(
  { length: 10 },
  (_, index) => `sgbm_field_${index + 1}`,
);

// Where the extra fields of a form are shown.
export const CUSTOMER_FORM = "customer_details";
export const BILLING_FORM = "billing_address";

/** billdata key of a standard field, or null for any other field. */
export const standardKeyFor = (field) =>
  STANDARD_FIELD_KEYS.includes(field.key)
    ? field.key
    : STANDARD_FIELD_MAPPINGS[field.mapping] || null;

// Shown elsewhere on the page or on another step: the terms checkbox, the
// gift recipient section, the gift card message and colour (Personalise
// step), and hidden fields the server fills in.
const shownElsewhere = (form, field) =>
  form.id === "checkout_consents" ||
  field.type === "hidden" ||
  field.type === "consent" ||
  /^(consent|gift_recipient)\./.test(field.mapping || "") ||
  field.key === "gift_card_message" ||
  field.key === "gift_card_color";

/**
 * Splits the /checkout-fields forms into:
 * - standard: billdata key -> { key, label, placeholder, required }
 * - customerFields / billingFields: extra fields of the Customer Details and
 *   Billing Address forms, shown after those parts of the page;
 * - sections: [{ id, name, fields }] for the other forms' extra fields;
 * - extraFields: every extra field.
 */
export function splitCheckoutForms(forms) {
  const standard = {};
  const customerFields = [];
  const billingFields = [];
  const sections = [];
  const extraFields = [];
  (Array.isArray(forms) ? forms : []).forEach((form) => {
    const fields = [];
    (form.fields || []).forEach((field) => {
      const standardKey = standardKeyFor(field);
      if (standardKey) {
        standard[standardKey] = field;
      } else if (!shownElsewhere(form, field)) {
        fields.push(field);
      }
    });
    if (!fields.length) return;
    extraFields.push(...fields);
    if (form.id === CUSTOMER_FORM) customerFields.push(...fields);
    else if (form.id === BILLING_FORM) billingFields.push(...fields);
    else sections.push({ id: form.id, name: form.name, fields });
  });
  return { standard, customerFields, billingFields, sections, extraFields };
}

const MULTI_VALUE_TYPES = ["checkbox_group", "multiselect"];

/** Initial value of an extra field: its Forms default. */
export function defaultFieldValue(field) {
  const value = field.default_value;
  if (MULTI_VALUE_TYPES.includes(field.type)) {
    return Array.isArray(value) ? value : [];
  }
  if (field.type === "checkbox") {
    return value === true || value === 1 || value === "1";
  }
  return value === null || value === undefined || Array.isArray(value)
    ? ""
    : String(value);
}

export const isBlankValue = (value) =>
  value === undefined ||
  value === null ||
  value === false ||
  (Array.isArray(value) ? value.length === 0 : !String(value).trim());

/** Value sent to /checkout: phone numbers in international form. */
export function fieldValueForServer(field, value) {
  if (field.type === "phone") {
    const digits = String(value ?? "").replace(/\D/g, "");
    return digits ? `+${digits}` : "";
  }
  if (field.type === "country") return String(value ?? "").toUpperCase();
  return value;
}
