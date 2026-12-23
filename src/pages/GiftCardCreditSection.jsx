import { useEffect, useId, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Gift } from "lucide-react";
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

  return (
    <section className="fx-gc-credit" aria-labelledby={`${uid}-title`}>
      <h3 id={`${uid}-title`} className="fx-gc-credit-title">
        <Gift size={20} aria-hidden="true" />
        {__("Have a gift card?")}
      </h3>
      <label htmlFor={`${uid}-code`}>{__("Gift card code")}</label>
      <div className="fx-gc-credit-controls">
        <input
          id={`${uid}-code`}
          type="text"
          autoComplete="off"
          maxLength={40}
          placeholder={
            credit.applied && credit.code_suffix
              ? `•••• ${credit.code_suffix}`
              : "FLEXIGC…"
          }
          value={code}
          disabled={credit.applied || pending || busy}
          aria-invalid={codeInvalid || undefined}
          className={codeInvalid ? "fx-invalid" : ""}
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
        {!credit.applied && (
          <button
            type="button"
            className="fx-gc-credit-btn"
            disabled={pending || busy}
            onClick={apply}
          >
            {__("Apply gift card")}
          </button>
        )}
        {(credit.applied || credit.needsRemoval) && (
          <button
            type="button"
            className="fx-gc-credit-btn fx-gc-credit-remove"
            disabled={pending || busy}
            onClick={remove}
          >
            {__("Remove")}
          </button>
        )}
      </div>

      {credit.applied && (
        <>
          <label htmlFor={`${uid}-amount`}>
            {__("Gift card amount to use")}
          </label>
          <div className="fx-gc-credit-controls">
            <input
              id={`${uid}-amount`}
              type="number"
              inputMode="decimal"
              min={credit.amount_step || undefined}
              step={credit.amount_step || "any"}
              max={credit.maximum_credit || undefined}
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
              className="fx-gc-credit-btn"
              disabled={pending || busy}
              onClick={updateAmount}
            >
              {__("Update amount")}
            </button>
            <button
              type="button"
              className="fx-gc-credit-btn"
              disabled={pending || busy}
              onClick={useMaximum}
            >
              {__("Use maximum available")}
            </button>
          </div>
          <p id={`${uid}-amount-help`} className="fx-gc-credit-help">
            {sprintf(
              __("Choose how much credit to use, up to %s."),
              credit.maximum_credit_formatted || credit.maximum_credit,
            )}{" "}
            {__(
              "Unused credit stays on your card. Coupons reduce the order price first.",
            )}
          </p>

          <dl className="fx-gc-credit-summary">
            <dt>{__("Available gift card balance")}</dt>
            <dd>{credit.available_balance_formatted}</dd>
            <dt>{__("Gift card credit")}</dt>
            <dd>{credit.credit_formatted}</dd>
            <dt>{__("Gift card balance after payment")}</dt>
            <dd>{credit.projected_balance_formatted}</dd>
            <dt>{__("Remaining payment")}</dt>
            <dd>{credit.remaining_due_formatted}</dd>
          </dl>
          {creditCoversOrder(credit) && (
            <p className="fx-gc-credit-note">
              {__("Your gift card covers this order. No payment is needed.")}
            </p>
          )}
        </>
      )}

      {statusText && (
        <p className="fx-gc-credit-status" role="status">
          {statusText}
        </p>
      )}
    </section>
  );
}
