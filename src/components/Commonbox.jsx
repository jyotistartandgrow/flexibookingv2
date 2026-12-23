import React, { useRef, useEffect, useMemo } from "react";
import { useSelector, useDispatch } from "react-redux";
import moment from "moment";
import { decodeHtml } from "../Utils/Functions";
import { setStep } from "../store/step1Slice";
import { ConfirmDialog, confirmDialog } from "primereact/confirmdialog";
import Swal from "sweetalert2";
import { Toast } from "primereact/toast";
import { Elements } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import CheckoutForm from "../pages/CheckoutForm";
import {
  setCheckoutkey,
  setPaymentstring,
  setSessionExpired,
} from "../store/step4Slice";
import {
  setLoading,
  setBookingCoupons,
  setCouponlist,
} from "../store/step1Slice";
import {
  cartWithoutCoupons,
  clearBookingCoupons,
  removeCouponFromBooking,
} from "../Utils/coupons";
import {
  setCart,
  setTimeslot,
  setCapacity,
  setService,
} from "../store/step2Slice";
import {
  setExtracapacity,
  setExtra,
  setEditingExtras,
  setHasExtras,
} from "../store/step3Slice";
import axiosInstance from "../Utils/Interceptor";
import { creditForBooking } from "../Utils/giftCardCredit";
import { getParticipantSummary } from "../Utils/participants";
import useDeviceType from "../Utils/useDeviceType";
import { __, sprintf, getStripeLocale } from "../i18n";

const formatBundleSlot = (component) => {
  if (component?.from && component?.to) {
    const from = moment(component.from, "HH:mm", true);
    const to = moment(component.to, "HH:mm", true);
    if (from.isValid() && to.isValid()) {
      return `${from.format("h:mm A")} - ${to.format("h:mm A")}`;
    }
  }

  return component?.slot_label || "-";
};

// const PUBLIC_KEY = import.meta.env.VITE_STRIPE_KEY; // your publishable key
// const stripePromise = loadStripe(PUBLIC_KEY);

const stripePromiseCache = {};

export default function Commonbox({ setVisibleBottom, toggleCard }) {
  const dispatch = useDispatch();
  const toast = useRef(null);
  const date = useSelector((state) => state.step1.date);
  const step = useSelector((state) => state.step1.step);
  const cart = useSelector((state) => state.step2.cart);
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  // Gift card credit used for this booking (checkout page).
  const giftCardCredit = creditForBooking(
    useSelector((state) => state.step1.giftCardCredit),
    bookingkey,
  );
  const bookingCoupons = useSelector((state) => state.step1.bookingCoupons);
  const couponcode = useSelector((state) => state.step1.couponcode);
  const gift = useSelector((state) => state.step1.gift);
  const topbar = useSelector((state) => state.step1.topbar);
  const paymentstring = useSelector((state) => state.step4.paymentstring);
  const stripe_key = useSelector((state) => state.step1.stripe_key);
  const stripePromise = useMemo(() => {
    if (!stripe_key) return null;
    if (!stripePromiseCache[stripe_key]) {
      stripePromiseCache[stripe_key] = loadStripe(stripe_key);
    }
    return stripePromiseCache[stripe_key];
  }, [stripe_key]);
  const isDesktop = useDeviceType();

  useEffect(() => {
    if (paymentstring) {
      if (step !== "paymentstep") {
        dispatch(setPaymentstring(null));
        dispatch(setCheckoutkey(null));
        dispatch(setSessionExpired(false));
      }
    }
  }, [step, paymentstring, dispatch]);

  const editaccept = (id, type) => {
    // Mobile: close the order-details sheet so the step it opens is visible.
    if (setVisibleBottom) setVisibleBottom(false);
    if (type === "service") {
      dispatch(setStep("servicesstep"));
    } else {
      // Open the Extras page with every extra already in the booking selected.
      dispatch(setEditingExtras(true));
      dispatch(setStep("extrastep"));
    }
  };

  const deleteaccept = async (id, type) => {
    dispatch(setLoading(true));
    const isService = type === "service";
    const updatedItems = (Array.isArray(cart[type]) ? cart[type] : []).filter(
      (item) => item.id !== id,
    );
    // Extras belong to the booked service (they come from its extras list and
    // are booked with it), so deleting the service deletes its extras too.
    const hadExtras = Array.isArray(cart.extra) && cart.extra.length > 0;
    const remainingExtras = isService ? [] : updatedItems;

    // Re-price what's left. Nothing is left once the service is gone.
    let totals = isService
      ? { total: 0, total_formatted: "", subtotal: "" }
      : null;
    if (!isService) {
      const serviceid = cart.service?.[0]?.id || "";
      const servicecapacity = cart.service?.[0]?.capacity || 0;
      const extraid = remainingExtras.map((item) => item.id).join(",");
      const extracapacity = remainingExtras
        .map((item) => item.capacity)
        .join(",");
      const extraTypeStr = remainingExtras
        .map((item) => item.extra_type || "local")
        .join(",");
      try {
        const { data } = await axiosInstance(
          `/price-format?service_id=${serviceid}&capacity=${servicecapacity}&date=${moment(
            date,
          ).format(
            "YYYY-MM-DD",
          )}&extra_id=${extraid}&extra_capacity=${extracapacity}&extra_type=${encodeURIComponent(extraTypeStr)}&selected_virtual_service_id=${Number(cart.service?.[0]?.virtual_service_id) || 0}&gift=${gift ? true : false}`,
          { method: "get" },
        );
        if (data && data.status == 200) {
          totals = {
            total: data?.data?.total,
            total_formatted: data?.data?.total_formated,
            subtotal: data?.data?.total_formated,
          };
        }
      } catch (error) {
        // The extra is still removed below; only the totals aren't refreshed.
        console.error("Unable to re-price the order.", error);
      }
      // The Extras page reloads on this cart change (or opens next): show the
      // extras still in the order at their quantities, not all at 0. Set before
      // setCart so the reload already sees it.
      dispatch(setEditingExtras(true));
    }

    dispatch(
      setCart({
        ...cartWithoutCoupons(cart),
        [type]: updatedItems,
        ...(isService ? { extra: [] } : {}),
        ...(totals || {}),
        discount: 0,
      }),
    );
    // Service/extra changed: drop coupons applied to the old booking; date-
    // screen coupons stay and are applied again at checkout.
    clearBookingCoupons(dispatch);
    if (isService) {
      dispatch(setTimeslot(null));
      dispatch(setCapacity(0));
      dispatch(setService(null));
      dispatch(setHasExtras(null));
    }
    dispatch(setExtracapacity(0));
    dispatch(setExtra(null));
    dispatch(setLoading(false));
    // Go to the step first and close the mobile order-details sheet. This
    // component can unmount right after the cart changes (the order summary
    // hides when no service is left), so nothing below may depend on it.
    if (setVisibleBottom) setVisibleBottom(false);
    dispatch(setStep(isService ? "servicesstep" : "extrastep"));
    Swal.fire({
      toast: true,
      position: "top-end",
      showConfirmButton: false,
      timer: 3000,
      icon: "success",
      title: !isService
        ? __("Extra has been removed from cart")
        : hadExtras
          ? __("Service and its extras have been removed from cart")
          : __("Service has been removed from cart"),
    });
  };

  // Remove one applied coupon (POST /coupon-removal) and update the summary.
  // The code is also forgotten as a date-screen coupon, so checkout doesn't
  // apply it again. On the payment step the payment must be prepared again
  // for the new amount, so the visitor goes back to checkout.
  const removeCouponAccept = async (code) => {
    if (!bookingkey) return;
    const sameCode = (other) =>
      String(other || "").toLowerCase() === String(code).toLowerCase();
    dispatch(setLoading(true));
    try {
      const result = await removeCouponFromBooking(bookingkey, code, cart);
      if (!result.ok) {
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          title: result.error,
        });
        return;
      }
      dispatch(setCart(result.cart));
      if (bookingCoupons?.bookingKey === bookingkey) {
        dispatch(
          setBookingCoupons({
            bookingKey: bookingkey,
            codes: (bookingCoupons.codes || []).filter(
              (item) => !sameCode(item),
            ),
          }),
        );
      }
      dispatch(
        setCouponlist((couponcode || []).filter((item) => !sameCode(item))),
      );
      if (step === "paymentstep") {
        if (setVisibleBottom) setVisibleBottom(false);
        dispatch(setStep("checkoutstep"));
      }
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "success",
        title: __("Coupon removed"),
      });
    } catch (error) {
      console.error("Unable to remove the coupon.", error);
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        title: error?.data?.message || __("Unable to remove the coupon"),
      });
    } finally {
      dispatch(setLoading(false));
    }
  };

  const removeCoupon = (code) => {
    if (toggleCard) toggleCard();
    confirmDialog({
      message: sprintf(__("Remove the coupon %s?"), code),
      header: __("Confirmation"),
      icon: "pi pi-exclamation-triangle",
      className: "fx-confirmation-popup",
      acceptLabel: __("Yes"),
      rejectLabel: __("No"),
      accept: () => removeCouponAccept(code),
      reject,
    });
  };

  const reject = () => {
    toast.current?.show({
      severity: "warn",
      summary: __("Rejected"),
      detail: __("You have rejected the request"),
      life: 3000,
    });
  };

  const edititem = (id, type) => {
    if (toggleCard) toggleCard();
    confirmDialog({
      message: __("Are you sure you want to proceed?"),
      header: __("Confirmation"),
      icon: "pi pi-exclamation-triangle",
      className: "fx-confirmation-popup",
      acceptLabel: __("Yes"),
      rejectLabel: __("No"),
      accept: () => editaccept(id, type),
      reject,
    });
  };

  const deleteitem = (id, type) => {
    if (toggleCard) toggleCard();
    confirmDialog({
      message:
        type === "extra"
          ? __("Are you sure you want to delete this extra?")
          : __("Are you sure you want to delete this service?"),
      header: __("Delete Confirmation"),
      icon: "pi pi-exclamation-triangle",
      className: "fx-confirmation-popup",
      acceptLabel: __("Yes"),
      rejectLabel: __("No"),
      accept: () => deleteaccept(id, type),
      reject,
    });
  };

  return (
    <>
      {!cart.service && !date && !gift && (
        <p className="giftmessagebox">
          {__(
            'book your service on a specific date" and "do a gift to a friend',
          )}
        </p>
      )}
      {date &&
        !gift &&
        ((step !== "paymentstep" && !paymentstring) ||
          (step === "paymentstep" && !isDesktop)) && (
          <div className="fx-bookingdatebar">
            <div className="fx-bookingdate">
              {__("Date")}
              <br />
              <span>{moment(date).format("MMMM DD YYYY")}</span>
            </div>
          </div>
        )}
      {(cart?.service?.length > 0 || cart?.extra?.length > 0) &&
        ((step !== "paymentstep" && !paymentstring) ||
          topbar ||
          (step === "paymentstep" && !isDesktop)) && (
          <>
            <div
              className="fx-servicelistbox"
              style={{
                borderTop: gift ? "none" : "1px solid var(--border-color)",
              }}
            >
              {cart.service.map((ct, ckey) => {
                const participantSummary = getParticipantSummary(ct);
                return (
                  <React.Fragment key={"ct-" + ckey}>
                    <div className="fx-serviceitem">
                      <div className="itemname">
                        {ct.name}{" "}
                        {/* Shown for gift / Open Date purchases too, so the
                            line price isn't read as a unit price. */}
                        {!ct.bundle_id &&
                          Number(ct.capacity) > 0 &&
                          sprintf(__("X %s"), ct.capacity)}
                        {cart?.service_option_details?.name && (
                          <>( {cart.service_option_details.name} )</>
                        )}
                        <br />
                        <div className="time">{ct.slot}</div>
                        {!gift && participantSummary.length > 0 && (
                          <div className="fx-order-participants">
                            <div>{__("Participants:")}</div>
                            <ul aria-label={__("Selected participants")}>
                              {participantSummary.map((participant) => (
                                <li key={participant.key}>
                                  {participant.name} × {participant.quantity}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <span onClick={() => edititem(ct.id, "service")}>
                          <i className="pi pi-pencil"></i>
                        </span>{" "}
                        <span onClick={() => deleteitem(ct.id, "service")}>
                          <i className="pi pi-trash"></i>
                        </span>{" "}
                      </div>

                      <div className="price">
                        {decodeHtml(ct.total_formatted)}
                      </div>
                    </div>
                    {ct.bundle_id > 0 &&
                      Array.isArray(ct.bundle_components) &&
                      ct.bundle_components.length > 0 && (
                        <>
                          {ct.bundle_pricing && (
                            <div className="fx-bundle-cart-pricing">
                              <span>
                                {__("Original")}{" "}
                                <strong>
                                  {decodeHtml(
                                    ct.bundle_pricing.subtotal_formatted,
                                  )}
                                </strong>
                              </span>
                              <span>
                                {__("Discount")}{" "}
                                <strong>
                                  {decodeHtml(
                                    ct.bundle_pricing.discount_amount_formatted,
                                  )}
                                </strong>
                              </span>
                              <span>
                                {__("Package total")}{" "}
                                <strong>
                                  {decodeHtml(
                                    ct.bundle_pricing.final_price_formatted,
                                  )}
                                </strong>
                              </span>
                            </div>
                          )}
                          <div className="fx-bundle-cart-components">
                            <table>
                              <thead>
                                <tr>
                                  <th>{__("Component")}</th>
                                  <th>{__("Quantity")}</th>
                                  <th>{__("Date")}</th>
                                  {!gift && <th>{__("Slot")}</th>}
                                  <th>{__("Line total")}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {ct.bundle_components.map(
                                  (component, componentIndex) => (
                                    <tr
                                      key={
                                        component.bundle_item_id ||
                                        componentIndex
                                      }
                                    >
                                      <td>
                                        <strong>
                                          {component.service_name}
                                        </strong>
                                        <small>
                                          {component.component_label}
                                        </small>
                                      </td>
                                      <td>{component.quantity}</td>
                                      <td>{component.date || "-"}</td>
                                      {!gift && (
                                        <td>{formatBundleSlot(component)}</td>
                                      )}
                                      <td>
                                        {component.line_total_formatted
                                          ? decodeHtml(
                                              String(
                                                component.line_total_formatted,
                                              ),
                                            )
                                          : "-"}
                                      </td>
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                  </React.Fragment>
                );
              })}
              {cart?.extra?.length > 0 &&
                cart.extra.map((ct, ckey) => {
                  return (
                    <div className="fx-serviceitem" key={"ct-" + ckey}>
                      <div className="itemname">
                        {ct.name}{" "}
                        {Number(ct.capacity) > 0 &&
                          sprintf(__("X %s"), ct.capacity)}
                        <br />
                        <div className="time">{ct.slot}</div>
                        <span onClick={() => edititem(ct.id, "extra")}>
                          <i className="pi pi-pencil"></i>
                        </span>{" "}
                        <span onClick={() => deleteitem(ct.id, "extra")}>
                          <i className="pi pi-trash"></i>
                        </span>{" "}
                      </div>

                      <div className="price">
                        {decodeHtml(ct.total_formatted)}
                      </div>
                    </div>
                  );
                })}
            </div>
            <div className="fx-right-bottom-bar">
              {/* discount is a number; discount_formatted is the text to show
                  (older carts may hold the formatted text in discount). */}
              {(Number(cart.discount) > 0 ||
                Boolean(cart.discount_formatted)) && (
                <div className="fx-subtotal-discount-bar">
                  <div className="fx-subtotalbar">
                    <p>
                      {__("Sub Total")}{" "}
                      <span> {decodeHtml(cart.subtotal)}</span>
                    </p>
                  </div>
                  <div className="fx-discountbar fx-discountbar--applied">
                    <div className="fx-discount-row">
                      <span className="fx-discount-label">
                        {__("Discount")}
                      </span>
                      <span className="fx-discount-amount">
                        -
                        {decodeHtml(
                          String(cart.discount_formatted || cart.discount),
                        )}
                      </span>
                    </div>
                    {/* One line per applied coupon: delete on the left (needs
                        the booking), the code on the right. */}
                    {cart.coupon_codes?.map((code) => (
                      <div className="fx-discount-row" key={code}>
                        {bookingkey ? (
                          <button
                            type="button"
                            className="fx-coupon-delete-btn"
                            onClick={() => removeCoupon(code)}
                            aria-label={sprintf(__("Remove coupon %s"), code)}
                            title={__("Remove")}
                          >
                            <i className="pi pi-trash" aria-hidden="true"></i>
                          </button>
                        ) : (
                          <span />
                        )}
                        <span className="fx-discount-code">
                          <i className="pi pi-tag" aria-hidden="true"></i>
                          {code}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="fx-totalbar">
                <p>
                  {__("Total")} <span> {decodeHtml(cart.total_formatted)}</span>
                </p>
              </div>
              {/* Gift card credit: what it pays and what is left to pay. */}
              {giftCardCredit?.applied && (
                <div className="fx-gc-credit-totals">
                  <p>
                    {__("Gift card credit")}{" "}
                    <span>
                      -{decodeHtml(String(giftCardCredit.credit_formatted))}
                    </span>
                  </p>
                  <p className="fx-gc-credit-due">
                    {__("Remaining payment")}{" "}
                    <span>
                      {decodeHtml(
                        String(giftCardCredit.remaining_due_formatted),
                      )}
                    </span>
                  </p>
                </div>
              )}
              {(step == "paymentstep" || step == "checkoutstep") && (
                <div
                  className="fx-down-icon-botttom"
                  onClick={() => {
                    if (setVisibleBottom) setVisibleBottom(false);
                  }}
                >
                  <i className="pi pi-chevron-up"></i>
                </div>
              )}
            </div>
          </>
        )}
      {!cart.service && gift && (
        <p className="giftmessagebox">
          {__("Please select the service you want to gift to your friend.")}
        </p>
      )}
      {step === "paymentstep" &&
        paymentstring &&
        stripePromise &&
        isDesktop &&
        !topbar && (
          <div className="fx-paymentbox">
            <h1 className="fx-all-main-heading">{__("Payment")}</h1>
            <Elements
              stripe={stripePromise}
              options={{ locale: getStripeLocale() }}
            >
              <CheckoutForm />
            </Elements>
          </div>
        )}
      <Toast ref={toast} />
      <ConfirmDialog className="fx-confirmation-popup" />
    </>
  );
}
