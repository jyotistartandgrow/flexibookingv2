import React, { useState, useEffect } from "react";
import { useSelector, useDispatch } from "react-redux";
import {
  setStep,
  setAll,
  setGift,
  setRedeemStep,
  setStripeKey,
  setViewSettings,
  setRegionalPreferences,
} from "../store/step1Slice";
import moment from "moment";
import { decodeHtml, darkenHex } from "../Utils/Functions";
import Commonbox from "../components/Commonbox";
import logo from "../assets/logo.png";
import { Toast } from "primereact/toast";
import { Sidebar as Sidebarpanel } from "primereact/sidebar";
import { cachedGet, SESSION_TTL } from "../Utils/Interceptor";
import useDeviceType from "../Utils/useDeviceType";
import { __ } from "../i18n";

export default function Steps({ type = "date", ...props }) {
  // Check for 'type' param in URL if not provided as prop
  const params = new URLSearchParams(window.location.search);
  let typeParam = params.get("type") || "";
  const dispatch = useDispatch();
  const date = useSelector((state) => state.step1.date);
  const category = useSelector((state) => state.step1.category);
  const step = useSelector((state) => state.step1.step);
  const receiverInfo = useSelector((state) => state.step1.receiverInfo);
  const gift = useSelector((state) => state.step1.gift);
  const openDatePurchase = useSelector((state) => state.step1.opendatepurchase);
  const serviceid = useSelector((state) => state.step2.service);
  const extra = useSelector((state) => state.step3.extra);
  const hasExtras = useSelector((state) => state.step3.hasExtras);
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  // EXTRA tab: clickable when the booked service has extras (or extras were
  // chosen). Once a service is booked and it can't be opened (no extras, or a
  // session saved before this was tracked), show it disabled so it doesn't
  // look broken. Shared by every flow that uses this step bar.
  const canOpenExtras =
    hasExtras !== false &&
    (Boolean(extra) || (hasExtras === true && Boolean(serviceid)));
  const extrasUnavailable =
    hasExtras === false || (!canOpenExtras && Boolean(bookingkey));
  const checkoutkey = useSelector((state) => state.step4.checkoutkey);
  const cart = useSelector((state) => state.step2.cart);
  const topbar = useSelector((state) => state.step1.topbar);
  const loading = useSelector((state) => state.step1.loading);
  const [visibleBottom, setVisibleBottom] = useState(false);
  const isDesktop = useDeviceType();
  const isRedeemBooking = props.redeemBooking === true;
  const showCustomize = gift && !openDatePurchase && !isRedeemBooking;

  const getSettings = async () => {
    try {
      const response = await cachedGet("/settings", { ttl: SESSION_TTL });
      const settings = response.data;

      // Set CSS custom property
      if (settings.data.primary_color) {
        document.documentElement.style.setProperty(
          "--primary-color",
          settings.data.primary_color,
        );

        document.documentElement.style.setProperty(
          "--darkblue-color",
          darkenHex(settings.data.primary_color, 56),
        );
      }
      if (settings.data.stripe_public_key) {
        dispatch(setStripeKey(settings.data.stripe_public_key));
      }
      // Country / phone country / timezone / currency used across the forms.
      dispatch(
        setRegionalPreferences(settings.data.regional_preferences || null),
      );
      // Service / extra page view: when show_grid_list_button is false, the
      // pages always use default_view_type and hide the view buttons.
      const viewType = String(settings.data.default_view_type || "")
        .trim()
        .toLowerCase();
      dispatch(
        setViewSettings({
          showGridListButton: ![false, 0, "0", "false"].includes(
            settings.data.show_grid_list_button,
          ),
          defaultViewType: ["grid", "list", "slider"].includes(viewType)
            ? viewType
            : "grid",
        }),
      );
    } catch (error) {
      console.error("Error fetching settings:", error);
    }
  };

  useEffect(() => {
    getSettings();
  }, []);

  // Store updates belong in effects, not in render (dispatching during render
  // triggers React "cannot update while rendering" warnings and extra renders).
  useEffect(() => {
    if (type == "category" || type == "service") {
      dispatch(setAll(true));
    }
  }, [dispatch, type]);

  useEffect(() => {
    if (type == "service" && step == "datestep") {
      dispatch(setStep("servicesstep"));
    }
  }, [dispatch, type, step]);

  // Honour a host-page ?type=gift once on mount only. Re-applying it on every
  // render forced gift=true and made the Booking tab impossible to select.
  useEffect(() => {
    if (type == "date" && !gift && typeParam == "gift") {
      dispatch(setGift(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  let datestepclass = "step datestep";
  let servicesstepclass = "step servicesstep";
  let extrastepclass = "step extrastep";
  let customizestepclass = "step customizestep";
  let checkoutstepclass = "step checkoutstep";
  let paymentstepclass = "step paymentstep";
  if (step == "datestep") {
    datestepclass = datestepclass + " active";
  } else if (step == "categorystep") {
    datestepclass = datestepclass + " active";
  } else if (step == "servicesstep") {
    servicesstepclass = servicesstepclass + " active";
    datestepclass = datestepclass + " complete";
  } else if (step == "extrastep") {
    extrastepclass = extrastepclass + " active";
    datestepclass = datestepclass + " complete";
    servicesstepclass = servicesstepclass + " complete";
  } else if (step == "customizestep") {
    customizestepclass = customizestepclass + " active";
    datestepclass = datestepclass + " complete";
    servicesstepclass = servicesstepclass + " complete";
    extrastepclass = extrastepclass + " complete";
  } else if (step == "checkoutstep") {
    checkoutstepclass = checkoutstepclass + " active";
    datestepclass = datestepclass + " complete";
    servicesstepclass = servicesstepclass + " complete";
    extrastepclass = extrastepclass + " complete";
    if (showCustomize) {
      customizestepclass = customizestepclass + " complete";
    }
  } else if (step == "paymentstep") {
    paymentstepclass = paymentstepclass + " active";
    datestepclass = datestepclass + " complete";
    servicesstepclass = servicesstepclass + " complete";
    extrastepclass = extrastepclass + " complete";
    if (showCustomize) {
      customizestepclass = customizestepclass + " complete";
    }
    checkoutstepclass = checkoutstepclass + " complete";
  }

  return (
    <>
      <div
        className={
          step != "paymentstep" && step != "checkoutstep"
            ? ""
            : "fx-step-top-fixed-box"
        }
        style={{ display: !loading ? "block" : "none" }}
      >
        <div
          className={`fx-stepper-tabstyle fx-${type}-step ${
            isRedeemBooking ? "fx-redeem-booking-step" : ""
          } ${showCustomize ? "fx-gift-step" : ""}`}
        >
          {isRedeemBooking && (
            <div
              className="step codestep complete"
              onClick={() => {
                dispatch(setStep("datestep"));
                dispatch(setRedeemStep("codestep"));
              }}
            >
              <div>
                1 <span>{__("Code")}</span>
              </div>
            </div>
          )}
          {type == "date" && (
            <div
              className={datestepclass}
              onClick={() => {
                if (isRedeemBooking) {
                  dispatch(setStep("datestep"));
                  dispatch(setRedeemStep("datestep"));
                } else if (date || receiverInfo.firstName) {
                  dispatch(setStep("datestep"));
                }
              }}
            >
              <div>
                {isRedeemBooking ? 2 : 1}{" "}
                <span>
                  {isRedeemBooking
                    ? __("Date & Slot")
                    : gift
                      ? __("Information")
                      : __("Date")}
                </span>
              </div>
            </div>
          )}

          {type == "singleservice" && (
            <div
              className={datestepclass}
              onClick={() => dispatch(setStep("datestep"))}
            >
              <div>
                1<span> {__("Date")}</span>
              </div>
            </div>
          )}

          {type == "category" && (
            <div
              className={datestepclass}
              onClick={() => {
                if (category) dispatch(setStep("categorystep"));
              }}
            >
              <div>
                1 <span> {__("Category")}</span>
              </div>
            </div>
          )}
          {type !== "singleservice" && (
            <div
              className={servicesstepclass}
              onClick={() => {
                if (serviceid) dispatch(setStep("servicesstep"));
              }}
            >
              <div>
                {isRedeemBooking ? 3 : type == "service" ? 1 : 2}{" "}
                <span>{__("Services")}</span>
              </div>
            </div>
          )}
          <div
            className={`${extrastepclass}${extrasUnavailable ? " is-disabled" : ""}`}
            aria-disabled={extrasUnavailable || !canOpenExtras}
            title={
              extrasUnavailable
                ? __("No extras available for this service")
                : undefined
            }
            onClick={() => {
              if (canOpenExtras) dispatch(setStep("extrastep"));
            }}
          >
            <div>
              {isRedeemBooking
                ? 4
                : type == "service" || type == "singleservice"
                  ? 2
                  : 3}{" "}
              <span>{__("Extra")}</span>
            </div>
          </div>
          {showCustomize && (
            <div
              className={customizestepclass}
              onClick={() => {
                if (bookingkey) dispatch(setStep("customizestep"));
              }}
            >
              <div>
                {type == "service" || type == "singleservice" ? 3 : 4}{" "}
                <span>{__("Customize")}</span>
              </div>
            </div>
          )}
          <div
            className={checkoutstepclass}
            onClick={() => {
              if (checkoutkey) dispatch(setStep("checkoutstep"));
            }}
          >
            <div>
              {isRedeemBooking
                ? 5
                : type == "service" || type == "singleservice"
                  ? showCustomize
                    ? 4
                    : 3
                  : showCustomize
                    ? 5
                    : 4}{" "}
              <span>{isRedeemBooking ? __("Information") : __("Checkout")}</span>
            </div>
          </div>
          <div className={paymentstepclass}>
            <div>
              {isRedeemBooking
                ? 6
                : type == "service" || type == "singleservice"
                  ? showCustomize
                    ? 5
                    : 4
                  : showCustomize
                    ? 6
                    : 5}{" "}
              <span>{__("Payment")}</span>
            </div>
          </div>
        </div>
      </div>
      {date && !topbar && (
        <div
          className={
            step != "paymentstep" && step != "checkoutstep"
              ? "fx-mobilesidebar"
              : "fx-mobilesidebar fx-mobilesidebar-top"
          }
          onClick={() => setVisibleBottom(true)}
          style={{
            display: props.bottombar == "true" && !isDesktop ? "block" : "none",
          }}
        >
          <div className="fx-bottombar-top-details">
            <span className="fx-order-details">{__("Order Details")} </span>
            <i
              className={
                step != "paymentstep" && step != "checkoutstep"
                  ? "pi pi-chevron-up"
                  : "pi pi-chevron-down"
              }
            ></i>
          </div>
          <div className="fx-bottombar-bottom-details">
            <div className="fx-left-content-date">
              <i className="fa fa-calendar"></i>{" "}
              <span className="fx-bottom-date">
                {moment(date).format("MMM DD")}
              </span>
            </div>
            {cart?.service?.length > 0 && (
              <>
                {cart.service.map((ct, ckey) => {
                  return (
                    <div
                      className="fx-left-content-service"
                      key={"ctm-" + ckey}
                    >
                      <span className="fx-bottom-service">, {ct.name}</span>
                    </div>
                  );
                })}
                <div className="fx-price">
                  {decodeHtml(cart.total_formatted)}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Sidebarpanel
        visible={visibleBottom}
        position={
          step != "paymentstep" && step != "checkoutstep" ? "bottom" : "top"
        }
        onHide={() => setVisibleBottom(false)}
      >
        <div className="fx-sidebar fx-mob-footer-order-details">
          <div className="logo">
            <img src={logo} className="fx-right-logo" />
          </div>
          {step != "paymentstep" && step != "checkoutstep" && (
            <div
              className="fx-mob-down-arrow"
              onClick={() => setVisibleBottom(false)}
            >
              <i className="pi pi-chevron-down"></i>
            </div>
          )}
          <h3>{__("Order Details")}</h3>
          {!isDesktop && !topbar && (
            <Commonbox setVisibleBottom={setVisibleBottom} />
          )}
        </div>
      </Sidebarpanel>
    </>
  );
}
