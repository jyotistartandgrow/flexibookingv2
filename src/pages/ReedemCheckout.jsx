import { useState, useEffect } from "react";
import { useSelector, useDispatch } from "react-redux";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import Swal from "sweetalert2";
import axiosInstance from "../Utils/Interceptor";
import useFetch from "../Utils/CustomHook";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import { setLoading, setRedeemStep } from "../store/step1Slice";
import { setRedeemUpsellQuote } from "../store/step3Slice";
import { callVoucherApi, getApiErrorMessage } from "../Utils/redeemUpsells";
import { useNavigate } from "react-router-dom";
import moment from "moment";
import {
  formatSelectedComponentSlots,
  toPlainText,
  validateEmail,
  validatePhoneForCountry,
} from "../Utils/Functions";
import { useRegionalPreferences } from "../Utils/regionalPreferences";
import { __ } from "../i18n";

export default function ReedemCheckout(props) {
  // Default phone country from /settings regional_preferences.
  const { phoneCountry } = useRegionalPreferences();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.redeemstep);
  const slot = useSelector((state) => state.step3.slot);
  const redeemParticipants = useSelector(
    (state) => state.step3.redeemParticipants,
  );
  const redeemBundleSlots = useSelector(
    (state) => state.step3.redeemBundleSlots,
  );
  const voucherdetail = useSelector((state) => state.step3.voucherdetail);
  const date = useSelector((state) => state.step1.date);
  const voucher = useSelector((state) => state.step1.voucher);
  const isUpsell = useSelector((state) => state.step1.redeemUpsell);
  const upsellSelections = useSelector(
    (state) => state.step3.redeemUpsellSelections,
  );

  const { data: countries } = useFetch("/countries", {
    method: "get",
  });
  const [billdata, setBilldata] = useState({});
  const [states, setState] = useState([]);
  const [term, setTerm] = useState(false);
  const [numberOnly, setNumberOnly] = useState("");
  const [errorlist, setErrorlist] = useState({});
  // Server validation sends a message per field; local checks only flag the field.
  const fieldError = (key, fallback) =>
    typeof errorlist[key] === "string" && errorlist[key] ? errorlist[key] : fallback;
  const [visibleField, setVisibleField] = useState({});
  const [phoneValid, setPhoneValid] = useState(true);

  useEffect(() => {
    if (step == "checkoutstep") {
      getFields();
      setErrorlist({});
      setBilldata(voucherdetail.recepient_data || {});
      const recipientCountry = voucherdetail.recepient_data?.recipient_country;
      if (recipientCountry) {
        getState(recipientCountry);
      }
      setNumberOnly(voucherdetail.recepient_data?.recipient_contact || "");
    }
  }, [step]);

  const getFields = async () => {
    dispatch(setLoading(true));
    const { data } = await axiosInstance(`/get-fields`, {
      method: "get",
    });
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

    dispatch(setLoading(false));
  };

  const getState = async (country) => {
    dispatch(setLoading(true));
    const { data } = await axiosInstance(`/states?country_code=${country}`, {
      method: "get",
    });

    if (data?.data) {
      setState(data?.data);
      dispatch(setLoading(false));
    }
  };

  const confirmredeem = async () => {
    setErrorlist({});
    if (!billdata.recipient_first_name && visibleField.sgbm_field_1) {
      setErrorlist({ recipient_first_name: true });
      return;
    }
    if (!billdata.recipient_last_name && visibleField.sgbm_field_2) {
      setErrorlist({ recipient_last_name: true });
      return;
    }
    if (numberOnly.trim() == "" || !phoneValid) {
      setErrorlist({ recipient_contact: true });
      return;
    }
    if (!billdata.recipient_email && visibleField.sgbm_field_3) {
      setErrorlist({ recipient_email: true });
      return;
    }
    if (!billdata.recipient_address?.trim()) {
      setErrorlist({ recipient_address: true });
      return;
    }
    if (!billdata.recipient_city?.trim()) {
      setErrorlist({ recipient_city: true });
      return;
    }
    if (!billdata.recipient_country) {
      setErrorlist({ recipient_country: true });
      return;
    }
    if (!billdata.recipient_state) {
      setErrorlist({ recipient_state: true });
      return;
    }
    if (!billdata.recipient_postcode?.trim()) {
      setErrorlist({ recipient_postcode: true });
      return;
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

    // The phone input gives digits only ("917978452635"); the server reads numbers without
    // a leading "+" as national numbers for the selected country, so send E.164 ("+91...").
    const contactDigits = String(billdata.recipient_contact || "").replace(/[^\d]/g, "");
    const recipient = {
      ...billdata,
      recipient_contact: contactDigits ? `+${contactDigits}` : "",
    };

    // With additions, the server quotes them first; the voucher is redeemed after payment.
    if (isUpsell && upsellSelections?.length > 0) {
      try {
        const quote = await callVoucherApi(
          "/upsells/quote",
          "quote_redemption_upsells",
          {
            voucher,
            date: moment(date).format("YYYY-MM-DD"),
            slot,
            selected_component_slots: formatSelectedComponentSlots(
              redeemBundleSlots || [],
            ),
            // Drop the summary-only display data; the quote API takes the selection fields only.
            selections: upsellSelections.map((selection) => {
              const apiSelection = { ...selection };
              delete apiSelection.display;
              return apiSelection;
            }),
            // Same schedule details as the preflight: chosen extra times and participants.
            ...(redeemParticipants
              ? {
                  slot_selection: redeemParticipants.slot_selection,
                  capacity_extra_times:
                    redeemParticipants.slot_selection?.capacity_extra_times ||
                    {},
                  capacity_component_guests:
                    redeemParticipants.capacity_component_guests,
                }
              : {}),
            recipient,
            country: {
              country: billdata.recipient_country,
              state: billdata.recipient_state,
            },
          },
        );
        dispatch(setRedeemUpsellQuote({ ...quote, recipient }));
        dispatch(setRedeemStep("paymentstep"));
      } catch (error) {
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 4000,
          icon: "error",
          titleText: toPlainText(
            getApiErrorMessage(
              error,
              __("Unable to prepare your additions. Please try again."),
            ),
          ),
        });
      } finally {
        dispatch(setLoading(false));
      }
      return;
    }

    const { data } = await axiosInstance.post(`/voucher-redeem`, {
      voucher,
      date: moment(date).format("YYYY-MM-DD"),
      slot,
      selected_component_slots: redeemBundleSlots,
      ...(redeemParticipants
        ? {
            slot_selection: redeemParticipants.slot_selection,
            capacity_component_guests:
              redeemParticipants.capacity_component_guests,
          }
        : {}),
      recipient,
    });

    if (data && data.status == 200 && data.data.status == "success") {
      navigate(`/redeem-thankyou`);
    } else {
      const serverFields = data?.data?.fields;
      if (serverFields && typeof serverFields === "object") {
        setErrorlist(
          Object.fromEntries(
            Object.entries(serverFields).map(([key, value]) => [key, toPlainText(String(value || "")) || true]),
          ),
        );
      }
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 5000,
        icon: "error", // 'success', 'error', 'warning', 'info', 'question'
        titleText: toPlainText(
          data?.message || __("There is some error , please try again"),
        ),
      });
      dispatch(setLoading(false));
    }
    dispatch(setLoading(false));
  };
  return (
    <div
      className="fx-leftcontentbox fx-checkoutpage"
      style={{ display: step === "checkoutstep" ? "block" : "none" }}
    >
      {props.stepsVisibility?.step_3_title_visible == "true" && (
        <h1 className="fx-all-main-heading">
          {props.stepTitles?.step_3_title || __("Checkout")}{" "}
        </h1>
      )}
      <div className="fx-commoninput">
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_1 ? "" : "fx-hidden"}`}
          >
            <label>{__("First Name")}</label>
            <input
              type="text"
              placeholder={__("First Name")}
              className={errorlist.recipient_first_name ? "fx-invalid" : ""}
              value={billdata.recipient_first_name || ""}
              onChange={(e) =>
                setBilldata({
                  ...billdata,
                  recipient_first_name: e.target.value,
                })
              }
            />
            {errorlist.recipient_first_name && (
              <span className="fx-errortext">{fieldError("recipient_first_name", __("Enter First Name"))}</span>
            )}
          </div>
          <div
            className={`fx-element-box ${visibleField.sgbm_field_2 ? "" : "fx-hidden"}`}
          >
            <label>{__("Last Name")}</label>
            <input
              type="text"
              placeholder={__("Last Name")}
              className={errorlist.recipient_last_name ? "fx-invalid" : ""}
              value={billdata.recipient_last_name || ""}
              onChange={(e) =>
                setBilldata({
                  ...billdata,
                  recipient_last_name: e.target.value,
                })
              }
            />
            {errorlist.recipient_last_name && (
              <span className="fx-errortext">{fieldError("recipient_last_name", __("Enter Last Name"))}</span>
            )}
          </div>
        </div>
        <div className="fx-inputgroup">
          <div
            className={`fx-element-box ${visibleField.sgbm_field_3 ? "" : "fx-hidden"}`}
          >
            <label>{__("Email")}</label>
            <input
              type="email"
              placeholder={__("Email")}
              className={errorlist.recipient_email ? "fx-invalid" : ""}
              value={billdata.recipient_email || ""}
              onChange={(e) =>
                setBilldata({ ...billdata, recipient_email: e.target.value })
              }
              onBlur={(e) => {
                if (e.target.value && !validateEmail(e.target.value)) {
                  setErrorlist({ ...errorlist, recipient_email: true });
                } else {
                  setErrorlist({ ...errorlist, recipient_email: false });
                }
              }}
            />
            {errorlist.recipient_email && (
              <span className="fx-errortext">{fieldError("recipient_email", __("Enter Email"))}</span>
            )}
          </div>
          <div
            className={`fx-element-box ${visibleField.sgbm_field_4 ? "" : "fx-hidden"}`}
          >
            <label>{__("Mobile")}</label>
            <div className="fx-phone-input">
              <PhoneInput
                country={
                  billdata.recipient_country?.toLowerCase() || phoneCountry
                }
                value={billdata.recipient_contact}
                className={errorlist.recipient_contact ? "fx-invalid" : ""}
                onChange={(phone, country) => {
                  setBilldata({ ...billdata, recipient_contact: phone });
                  // Remove dial code to check number only
                  const number = phone.replace("+" + country.dialCode, "");
                  setNumberOnly(number);

                  // Validate phone for country
                  const isValid = validatePhoneForCountry(phone, country);
                  setPhoneValid(isValid);

                  // Clear error if valid
                  if (isValid && errorlist.recipient_contact) {
                    setErrorlist({ ...errorlist, recipient_contact: false });
                  }
                }}
                enableSearch={true} // search country
                disableDropdown={false} // keep dropdown
                inputStyle={{ width: "100%" }}
                isValid={(value, country) => {
                  return validatePhoneForCountry(value, country);
                }}
              />
              {errorlist.recipient_contact && (
                <span className="fx-errortext">{fieldError("recipient_contact", __("Enter Phone number"))}</span>
              )}
            </div>
          </div>
        </div>
        <div className="fx-inputgroup">
          <div className="fx-element-box">
            <label>{__("Address")}</label>
            <input
              type="text"
              placeholder={__("Address")}
              required
              value={billdata.recipient_address || ""}
              className={
                errorlist.recipient_address
                  ? "fx-invalid bigtextbox"
                  : "bigtextbox"
              }
              onChange={(e) =>
                setBilldata({ ...billdata, recipient_address: e.target.value })
              }
            />
            {errorlist.recipient_address && (
              <span className="fx-errortext">{fieldError("recipient_address", __("Enter Address"))}</span>
            )}
          </div>
        </div>
        <div className="fx-inputgroup">
          <div className="fx-element-box fx-selectwrapper">
            <label>{__("Country")}</label>
            <select
              required
              value={billdata.recipient_country || ""}
              onChange={(e) => {
                const recipientCountry = e.target.value;
                setBilldata({
                  ...billdata,
                  recipient_country: recipientCountry,
                  recipient_state: "",
                });
                setState([]);
                if (recipientCountry) {
                  getState(recipientCountry);
                }
              }}
              className={errorlist.recipient_country ? "fx-invalid" : ""}
            >
              <option value="">{__("Select Country")}</option>
              {countries &&
                Object.keys(countries.data).map((code) => (
                  <option key={code} value={code}>
                    {countries.data[code]}
                  </option>
                ))}
            </select>
            {errorlist.recipient_country && (
              <span className="fx-errortext">{fieldError("recipient_country", __("Enter Country"))}</span>
            )}
          </div>
          <div className="fx-element-box fx-selectwrapper">
            <label>{__("State")}</label>
            <select
              required
              value={billdata.recipient_state || ""}
              onChange={(e) => {
                setBilldata({ ...billdata, recipient_state: e.target.value });
              }}
              className={errorlist.recipient_state ? "fx-invalid" : ""}
            >
              <option value="">{__("Select State")}</option>
              {states.length > 0 &&
                states.map((state) => (
                  <option key={state.code} value={state.code}>
                    {state.name}
                  </option>
                ))}
            </select>
            {errorlist.recipient_state && (
              <span className="fx-errortext">{fieldError("recipient_state", __("Enter State"))}</span>
            )}
          </div>
        </div>
        <div className="fx-inputgroup">
          <div className="fx-element-box">
            <label>{__("City")}</label>
            <input
              type="text"
              placeholder={__("City")}
              required
              value={billdata?.recipient_city || ""}
              className={errorlist.recipient_city ? "fx-invalid" : ""}
              onChange={(e) =>
                setBilldata({ ...billdata, recipient_city: e.target.value })
              }
            />
            {errorlist.recipient_city && (
              <span className="fx-errortext">{fieldError("recipient_city", __("Enter City"))}</span>
            )}
          </div>
          <div className="fx-element-box">
            <label>{__("Postcode")}</label>
            <input
              type="text"
              placeholder={__("Postcode")}
              required
              className={errorlist.recipient_postcode ? "fx-invalid" : ""}
              value={billdata?.recipient_postcode || ""}
              onChange={(e) =>
                setBilldata({ ...billdata, recipient_postcode: e.target.value })
              }
            />
            {errorlist.recipient_postcode && (
              <span className="fx-errortext">{fieldError("recipient_postcode", __("Enter Postcode"))}</span>
            )}
          </div>
        </div>

        <div className="fx-inputgroup">
          <input
            type="checkbox"
            id="checkbox-checked"
            defaultChecked={term ? "checked" : ""}
            onClick={() => setTerm(!term)}
          />
          <label htmlFor="checkbox-checked" className="checkbox-label">
            {__(
              "You are making a direct booking.Please accept terms and conditions before proceeding",
            )}
          </label>
        </div>
        <div className="fx-element-box fx-checkoutbuttonbar">
          <input
            type="button"
            className="btn-primary"
            value="CONTINUE"
            onClick={() => confirmredeem()}
          />
        </div>
      </div>
    </div>
  );
}
