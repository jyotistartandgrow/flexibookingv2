import { useState, useId, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import iconapplied from "../assets/icons8-confirm.svg";
import closeicon from "../assets/close2.svg";
import Swal from "sweetalert2";
import {
  setBookingCoupons,
  setCouponlist,
  setLoading,
} from "../store/step1Slice";
import { setCart } from "../store/step2Slice";
import {
  applyCouponToBooking,
  preflightCoupon,
  purchaseKindFor,
} from "../Utils/coupons";
import { toPlainText } from "../Utils/Functions";
import { __, sprintf } from "../i18n";

/**
 * bookingKey given (checkout page): Apply calls /apply-coupon right away and
 * updates the order details; the coupon shows "Applied".
 * Without it (date screen, no cart yet): Apply calls the coupon preflight for
 * this purchase kind (open date / gift / date-specific). A rejected coupon is
 * not kept; a passing one shows "Checked" and is applied to the real cart on
 * the payment step (/apply-coupon), which is the final check.
 */
export default function CouponSection({ bookingKey = null }) {
  const dispatch = useDispatch();
  const cart = useSelector((state) => state.step2.cart);
  const bookingCoupons = useSelector((state) => state.step1.bookingCoupons);
  const uid = useId();
  const [isVisibleGift, setIsVisibleGift] = useState(false);
  const [fields, setFields] = useState([{ code: "", applied: false }]);
  const couponcode = useSelector((state) => state.step1.couponcode);
  const gift = useSelector((state) => state.step1.gift);
  const openDatePurchase = useSelector((state) => state.step1.opendatepurchase);
  const purchaseKind = purchaseKindFor(gift, openDatePurchase);
  // Kept coupons: applied to the cart, or (date screen) passed the preflight.
  const isKept = (f) => f.applied || f.checked;
  const keptCodes = (list) =>
    list
      .filter((f) => isKept(f) && f.code.trim() !== "")
      .map((f) => f.code.trim());

  // Coupons the store still counts as applied for this screen.
  const appliedCount = bookingKey
    ? bookingCoupons?.bookingKey === bookingKey
      ? bookingCoupons.codes?.length || 0
      : 0
    : couponcode?.length || 0;
  const prevAppliedCount = useRef(appliedCount);

  // When the coupons are cleared elsewhere (e.g. the service was changed),
  // drop the "Applied" inputs too so the user enters the coupon again.
  // Only on a drop to zero, so a coupon being applied right now is kept.
  useEffect(() => {
    if (prevAppliedCount.current > 0 && appliedCount === 0) {
      setFields((prev) => {
        const kept = prev.filter((f) => !isKept(f));
        return kept.length > 0 ? kept : [{ code: "", applied: false }];
      });
    }
    prevAppliedCount.current = appliedCount;
  }, [appliedCount]);

  // A coupon removed elsewhere (e.g. "Remove" in the order summary) no longer
  // counts as applied/checked here: drop its input so it can be entered again.
  useEffect(() => {
    const kept = new Set(
      (bookingKey
        ? bookingCoupons?.bookingKey === bookingKey
          ? bookingCoupons.codes || []
          : []
        : couponcode || []
      ).map((code) => String(code).trim().toLowerCase()),
    );
    setFields((prev) => {
      const next = prev.filter(
        (f) => !isKept(f) || kept.has(f.code.trim().toLowerCase()),
      );
      if (next.length === prev.length) return prev;
      return next.length > 0 ? next : [{ code: "", applied: false }];
    });
  }, [bookingKey, bookingCoupons, couponcode]);

  // A preflight result only holds for the purchase kind it was checked for.
  // If the flow switches (e.g. to the Gift tab), check the coupons again.
  const checkedForKind = useRef(purchaseKind);
  useEffect(() => {
    if (bookingKey || checkedForKind.current === purchaseKind) return;
    checkedForKind.current = purchaseKind;
    setFields((prev) => {
      if (!prev.some((f) => f.checked)) return prev;
      const kept = prev.filter((f) => !f.checked);
      return kept.length > 0 ? kept : [{ code: "", applied: false }];
    });
    dispatch(setCouponlist([]));
  }, [purchaseKind, bookingKey, dispatch]);

  const addmoreCoupon = () => {
    setFields([...fields, { code: "", applied: false }]);
  };

  const removeCoupon = (key) => {
    const updated = fields.filter((_, i) => i !== key);
    setFields(updated);
    dispatch(setCouponlist(keptCodes(updated)));
  };

  const applycoupon = async (key) => {
    if (fields[key].code.trim() === "") {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        title: __("Please enter a coupon code"),
      });
      return;
    }

    if (bookingKey) {
      const code = fields[key].code.trim();
      dispatch(setLoading(true));
      try {
        const result = await applyCouponToBooking(bookingKey, code, cart);
        if (!result.ok) {
          Swal.fire({
            iconHtml: `<img class="fx-coupon-close-icon" src="${closeicon}">`,
            titleText: toPlainText(sprintf(__("%s Coupon Error"), code)),
            text: result.error,
            customClass: { popup: "fx-coupon-box-popup" },
          });
          return;
        }
        dispatch(setCart(result.cart));
        const previous =
          bookingCoupons?.bookingKey === bookingKey ? bookingCoupons.codes : [];
        dispatch(
          setBookingCoupons({
            bookingKey,
            codes: [...new Set([...previous, code])],
          }),
        );
        setFields((prev) =>
          prev.map((item, i) =>
            i === key ? { ...item, applied: true, onBooking: true } : item,
          ),
        );
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "success",
          title: __("Coupon applied"),
        });
      } catch (error) {
        Swal.fire({
          iconHtml: `<img class="fx-coupon-close-icon" src="${closeicon}">`,
          titleText: toPlainText(sprintf(__("%s Coupon Error"), code)),
          text: error?.data?.message || __("Failed to apply coupon"),
          customClass: { popup: "fx-coupon-box-popup" },
        });
      } finally {
        dispatch(setLoading(false));
      }
      return;
    }

    // Date screen: no cart yet. Check the coupon for this purchase kind
    // before keeping it; it isn't "Applied" until the cart accepts it.
    const code = fields[key].code.trim();
    dispatch(setLoading(true));
    try {
      const result = await preflightCoupon(code, purchaseKind);
      if (!result.ok) {
        Swal.fire({
          iconHtml: `<img class="fx-coupon-close-icon" src="${closeicon}">`,
          titleText: toPlainText(sprintf(__("%s Coupon Error"), code)),
          text: result.error,
          customClass: { popup: "fx-coupon-box-popup" },
        });
        return;
      }
      checkedForKind.current = purchaseKind;
      setFields((prev) => {
        const updated = prev.map((item, i) =>
          i === key ? { ...item, checked: true } : item,
        );
        dispatch(setCouponlist(keptCodes(updated)));
        return updated;
      });
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "info",
        title: __("Once you proceed to payment, the discount will be applied."),
      });
    } finally {
      dispatch(setLoading(false));
    }
  };

  return (
    <div className="fx-tabcontent selected">
      <div className="fx-couponcontainer fx-couponcontainer-checkout">
        <div className="fx-element-box">
          <input
            type="checkbox"
            id={uid}
            checked={isVisibleGift}
            onChange={(e) => setIsVisibleGift(e.target.checked)}
          />
          <label htmlFor={uid} className="checkbox-label">
            {__("Have a coupon?")}
          </label>
        </div>
        {isVisibleGift && (
          <div className="fx-commoninput">
            {fields.map((field, index) => (
              <div className="fx-couponcontainerinputbox" key={index}>
                <div className="fx-coupon-box">
                  <input
                    type="text"
                    placeholder={__("Enter your coupon code")}
                    value={field.code}
                    onChange={(e) => {
                      if (!isKept(field)) {
                        const newFields = [...fields];
                        newFields[index] = {
                          ...newFields[index],
                          code: e.target.value,
                        };
                        setFields(newFields);
                      }
                    }}
                    disabled={isKept(field)}
                    className={isKept(field) ? "fx-coupon-applied" : ""}
                  />
                  {!isKept(field) && (
                    <button
                      className="fx-apply-btn"
                      onClick={() => applycoupon(index)}
                    >
                      {__("Apply")}
                    </button>
                  )}
                  {field.applied && (
                    <button className="fx-apply-btn fx-applied-btn">
                      {__("Applied")} <img src={iconapplied} />
                    </button>
                  )}
                  {/* Passed the preflight; applied to the cart at payment. */}
                  {!field.applied && field.checked && (
                    <button className="fx-apply-btn fx-applied-btn">
                      {__("Checked")} <img src={iconapplied} />
                    </button>
                  )}
                </div>
                {/* Applied to the booking already: there is no API to remove it. */}
                {!field.onBooking && (
                  <div className="fx-delete-coupon">
                    <i
                      className="pi pi-trash"
                      onClick={() => removeCoupon(index)}
                    ></i>
                  </div>
                )}
              </div>
            ))}
            <div className="fx-element-box" onClick={() => addmoreCoupon()}>
              <p className="fx-addmorelink">{__("Add More")}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
