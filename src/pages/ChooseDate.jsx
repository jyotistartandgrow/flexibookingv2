import { useState, useEffect, useRef } from "react";
import { useSelector, useDispatch } from "react-redux";
import { useLocation } from "react-router-dom";
import moment from "moment";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import axiosInstance from "../Utils/Interceptor";
import Swal from "sweetalert2";
import {
  setDate,
  setReceiverInfo,
  setStep,
  setLoading,
  setGift,
  setStripeKey,
} from "../store/step1Slice";
import { usePersistor } from "../store/PersistorContext";
import {
  setCart,
  setCapacity,
  setService,
  setTimeslot,
} from "../store/step2Slice";
import {
  setBookingkey,
  setExtra,
  setExtracapacity,
  setHasExtras,
} from "../store/step3Slice";
import { sessionClear } from "../store/step4Slice";
import {
  decodeHtml,
  validateEmail,
  validatePhoneForCountry,
} from "../Utils/Functions";
import CalendarPage from "./CalendarPage";
import { useRegionalPreferences } from "../Utils/regionalPreferences";
import CouponSection from "./CouponSection";
import { __, sprintf } from "../i18n";
import { serviceIdsQuery } from "../Utils/serviceIds";

const DATE_FORMAT = "YYYY-MM-DD";
const toDateString = (value) =>
  value ? moment(value).format(DATE_FORMAT) : "";
const giftDefaultDate = () => moment().add(1, "day").format(DATE_FORMAT);

const showToast = (icon, title) =>
  Swal.fire({
    toast: true,
    position: "top-end",
    showConfirmButton: false,
    timer: 3000,
    icon,
    title,
  });

export default function ChooseDate(props) {
  const dispatch = useDispatch();
  const persistor = usePersistor();
  const date = useSelector((state) => state.step1.date);
  const step = useSelector((state) => state.step1.step);
  const gift = useSelector((state) => state.step1.gift);
  const loading = useSelector((state) => state.step1.loading);
  const receiverInfo = useSelector((state) => state.step1.receiverInfo);
  const stripe_key = useSelector((state) => state.step1.stripe_key);
  const [isVisible, setIsVisible] = useState(gift ? "gift" : "booking");
  // react_sgbm_starting_gift starts at "/?type=gift"; react_sgbm_starting_date
  // at "/". The date flow is booking only: no Gift tab.
  const location = useLocation();
  const isGiftShortcode =
    new URLSearchParams(location.search).get("type") === "gift";
  const [disabledDates, setDisabledDates] = useState([]);
  const [responsearr, setResponsear] = useState([]);
  const [month, setMonth] = useState(moment().format("YYYY-MM"));
  // Latest values for the async calendar loader (its closure can be stale).
  const latestRef = useRef({});
  latestRef.current = { date, step, gift };
  // How many months ahead we've moved looking for the first bookable date.
  const monthsSearchedRef = useRef(0);
  const [errorlist, setErrorlist] = useState({});
  // Phone country comes from /settings regional_preferences; the field
  // reports its dial code on mount (used for validation on blur / submit).
  const { phoneCountry } = useRegionalPreferences();
  const [selectedCountry, setSelectedCountry] = useState(null);

  const handleFlowSwitch = async (type) => {
    if (isVisible === type) return;

    const isGiftFlow = type === "gift";

    // Preserve stripe key so it isn't lost when clearing the session
    const preservedStripeKey = stripe_key;

    // Clear current booking session so flow changes always start clean.
    dispatch({ type: "app/reset" });
    await persistor?.purge();

    // restore small global settings that should survive flow switch
    if (preservedStripeKey) {
      dispatch(setStripeKey(preservedStripeKey));
    }

    dispatch(setGift(isGiftFlow));
    setIsVisible(type);
    setErrorlist({});

    // The reset wiped the date, so pick a fresh default for the new flow.
    if (isGiftFlow) {
      dispatch(setDate(giftDefaultDate()));
    } else {
      getserviceavailabilitycalendar(month, { autoSelect: true });
    }
  };

  // Date flow: never stay in gift mode (e.g. a saved session from before the
  // Gift tab was removed, or a ?type=gift page URL picked up by Steps).
  useEffect(() => {
    if (isGiftShortcode || !gift) return;
    if (isVisible === "gift") handleFlowSwitch("booking");
    else dispatch(setGift(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGiftShortcode, gift]);

  // Gift shortcode: always the gift flow. Repairs a saved session that lost
  // the flag (older builds reset it to the date flow on the thank-you page).
  useEffect(() => {
    if (!isGiftShortcode || gift) return;
    dispatch(setGift(true));
    setIsVisible("gift");
    if (!date) dispatch(setDate(giftDefaultDate()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGiftShortcode, gift]);

  // A different date invalidates everything booked after the date step
  // (cart, booking key, checkout session), so drop it.
  const clearBookingProgress = () => {
    dispatch(setCart([]));
    dispatch(setService(null));
    dispatch(setTimeslot(""));
    dispatch(setCapacity(0));
    dispatch(setBookingkey(null));
    dispatch(setExtra(null));
    dispatch(setExtracapacity(0));
    dispatch(setHasExtras(null));
    dispatch(sessionClear());
  };

  const handleDateChange = (value) => {
    const nextDate = toDateString(value);
    if (nextDate === toDateString(date)) return;
    clearBookingProgress();
    dispatch(setDate(nextDate));
  };

  useEffect(() => {
    // Only fill in a default date when none exists yet; a date restored from the
    // persisted session (page reload) or picked by the user must be kept.
    if (gift && !date) {
      dispatch(setDate(giftDefaultDate()));
    }
    getserviceavailabilitycalendar(month, {
      autoSelect: !gift && !date && step === "datestep",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const dateTemplate = (dateMeta) => {
    // dateMeta = { day, month, year, today, selectable, otherMonth }
    let tooltipText = "";
    let availabilityPercent = 0;
    const { day, month, year } = dateMeta;
    let tooltipId = `tooltip-${year}-${month}-${day}`;
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(
      day,
    ).padStart(2, "0")}`;
    let price = "";
    if (
      disabledDates.find(
        (d) =>
          d.getFullYear() === year &&
          d.getMonth() === month &&
          d.getDate() === day,
      )
    ) {
      tooltipText = __("Date not available");
    } else {
      const matchedObj = responsearr?.find((item) => {
        const itemDate = item?.date
          ? moment(item.date).format("YYYY-MM-DD")
          : null;
        return itemDate === dateStr;
      });

      if (matchedObj) {
        // example: set tooltip based on matched object's properties
        tooltipText = sprintf(
          __("%1$s Options \n Starts From %2$s"),
          matchedObj.total_service,
          matchedObj.price,
        );
        tooltipText = decodeHtml(tooltipText);
        availabilityPercent = matchedObj.available_service_percentage || 0;
        price = matchedObj ? decodeHtml(matchedObj.price).split(",")[0] : "";
      }
    }

    return (
      <>
        <div
          id={tooltipId}
          className="relative w-full h-full"
          onMouseEnter={(e) => {
            const tooltip =
              e.currentTarget.parentNode.querySelector(".fx-tooltip");
            tooltip?.classList.add("fx-tooltip-visible");
          }}
          onMouseLeave={(e) => {
            const tooltip =
              e.currentTarget.parentNode.querySelector(".fx-tooltip");
            tooltip?.classList.remove("fx-tooltip-visible");
          }}
          onTouchStart={(e) => {
            const tooltip =
              e.currentTarget.parentNode.querySelector(".fx-tooltip");
            tooltip?.classList.toggle("fx-tooltip-visible");
          }}
        >
          <div className="custom-day">{day}</div>
          {props.calendarInfoVisibility === "true" &&
            (props.calendarInfo == "price" ? (
              <div className="fx-calender-price">{price}</div>
            ) : (
              <div
                className="percent-bar"
                style={{ width: `${availabilityPercent}%` }}
              ></div>
            ))}
        </div>

        <div className="fx-tooltip">{tooltipText}</div>
      </>
    );
  };

  const checkavailability = async () => {
    if (gift) {
      dispatch(setLoading(true));
      dispatch(setStep("servicesstep"));
      dispatch(setLoading(false));
      return;
    }
    if (!date) {
      showToast("warning", __("Please select a date to check availability"));
      return;
    }

    dispatch(setLoading(true));
    try {
      const { data } = await axiosInstance(
        `/availability?date=${toDateString(date)}${serviceIdsQuery(props.serviceIds)}`,
        {
          method: "get",
        },
      );
      if (data?.data?.is_bookable) {
        dispatch(setStep("servicesstep"));
      } else {
        showToast(
          "warning",
          __("There is no service available on selected Date"),
        );
      }
    } catch (error) {
      console.error("Unable to check availability.", error);
      showToast(
        "error",
        error?.data?.message ||
          __("Unable to check availability, please try again"),
      );
    } finally {
      dispatch(setLoading(false));
    }
  };

  const viewService = () => {
    if (!receiverInfo.firstName) {
      setErrorlist({ firstName: true });
      return;
    }
    if (!receiverInfo.lastName) {
      setErrorlist({ lastName: true });
      return;
    }
    if (!receiverInfo.email) {
      setErrorlist({ email: true });
      return;
    }
    if (
      !receiverInfo.phoneNumber ||
      !validatePhoneForCountry(receiverInfo.phoneNumber, selectedCountry)
    ) {
      setErrorlist({ phoneNumber: true });
      return;
    }
    // if (!receiverInfo.country) {
    //   setErrorlist({ country: true });
    //   return;
    // }
    // if (!receiverInfo.zip) {
    //   setErrorlist({ zip: true });
    //   return;
    // }
    // if (!receiverInfo.address) {
    //   setErrorlist({ address: true });
    //   return;
    // }

    checkavailability();
  };

  // autoSelect: pick the month's first bookable date. Only used when there is
  // no date yet, so browsing months or reloading never replaces the user's choice.
  const getserviceavailabilitycalendar = async (
    monthYear,
    { autoSelect = false } = {},
  ) => {
    dispatch(setLoading(true));
    try {
      /* Service availability calendar */
      const { data: dataa } = await axiosInstance(
        `/service-availability-calendar?month=${monthYear}${serviceIdsQuery(props.serviceIds)}`,
        {
          method: "get",
        },
      );

      const days = Array.isArray(dataa?.data) ? dataa.data : [];
      setResponsear(days);
      // moment parses "YYYY-MM-DD" as local midnight; new Date() would use
      // UTC and shift the day for users west of UTC.
      setDisabledDates(
        days
          .filter((dateItem) => dateItem.is_bookable === false)
          .map((dateItem) => moment(dateItem.date).toDate()),
      );

      // First bookable date: today or later, not marked unbookable and not
      // reporting zero services. Today is used while it still has services;
      // otherwise the next day that does.
      const today = moment().format(DATE_FORMAT);
      const isBookableDay = (dateItem) =>
        dateItem?.is_bookable !== false &&
        !(
          dateItem?.total_service !== undefined &&
          Number(dateItem.total_service) <= 0
        ) &&
        toDateString(dateItem?.date) >= today;
      const firstBookable = toDateString(days.find(isBookableDay)?.date);

      // On the date step, also replace a saved date (earlier visit, reload)
      // that is now in the past or no longer bookable.
      const {
        date: current,
        step: currentStep,
        gift: isGift,
      } = latestRef.current;
      const selected = toDateString(current);
      const selectedDay = days.find(
        (dateItem) => toDateString(dateItem?.date) === selected,
      );
      const selectedStale =
        Boolean(selected) &&
        !isGift &&
        currentStep === "datestep" &&
        (selected < today || (selectedDay && !isBookableDay(selectedDay)));

      if (autoSelect || selectedStale) {
        if (firstBookable) {
          monthsSearchedRef.current = 0;
          dispatch(setDate(firstBookable));
        } else if (monthsSearchedRef.current < 12) {
          // Nothing bookable this month: look at the next one.
          monthsSearchedRef.current += 1;
          dispatch(setDate(""));
          setMonth(
            moment(`${monthYear}-01`, DATE_FORMAT)
              .add(1, "month")
              .format("YYYY-MM"),
          );
        }
      }
    } catch (error) {
      console.error("Unable to load the availability calendar.", error);
      showToast("error", __("Unable to load availability, please try again"));
    } finally {
      dispatch(setLoading(false));
    }
  };

  const handleMonthChange = (e) => {
    if (e.month < 0) {
      return;
    }
    const month = String(e.month).padStart(2, "0"); // ensure 01–12
    const selectedDate = moment(`${e.year}-${month}`, "YYYY-MM");
    const currentMonth = moment().startOf("month");

    if (!selectedDate.isValid()) {
      return;
    }
    if (selectedDate.isBefore(currentMonth)) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title: __("Cannot select past months"),
      });
      return;
    }

    setMonth(`${e.year}-${month}`); // YYYY-MM
  };

  return (
    <div
      className="fx-leftcontentbox"
      style={{ display: step === "datestep" && !loading ? "block" : "none" }}
    >
      {props.stepsVisibility?.step_1_title_visible == "true" && (
        <h1 className="fx-all-main-heading fx-select-date-heading">
          {props.stepTitles?.step_1_title || __("Book your Services")}
        </h1>
      )}
      <div id="fx-tab_nav">
        
        {/* {isGiftShortcode && (
          <ul>
            <li>
              <a
                href="#/"
                className={isVisible == "booking" ? "selected" : ""}
                onClick={() => handleFlowSwitch("booking")}
              >
                {__("Booking")}
              </a>
            </li>
            <li>
              <a
                href="#/"
                className={isVisible == "gift" ? "selected" : ""}
                onClick={() => handleFlowSwitch("gift")}
              >
                {__("Gift")}
              </a>
            </li>
          </ul>
        )} */}

        <div
          className={
            isVisible == "booking"
              ? "fx-tabcontent fx-tabcontent-booking selected"
              : "fx-tabcontent"
          }
        >
          <div className="fx-element-box">
            <div className="fx-calendar fx-commoninput">
              <CalendarPage
                value={date}
                onChange={(e) => handleDateChange(e.value)}
                dateTemplate={dateTemplate}
                disabledDates={disabledDates}
                handleMonthChange={handleMonthChange}
              />
              <i className="pi pi-calendar fx-calendaricon"></i>
            </div>
          </div>
          <div className="fx-element-box fx-element-box-check-button">
            <input
              type="submit"
              className={!date ? "btn-primary fx-btn-disable" : "btn-primary"}
              value={__("Check Availability")}
              onClick={() => checkavailability()}
              disabled={!date}
            />
          </div>
        </div>

        <div
          className={
            isVisible == "gift"
              ? "fx-tabcontent fx-tabcontent-gift selected"
              : "fx-tabcontent"
          }
        >
          <h3>{__("Gift receiver information")}</h3>
          <div className="fx-giftbox">
            <div className="fx-inputgroup">
              <div className="fx-input-wrapper">
                <input
                  type="text"
                  placeholder={__("First Name")}
                  value={receiverInfo.firstName}
                  className={
                    errorlist.firstName
                      ? "fx-invalid fx-inputbox-generic"
                      : "fx-inputbox-gift fx-input-firstname-box"
                  }
                  onChange={(e) =>
                    dispatch(
                      setReceiverInfo({
                        ...receiverInfo,
                        firstName: e.target.value,
                      }),
                    )
                  }
                />
                {errorlist.firstName && (
                  <span className="fx-errortext">{__("Enter First Name")}</span>
                )}
              </div>
              <div className="fx-input-wrapper">
                <input
                  type="text"
                  placeholder={__("Last Name")}
                  value={receiverInfo.lastName}
                  className={
                    errorlist.lastName ? "fx-invalid" : "fx-input-lastname-box"
                  }
                  onChange={(e) =>
                    dispatch(
                      setReceiverInfo({
                        ...receiverInfo,
                        lastName: e.target.value,
                      }),
                    )
                  }
                />
                {errorlist.lastName && (
                  <span className="fx-errortext">{__("Enter Last Name")}</span>
                )}
              </div>
            </div>
            <div></div>
            <div className="fx-inputgroup">
              <div className="fx-input-wrapper">
                <input
                  type="email"
                  placeholder={__("Email")}
                  value={receiverInfo.email}
                  className={
                    errorlist.email ? "fx-invalid" : "fx-input-email-box"
                  }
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
                      setErrorlist({ ...errorlist, email: true });
                    } else {
                      setErrorlist({ ...errorlist, email: false });
                    }
                  }}
                />
                <i className="pi pi-envelope"></i>
                {errorlist.email && (
                  <span className="fx-errortext">
                    {__("Enter Valid Email")}
                  </span>
                )}
              </div>
              <div className="fx-input-wrapper">
                <div className="fx-phone-input">
                  <PhoneInput
                    key={phoneCountry || "default"}
                    country={phoneCountry}
                    onMount={(_value, countryData) =>
                      setSelectedCountry(countryData)
                    }
                    value={receiverInfo.phoneNumber}
                    className={errorlist.phoneNumber ? "fx-invalid" : ""}
                    onChange={(phone, country) => {
                      setSelectedCountry(country);
                      dispatch(
                        setReceiverInfo({
                          ...receiverInfo,
                          phoneNumber: phone,
                        }),
                      );
                      const isValid = validatePhoneForCountry(phone, country);
                      if (isValid && errorlist.phoneNumber) {
                        setErrorlist((prev) => ({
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
                  {errorlist.phoneNumber && (
                    <span className="fx-errortext">
                      {__(
                        "Enter a valid phone number for the selected country",
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="fx-inputgroup fx-hidden">
              <div className="fx-input-wrapper">
                <input
                  type="text"
                  placeholder={__("Country")}
                  value={receiverInfo.country}
                  className={errorlist.country ? "fx-invalid" : ""}
                  onChange={(e) =>
                    dispatch(
                      setReceiverInfo({
                        ...receiverInfo,
                        country: e.target.value,
                      }),
                    )
                  }
                />
                <i className="pi pi-flag"></i>
                {errorlist.country && (
                  <span className="fx-errortext">{__("Enter Country")}</span>
                )}
              </div>
              <div className="fx-input-wrapper">
                <input
                  type="text"
                  placeholder={__("Zip")}
                  value={receiverInfo.zip}
                  className={errorlist.zip ? "fx-invalid" : ""}
                  onChange={(e) =>
                    dispatch(
                      setReceiverInfo({
                        ...receiverInfo,
                        zip: e.target.value,
                      }),
                    )
                  }
                />
                {errorlist.zip && (
                  <span className="fx-errortext">{__("Enter Zip")}</span>
                )}
              </div>
            </div>
            <div className="fx-inputgroup fx-hidden">
              <div className="fx-input-wrapper">
                <input
                  type="text"
                  placeholder={__("Address")}
                  value={receiverInfo.address}
                  className={
                    errorlist.address ? "fx-invalid bigtextbox" : "bigtextbox"
                  }
                  onChange={(e) =>
                    dispatch(
                      setReceiverInfo({
                        ...receiverInfo,
                        address: e.target.value,
                      }),
                    )
                  }
                />
                {errorlist.address && (
                  <span className="fx-errortext">{__("Enter Address")}</span>
                )}
              </div>
            </div>
            {(() => {
              const isValid =
                receiverInfo.firstName &&
                receiverInfo.lastName &&
                receiverInfo.email &&
                receiverInfo.phoneNumber &&
                !errorlist.firstName &&
                !errorlist.lastName &&
                !errorlist.email &&
                !errorlist.phoneNumber;
              return (
                <div className="fx-element-box fx-viewservice-button">
                  <input
                    type="submit"
                    className={
                      isValid ? "btn-primary" : "btn-primary fx-btn-disable"
                    }
                    value={__("View Services")}
                    onClick={() => viewService()}
                    disabled={!isValid}
                  />
                </div>
              );
            })()}
          </div>
        </div>

        <CouponSection />
      </div>
    </div>
  );
}
