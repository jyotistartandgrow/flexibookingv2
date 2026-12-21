import { useEffect, useRef, useState } from "react";
import { CalendarDays, Trash2, Wallet, X } from "lucide-react";
import { Dialog } from "primereact/dialog";
import Swal from "sweetalert2";
import TimeSlotCard from "./TimeSlotCard";
import { decodeHtml } from "../Utils/Functions";
import { formatLikePrice } from "../Utils/redeemUpsells";
import {
  extraType,
  fetchExtraAvailability,
  slotFits,
  slotLabel,
} from "../Utils/extraTimes";
import { __, _n, sprintf } from "../i18n";

// Quantities the visitor can choose for an extra: what /extras offers for
// it (add-on services: what their appointments allow, once loaded), within
// the extra's structural limit when sent (gift_quantity_options, e.g. [1] for
// a shared extra with a concurrent capacity of 1), and, once a time is
// chosen, what that slot can still take.
const quantityOptions = (row, availability, time) => {
  const fromServer =
    extraType(row.product) === "service_extra" &&
    Array.isArray(availability?.data?.allowed_quantities)
      ? availability.data.allowed_quantities
      : null;
  const listed = Array.isArray(row.product.quantity_options)
    ? row.product.quantity_options
    : [];
  const source = fromServer?.length
    ? fromServer
    : listed.length
      ? listed
      : Array.from(
          { length: Math.max(0, Number(row.product.cap_left) || 0) },
          (_, index) => index + 1,
        );
  const structural = Array.isArray(row.product.gift_quantity_options)
    ? row.product.gift_quantity_options.map(Number)
    : null;
  const slot = time
    ? availability?.data?.slots?.find((item) => item.from === time)
    : null;
  const values = source
    .map(Number)
    .filter((value) => value > 0)
    .filter((value) => !structural || structural.includes(value))
    .filter((value) => !slot || slotFits(slot, value))
    .sort((a, b) => a - b);
  // Keep the current quantity selectable even if the list moved on.
  return values.includes(row.quantity)
    ? values
    : [...values, row.quantity].sort((a, b) => a - b);
};

const unitPrice = (row, availability, time) => {
  const slot = availability?.data?.slots?.find((item) => item.from === time);
  const price = Number(slot?.price ?? row.product.price_raw);
  return Number.isFinite(price) ? price : 0;
};

function SelectedExtraRow({
  row,
  time,
  availability,
  hideCapLeft,
  poolFull,
  onQuantity,
  onSlot,
  onRemove,
  onRetry,
}) {
  const { product, quantity } = row;
  const allowed = quantityOptions(row, availability, time);
  const lower = [...allowed].reverse().find((value) => value < quantity);
  const higher = poolFull
    ? undefined
    : allowed.find((value) => value > quantity);
  const slots = Array.isArray(availability?.data?.slots)
    ? availability.data.slots.filter(
        // Add-on appointments that can't take any quantity aren't offered.
        (slot) =>
          extraType(product) !== "service_extra" ||
          (slot.allowed_quantities || []).length > 0,
      )
    : [];
  const fitting = slots.filter((slot) => slotFits(slot, quantity));
  const unitFormatted = (slot) =>
    slot?.price_formatted
      ? decodeHtml(slot.price_formatted)
      : decodeHtml(product.price);

  const selectedSlot = slots.find((slot) => slot.from === time);

  const renderSlots = () => {
    if (!availability || availability.loading) {
      return (
        <p className="fx-ms-description" role="status">
          {__("Loading times…")}
        </p>
      );
    }
    if (availability.error) {
      return (
        <div className="fx-se-message" role="alert">
          <p>{availability.error}</p>
          <button type="button" className="fx-se-retry" onClick={onRetry}>
            {__("Retry")}
          </button>
        </div>
      );
    }
    return (
      <>
        {slots.length > 0 && (
          <div className="fx-ms-slot-grid">
            {slots.map((slot) => {
              const isSelected = slot.from === time;
              return (
                <TimeSlotCard
                  key={`${slot.from}-${slot.to}`}
                  time={slotLabel(slot)}
                  price={unitFormatted(slot)}
                  left={hideCapLeft ? null : Number(slot.capacity_left) || 0}
                  selected={isSelected}
                  disabled={!slotFits(slot, quantity)}
                  onSelect={() => onSlot(isSelected ? null : slot.from)}
                />
              );
            })}
          </div>
        )}
        {fitting.length === 0 && (
          <p className="fx-se-message" role="alert">
            {availability.data?.unavailable_reason ||
              (extraType(product) === "service_extra"
                ? __(
                    "No appointment fits this quantity. Change the quantity or remove this add-on.",
                  )
                : __(
                    "No extra time fits this booking. Change the quantity or remove this extra.",
                  ))}
          </p>
        )}
      </>
    );
  };

  return (
    <article className="fx-ms-service">
      {/* Same look as the extra's card on the Extras step. */}
      <div className="fx-se-info">
        <h3 className="fx-ms-name fx-extra-product-title">
          <span>
            {product.extra_name} {product.owner_label}
          </span>
          {String(product.type_label ?? "").trim() && (
            <span className="fx-extra-type-badge">
              {String(product.type_label).trim()}
            </span>
          )}
        </h3>
        <p className="fx-ms-description">
          {decodeHtml(product.extra_desc?.trim() || "")}
        </p>
        <div className="fx-se-amount">
          <span className="fx-se-price">{unitFormatted(selectedSlot)}</span>
          <div className="fx-ms-quantity">
            <button
              type="button"
              aria-label={sprintf(
                __("Decrease quantity of %s"),
                product.extra_name,
              )}
              disabled={lower == null}
              onClick={() => onQuantity(lower)}
            >
              -
            </button>
            <span aria-live="polite">{quantity}</span>
            <button
              type="button"
              aria-label={sprintf(
                __("Increase quantity of %s"),
                product.extra_name,
              )}
              disabled={higher == null}
              onClick={() => onQuantity(higher)}
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div className="fx-ms-slots">
        {row.needsTime ? (
          <>
            <h4 className="fx-ms-slots-title">{__("Select time slot")}</h4>
            {renderSlots()}
          </>
        ) : (
          <p className="fx-ms-description">{__("No time slot needed.")}</p>
        )}
      </div>

      <button
        type="button"
        className="fx-ms-remove"
        aria-label={sprintf(__("Remove %s"), product.extra_name)}
        onClick={onRemove}
      >
        <Trash2 size={20} />
      </button>
    </article>
  );
}

/**
 * "Selected Extras" popup: quantity and time slot for each chosen extra.
 * rows: [{ key, product, quantity, needsTime, request }] where request is the
 * argument for fetchExtraAvailability. times: { key: "HH:mm" }.
 */
export default function SelectedExtrasDialog({
  visible,
  rows,
  times,
  hideCapLeft,
  isPoolFull,
  onQuantity,
  onSlot,
  onRemove,
  onClose,
  onContinue,
}) {
  const [availability, setAvailability] = useState({});
  const [retry, setRetry] = useState(0);
  // Signature of the request last started for each row.
  const startedRef = useRef({});

  // One request per timed row; again only when that row's quantity or parent
  // start changes. Answers for an older signature are dropped.
  const requestKeys = rows
    .filter((row) => row.needsTime)
    .map((row) => `${row.key}|${JSON.stringify(row.request)}`)
    .join("\n");

  useEffect(() => {
    if (!visible) {
      // Fresh times every time the popup opens.
      startedRef.current = {};
      setAvailability({});
      return;
    }
    rows
      .filter((row) => row.needsTime)
      .forEach((row) => {
        const signature = JSON.stringify(row.request);
        if (startedRef.current[row.key] === signature) return;
        startedRef.current[row.key] = signature;
        const isCurrent = () => startedRef.current[row.key] === signature;
        setAvailability((previous) => ({
          ...previous,
          [row.key]: { signature, loading: true, error: "", data: null },
        }));
        fetchExtraAvailability(row.request)
          .then((data) => {
            if (!isCurrent()) return;
            setAvailability((previous) => ({
              ...previous,
              [row.key]: { signature, loading: false, error: "", data },
            }));
          })
          .catch((error) => {
            if (!isCurrent()) return;
            setAvailability((previous) => ({
              ...previous,
              [row.key]: {
                signature,
                loading: false,
                error:
                  error?.data?.message ||
                  error?.response?.data?.message ||
                  __(
                    "Times could not be loaded. Check the connection and retry.",
                  ),
                data: null,
              },
            }));
          });
      });
    // rows is rebuilt every render; requestKeys holds what the requests use.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, requestKeys, retry]);

  const retryRow = (key) => {
    delete startedRef.current[key];
    setRetry((value) => value + 1);
  };

  // Keep each chosen time only while it still fits; a fixed-time extra with
  // one fitting slot is chosen for the visitor.
  useEffect(() => {
    if (!visible) return;
    rows.forEach((row) => {
      if (!row.needsTime) return;
      const state = availability[row.key];
      if (
        !state ||
        state.loading ||
        state.error ||
        state.signature !== JSON.stringify(row.request)
      ) {
        return;
      }
      const slots = Array.isArray(state.data?.slots) ? state.data.slots : [];
      const current = times[row.key];
      const fitting = slots.filter((slot) => slotFits(slot, row.quantity));
      if (current && !fitting.some((slot) => slot.from === current)) {
        onSlot(row.product, null);
      } else if (
        !current &&
        state.data?.time_mode === "fixed" &&
        fitting.length === 1
      ) {
        onSlot(row.product, fitting[0].from);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, availability, requestKeys]);

  const isComplete = (row) => !row.needsTime || Boolean(times[row.key]);
  const slotCount = rows.filter(
    (row) => row.needsTime && isComplete(row),
  ).length;
  const total = rows.reduce(
    (sum, row) =>
      isComplete(row)
        ? sum +
          unitPrice(row, availability[row.key], times[row.key]) * row.quantity
        : sum,
    0,
  );

  const handleContinue = () => {
    if (!rows.every(isComplete)) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title: __("Please select a time slot for each extra"),
      });
      return;
    }
    onContinue(
      Object.fromEntries(
        rows.map((row) => {
          const slot = availability[row.key]?.data?.slots?.find(
            (item) => item.from === times[row.key],
          );
          return [row.key, slot ? slotLabel(slot) : times[row.key] || ""];
        }),
      ),
    );
  };

  return (
    <Dialog
      visible={visible}
      onHide={onClose}
      showHeader={false}
      className="fx-redeem-selected-services-dialog fx-selected-extras-dialog"
      style={{ width: "1000px", maxWidth: "calc(100vw - 32px)" }}
      contentStyle={{ padding: 0 }}
    >
      <section className="fx-multi-services">
        <header className="fx-ms-header">
          <h2 className="fx-ms-title">{__("Selected Extras")}</h2>
          <span className="fx-ms-badge">
            {sprintf(_n("%s extra", "%s extras", rows.length), rows.length)}
          </span>
          <button
            type="button"
            className="fx-ms-close"
            aria-label={__("Close")}
            onClick={onClose}
          >
            <X size={28} />
          </button>
        </header>

        <div className="fx-ms-list">
          {rows.map((row) => (
            <SelectedExtraRow
              key={row.key}
              row={row}
              time={times[row.key] || ""}
              availability={availability[row.key]}
              hideCapLeft={hideCapLeft}
              poolFull={isPoolFull(row.product)}
              onQuantity={(value) => onQuantity(row.product, value)}
              onSlot={(value) => onSlot(row.product, value)}
              onRemove={() => onRemove(row.product)}
              onRetry={() => retryRow(row.key)}
            />
          ))}
        </div>

        <footer className="fx-ms-footer">
          <button type="button" className="fx-ms-cancel" onClick={onClose}>
            {__("Back")}
          </button>
          <div className="fx-ms-summary">
            {/* Only when an extra here is booked at a time. */}
            {rows.some((row) => row.needsTime) && (
              <div className="fx-ms-summary-item">
                <span className="fx-ms-summary-icon">
                  <CalendarDays size={18} />
                </span>
                {sprintf(
                  _n("%s Slot selected", "%s Slots selected", slotCount),
                  slotCount,
                )}
              </div>
            )}
            <div className="fx-ms-summary-item">
              <span className="fx-ms-summary-icon">
                <Wallet size={18} />
              </span>
              {__("Total Price:")}{" "}
              <strong className="fx-ms-total">
                {formatLikePrice(decodeHtml(rows[0]?.product?.price), total)}
              </strong>
            </div>
          </div>
          <button
            type="button"
            className="fx-ms-continue"
            disabled={rows.length === 0}
            onClick={handleContinue}
          >
            {__("CONTINUE")}
          </button>
        </footer>
      </section>
    </Dialog>
  );
}
