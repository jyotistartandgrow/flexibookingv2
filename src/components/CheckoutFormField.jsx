import { useEffect, useState } from "react";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import { __ } from "../i18n";
import { cachedGet, SESSION_TTL } from "../Utils/Interceptor";

// One checkout field from Forms (/checkout-fields) that the checkout page has
// no fixed place for: Address Line 2, fields the admin added, extra forms.
// Same markup and styles as the page's own fields (fx-element-box).
//
// value: string, boolean (checkbox) or array (checkbox_group, multiselect).
// error: true or a message. countries: { code: name } from /countries.
// countryValue: the country chosen for this field's address (state fields).
export default function CheckoutFormField({
  field,
  value,
  onChange,
  error,
  countries,
  countryValue,
  phoneCountry,
}) {
  const id = `fx-form-field-${field.key}`;
  const invalid = Boolean(error);
  const errorText =
    typeof error === "string" && error
      ? error
      : field.validation_message ||
        (field.type === "email"
          ? __("Enter a valid email address")
          : __("This field is required."));
  const choices = Array.isArray(field.choices) ? field.choices : [];
  const list = Array.isArray(value) ? value : [];
  const states = useStates(field.type === "state" ? countryValue : "");

  const label = (
    <label htmlFor={id}>
      {field.label}
      {field.required && (
        <span className="fx-required-mark" aria-hidden="true">
          {" *"}
        </span>
      )}
    </label>
  );

  let input;
  // Select boxes get the page's arrow (fx-selectwrapper).
  let isSelect = false;
  switch (field.type) {
    case "textarea":
      input = (
        <textarea
          id={id}
          className={`fx-form-textarea${invalid ? " fx-invalid" : ""}`}
          placeholder={field.placeholder || ""}
          value={value ?? ""}
          maxLength={field.validation?.max_length || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;
    case "phone":
      input = (
        <div className="fx-phone-input">
          <PhoneInput
            country={phoneCountry}
            value={value ?? ""}
            className={invalid ? "fx-invalid" : ""}
            inputProps={{ id }}
            enableSearch
            inputStyle={{ width: "100%" }}
            // An untouched input holds only the dial code: keep it empty.
            onChange={(phone, country) =>
              onChange(phone === country?.dialCode ? "" : phone)
            }
          />
        </div>
      );
      break;
    case "select":
    case "country":
    case "state": {
      const options =
        field.type === "country"
          ? Object.entries(countries || {}).map(([code, name]) => ({
              value: code,
              label: name,
            }))
          : field.type === "state"
            ? states.map((state) => ({ value: state.code, label: state.name }))
            : choices;
      // A state field for a country without a state list: free text.
      if (field.type === "state" && options.length === 0) {
        input = (
          <input
            id={id}
            type="text"
            className={invalid ? "fx-invalid" : ""}
            placeholder={field.placeholder || field.label}
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value)}
          />
        );
        break;
      }
      isSelect = true;
      input = (
        <select
          id={id}
          className={invalid ? "fx-invalid" : ""}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{field.placeholder || __("Select")}</option>
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={Boolean(option.disabled)}
            >
              {option.label}
            </option>
          ))}
        </select>
      );
      break;
    }
    case "radio":
    case "checkbox_group":
    case "multiselect": {
      const multiple = field.type !== "radio";
      input = (
        <div
          className={`fx-form-choices${invalid ? " fx-invalid" : ""}`}
          role={multiple ? "group" : "radiogroup"}
          aria-labelledby={`${id}-label`}
        >
          {choices.map((choice) => (
            <label key={choice.value} className="fx-form-choice">
              <input
                type={multiple ? "checkbox" : "radio"}
                name={id}
                value={choice.value}
                disabled={Boolean(choice.disabled)}
                checked={
                  multiple
                    ? list.includes(choice.value)
                    : value === choice.value
                }
                onChange={(event) =>
                  onChange(
                    multiple
                      ? event.target.checked
                        ? [...list, choice.value]
                        : list.filter((item) => item !== choice.value)
                      : choice.value,
                  )
                }
              />
              <span>{choice.label}</span>
            </label>
          ))}
        </div>
      );
      break;
    }
    case "checkbox":
      return (
        <div
          className={`fx-element-box fx-form-field fx-form-field-full${invalid ? " fx-has-error" : ""}`}
        >
          <label className="fx-form-choice fx-form-checkbox">
            <input
              id={id}
              type="checkbox"
              checked={Boolean(value)}
              onChange={(event) => onChange(event.target.checked)}
            />
            <span>
              {field.label}
              {field.required && (
                <span className="fx-required-mark" aria-hidden="true">
                  {" *"}
                </span>
              )}
            </span>
          </label>
          {field.help && <p className="fx-form-help">{field.help}</p>}
          {invalid && <span className="fx-errortext">{errorText}</span>}
        </div>
      );
    default:
      input = (
        <input
          id={id}
          type={
            ["email", "number", "date", "time", "color"].includes(field.type)
              ? field.type
              : "text"
          }
          className={invalid ? "fx-invalid" : ""}
          placeholder={field.placeholder || field.label}
          value={value ?? ""}
          step={field.validation?.step || undefined}
          min={field.validation?.min ?? field.validation?.min_date}
          max={field.validation?.max ?? field.validation?.max_date}
          maxLength={field.validation?.max_length || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }

  return (
    <div
      className={`fx-element-box fx-form-field fx-form-field-${field.width === "full" ? "full" : "half"}${isSelect ? " fx-selectwrapper" : ""}`}
    >
      <span id={`${id}-label`} className="fx-form-label">
        {label}
      </span>
      {input}
      {field.help && <p className="fx-form-help">{field.help}</p>}
      {invalid && <span className="fx-errortext">{errorText}</span>}
    </div>
  );
}

// States of a country (/states), cached for the visit.
function useStates(country) {
  const [states, setStates] = useState([]);
  useEffect(() => {
    if (!country) {
      setStates([]);
      return undefined;
    }
    let active = true;
    cachedGet(`/states?country_code=${encodeURIComponent(country)}`, {
      ttl: SESSION_TTL,
    })
      .then(({ data }) => {
        const list = data?.data;
        if (!active) return;
        setStates(
          Array.isArray(list)
            ? list
            : list && typeof list === "object"
              ? Object.values(list)
              : [],
        );
      })
      .catch(() => {
        if (active) setStates([]);
      });
    return () => {
      active = false;
    };
  }, [country]);
  return states;
}
