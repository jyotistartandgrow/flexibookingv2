import { useEffect, useId, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { CircleCheck } from "lucide-react";
import iconapplied from "../assets/icons8-confirm.svg";
import { setGiftCardCredit, setLoading } from "../store/step1Slice";
import {
  applyGiftCardCredit,
  creditCoversOrder,
  creditErrorCode,
  creditErrorMessage,
  creditForBooking,
  fetchGiftCardCredit,
  removeGiftCardCredit,
} from "../Utils/giftCardCredit";
import { toPlainText } from "../Utils/Functions";
import { __, sprintf } from "../i18n";

/**
 * "Have a gift card?" on the checkout page: pay all or part of the booking
 * with a gift card code, as on the native checkout. Shown only when the
 * server allows gift cards for this booking (not for gift card purchases,
 * payment links or bookings on request).
 *
 * The credit is kept in step1.giftCardCredit: Checkout limits the payment
 * methods to card payment while it is applied, and confirms the booking
 * without payment when it covers the whole order; the order summary shows it.
 *
 * Same look as "Have a coupon?" (CouponSection.jsx): a checkbox that opens
 * the code box with an inline Apply button and a trash icon to remove it.
 */
export default function GiftCardCreditSection({ bookingKey }) {
  const dispatch = useDispatch();
  const uid = useId();
  const step = useSelector((state) => state.step1.step);
  const stored = useSelector((state) => state.step1.giftCardCredit);
  // Coupons change the order total: the server then re-prices the credit.
  const cartTotal = useSelector((state) => state.step2.cart?.total_formatted);
  const credit = creditForBooking(stored, bookingKey);
  const [code, setCode] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const save = (result) =>
    dispatch(setGiftCardCredit(result ? { ...result, bookingKey } : null));

  // The credit for this booking (and whether gift cards can be used).
  useEffect(() => {
    // Also on the payment step, where coupons can still change the total.
    if (!["checkoutstep", "paymentstep"].includes(step) || !bookingKey) {
      return undefined;
    }
    let active = true;
    fetchGiftCardCredit(bookingKey)
      .then((result) => {
        if (!active) return;
        save(result);
        setMessage("");
      })
      .catch((error) => {
        if (!active) return;
        const errorCode = creditErrorCode(error);
        if (!errorCode.startsWith("bm_gift_card_")) {
          // No such endpoint (older plugin) or no answer: no gift cards.
          save({ available: false, applied: false });
          return;
        }
        // The credit kept for this booking can't be used any more (expired,
        // order changed): it must be removed or applied again.
        save({
          available: true,
          applied: false,
          needsRemoval: errorCode === "bm_gift_card_reapply",
          error: toPlainText(creditErrorMessage(error, "")),
        });
        setMessage(toPlainText(creditErrorMessage(error, "")));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, bookingKey, cartTotal]);

  // The amount box follows the credit the server applied.
  const appliedCredit = credit?.applied ? String(credit.credit ?? "") : "";
  useEffect(() => {
    setAmount(appliedCredit);
  }, [appliedCredit]);

  // Open while a gift card is applied or has to be removed.
  const mustShow = Boolean(credit?.applied || credit?.needsRemoval);
  useEffect(() => {
    if (mustShow) setOpen(true);
  }, [mustShow]);

  if (!credit?.available) return null;

  const pending = Boolean(credit.payment_pending);
  const run = async (action, { codeField = false } = {}) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    dispatch(setLoading(true));
    try {
      const result = await action();
      save(result);
      setCode("");
      setCodeInvalid(false);
    } catch (error) {
      setMessage(
        toPlainText(
          creditErrorMessage(
            error,
            __("Gift card could not be applied. Please retry."),
          ),
        ),
      );
      if (codeField) setCodeInvalid(true);
    } finally {
      setBusy(false);
      dispatch(setLoading(false));
    }
  };

  const apply = () => {
    if (!code.trim()) {
      document.getElementById(`${uid}-code`)?.focus();
      return;
    }
    run(() => applyGiftCardCredit(bookingKey, { code: code.trim() }), {
      codeField: true,
    });
  };
  const updateAmount = () => {
    const value = Number(amount);
    if (!amount || !Number.isFinite(value) || value <= 0) {
      setMessage(__("Enter a positive gift card amount."));
      return;
    }
    run(() => applyGiftCardCredit(bookingKey, { amount: String(amount) }));
  };
  const useMaximum = () =>
    run(() => applyGiftCardCredit(bookingKey, { amount: null }));
  const remove = () => run(() => removeGiftCardCredit(bookingKey));

  const statusText =
    message ||
    (pending
      ? __("Payment in progress. Finish that payment to use this credit.")
      : "");

  const onKey = (action) => (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      action();
    }
  };

  return (
    <div className="fx-tabcontent selected fx-gc-credit">
      <div className="fx-couponcontainer fx-couponcontainer-checkout">
        <div className="fx-element-box">
          <input
            type="checkbox"
            id={uid}
            checked={open || mustShow}
            // Stays open while a gift card is applied: remove it first.
            onChange={(event) => {
              if (!mustShow) setOpen(event.target.checked);
            }}
          />
          <label htmlFor={uid} className="checkbox-label">
            {__("Have a gift card?")}
          </label>
        </div>

        {(open || mustShow) && (
          <div className="fx-commoninput">
            <div className="fx-couponcontainerinputbox">
              <div className="fx-coupon-box">
                <input
                  id={`${uid}-code`}
                  type="text"
                  autoComplete="off"
                  maxLength={40}
                  aria-label={__("Gift card code")}
                  placeholder={
                    credit.applied && credit.code_suffix
                      ? `•••• ${credit.code_suffix}`
                      : __("Enter your gift card code")
                  }
                  value={code}
                  disabled={credit.applied || pending || busy}
                  aria-invalid={codeInvalid || undefined}
                  className={
                    credit.applied
                      ? "fx-coupon-applied"
                      : codeInvalid
                        ? "fx-invalid"
                        : ""
                  }
                  onChange={(event) => {
                    setCode(event.target.value);
                    setCodeInvalid(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      apply();
                    }
                  }}
                />
                {credit.applied ? (
                  <button type="button" className="fx-apply-btn fx-applied-btn">
                    {__("Applied")} <img src={iconapplied} alt="" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="fx-apply-btn"
                    disabled={pending || busy}
                    onClick={apply}
                  >
                    {__("Apply")}
                  </button>
                )}
              </div>
              {(credit.applied || credit.needsRemoval) && !pending && (
                <div className="fx-delete-coupon">
                  <i
                    className="pi pi-trash"
                    role="button"
                    tabIndex={0}
                    aria-label={__("Remove gift card")}
                    onClick={remove}
                    onKeyDown={onKey(remove)}
                  ></i>
                </div>
              )}
            </div>

            {credit.applied && (
              <div className="fx-gc-credit-applied">
                <div className="fx-gc-credit-amount-head">
                  <label
                    htmlFor={`${uid}-amount`}
                    className="fx-gc-credit-label"
                  >
                    {__("Gift card amount to use")}
                  </label>
                  {/* Greyed out once the maximum is already used. */}
                  <button
                    type="button"
                    className="fx-gc-credit-max"
                    disabled={
                      pending ||
                      busy ||
                      Number(credit.credit) >= Number(credit.maximum_credit)
                    }
                    onClick={useMaximum}
                  >
                    {__("Use maximum")}
                  </button>
                </div>
                <div className="fx-coupon-box">
                  <input
                    id={`${uid}-amount`}
                    type="text"
                    inputMode="decimal"
                    value={amount}
                    disabled={pending || busy}
                    aria-describedby={`${uid}-amount-help`}
                    onChange={(event) => setAmount(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        updateAmount();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="fx-apply-btn"
                    disabled={pending || busy}
                    onClick={updateAmount}
                  >
                    {__("Update")}
                  </button>
                </div>
                <p id={`${uid}-amount-help`} className="fx-gc-credit-help">
                  {sprintf(
                    __("Up to %s. Unused credit stays on your card."),
                    credit.maximum_credit_formatted || credit.maximum_credit,
                  )}
                </p>

                <dl className="fx-gc-credit-summary">
                  <div>
                    <dt>{__("Gift card balance")}</dt>
                    <dd>{credit.available_balance_formatted}</dd>
                  </div>
                  <div className="fx-gc-credit-used">
                    <dt>{__("Used for this order")}</dt>
                    <dd>−{credit.credit_formatted}</dd>
                  </div>
                  <div>
                    <dt>{__("Balance after payment")}</dt>
                    <dd>{credit.projected_balance_formatted}</dd>
                  </div>
                  <div className="fx-gc-credit-due-row">
                    <dt>{__("Remaining to pay")}</dt>
                    <dd>{credit.remaining_due_formatted}</dd>
                  </div>
                </dl>
                <p className="fx-gc-credit-fineprint">
                  {__("Coupons reduce the order price first.")}
                </p>

                {creditCoversOrder(credit) && (
                  <p className="fx-gc-credit-note">
                    <CircleCheck size={18} aria-hidden="true" />
                    {__(
                      "Your gift card covers this order. No payment is needed.",
                    )}
                  </p>
                )}
              </div>
            )}

            {statusText && (
              <p className="fx-gc-credit-status" role="status">
                {statusText}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
