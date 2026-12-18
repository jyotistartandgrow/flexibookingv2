import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import moment from "moment";
import { ArrowLeft, ArrowRight, Minus, Plus } from "lucide-react";
import { setRedeemStep } from "../store/step1Slice";
import {
  setRedeemUpsellQuote,
  setRedeemUpsellSelections,
} from "../store/step3Slice";
import axiosInstance from "../Utils/Interceptor";
import { formatSelectedComponentSlots } from "../Utils/Functions";
import ServiceCard from "../components/ServiceCard";
import RedeemSelectedServices from "../components/RedeemSelectedServices";
import {
  callVoucherApi,
  choiceKey,
  getSelectedChoice,
} from "../Utils/redeemUpsells";
import "../styles/redeem-upsell-services.scss";
import { __, sprintf } from "../i18n";

const getErrorMessage = (error) =>
  error?.response?.data?.message ||
  error?.data?.message ||
  error?.message ||
  __("Unable to load additions for this schedule.");

export default function RedeemUpsellServices() {
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.redeemstep);
  const voucher = useSelector((state) => state.step1.voucher);
  const date = useSelector((state) => state.step1.date);
  const slot = useSelector((state) => state.step3.slot);
  const bundleSlots = useSelector((state) => state.step3.redeemBundleSlots);
  const redeemParticipants = useSelector(
    (state) => state.step3.redeemParticipants,
  );

  const [recommendations, setRecommendations] = useState([]);
  const [maxProducts, setMaxProducts] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [quantities, setQuantities] = useState({});
  const [slots, setSlots] = useState({});
  const [popupVisible, setPopupVisible] = useState(false);

  const isActive = step === "upsellstep";
  const bookingDate = date ? moment(date).format("YYYY-MM-DD") : "";
  const bundleSlotsKey = JSON.stringify(bundleSlots || []);
  // Chosen extra times and participants from the date step, as V1 sends them.
  const slotSelectionKey = JSON.stringify(redeemParticipants?.slot_selection || null);

  useEffect(() => {
    if (!isActive || !voucher || !bookingDate || !slot) return;
    const controller = new AbortController();
    const componentSlots = JSON.parse(bundleSlotsKey);
    const slotSelection = JSON.parse(slotSelectionKey);
    const context = {
      voucher,
      date: bookingDate,
      slot,
      ...(slotSelection
        ? {
            slot_selection: slotSelection,
            capacity_extra_times: slotSelection.capacity_extra_times || {},
            capacity_component_guests:
              slotSelection.capacity_component_guests || {},
          }
        : {}),
      ...(componentSlots.length > 0
        ? {
            selected_component_slots:
              formatSelectedComponentSlots(componentSlots),
          }
        : {}),
    };

    setLoading(true);
    setError("");
    setQuantities({});
    setSlots({});
    setPopupVisible(false);
    // Like V1: hold the gift schedule first. The hold keeps the chosen extra times, which the
    // upsell and quote preflights read; without it they fall back to the slot start and fail.
    callVoucherApi("/hold", "reserve_voucher_redemption", context)
      .then(() => {
        if (controller.signal.aborted) return null;
        return axiosInstance.post("/redemption-upsells", context, {
          signal: controller.signal,
        });
      })
      .then((response) => {
        if (!response) return;
        const { data } = response;
        if (data?.status != 200) throw new Error(data?.message);
        const items = Array.isArray(data?.data?.recommendations)
          ? [...data.data.recommendations].sort(
              (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0),
            )
          : [];
        setRecommendations(items);
        setMaxProducts(Number(data?.data?.max_products) || items.length);
      })
      .catch((requestError) => {
        if (controller.signal.aborted) return;
        setRecommendations([]);
        setMaxProducts(0);
        setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [isActive, voucher, bookingDate, slot, bundleSlotsKey, slotSelectionKey, retry]);

  if (!isActive) return null;

  const allowedFor = (item) => {
    const allowed = (item.allowed_quantities || [])
      .map(Number)
      .filter((value) => value > 0)
      .sort((a, b) => a - b);
    return allowed.length ? allowed : [Number(item.quantity_min) || 1];
  };

  const selectedItems = recommendations.filter(
    (item) => quantities[item.recommendation_key] > 0,
  );
  const limitReached = maxProducts > 0 && selectedItems.length >= maxProducts;

  // Quantities step through the server's allowed values; going below the minimum removes the item.
  const stepQuantity = (item, direction) => {
    const allowed = allowedFor(item);
    const current = quantities[item.recommendation_key] || 0;
    let next;
    if (direction > 0) {
      if (!current && limitReached) return;
      next = current
        ? (allowed.find((value) => value > current) ?? current)
        : allowed[0];
    } else {
      next = [...allowed].reverse().find((value) => value < current) ?? 0;
    }
    setQuantities((previous) => ({
      ...previous,
      [item.recommendation_key]: next,
    }));
  };

  const toggleItem = (item) => {
    const selected = quantities[item.recommendation_key] > 0;
    if (!selected && limitReached) return;
    setQuantities((previous) => ({
      ...previous,
      [item.recommendation_key]: selected ? 0 : allowedFor(item)[0],
    }));
  };

  // Pre-select the slot when an addition has exactly one possible time.
  const openPopup = () => {
    setSlots((previous) => {
      const next = { ...previous };
      selectedItems.forEach((item) => {
        const choices = item.schedule_choices || [];
        if (!next[item.recommendation_key] && choices.length === 1)
          next[item.recommendation_key] = choiceKey(choices[0]);
      });
      return next;
    });
    setPopupVisible(true);
  };

  // A quantity the chosen slot cannot take clears that slot so the customer picks again.
  const changePopupQuantity = (item, quantity) => {
    setQuantities((previous) => ({
      ...previous,
      [item.recommendation_key]: quantity,
    }));
    const choice = getSelectedChoice(item, slots[item.recommendation_key]);
    if (
      choice?.allowed_quantities?.length &&
      !choice.allowed_quantities.map(Number).includes(quantity)
    ) {
      setSlots((previous) => ({
        ...previous,
        [item.recommendation_key]: null,
      }));
    }
  };

  const removeFromPopup = (item) => {
    setQuantities((previous) => ({
      ...previous,
      [item.recommendation_key]: 0,
    }));
    setSlots((previous) => ({ ...previous, [item.recommendation_key]: null }));
    if (selectedItems.length <= 1) setPopupVisible(false);
  };

  // Saved in the redemption-upsells quote API `selections` shape for the checkout step.
  const confirmSelections = (selections) => {
    dispatch(setRedeemUpsellSelections(selections));
    setPopupVisible(false);
    dispatch(setRedeemStep("checkoutstep"));
  };

  // Skipping redeems the gift on its own: no additions, so no payment step.
  const skipAdditions = () => {
    setPopupVisible(false);
    dispatch(setRedeemUpsellSelections([]));
    dispatch(setRedeemUpsellQuote(null));
    dispatch(setRedeemStep("checkoutstep"));
  };

  return (
    <section
      className="fx-redemption-upsells"
      aria-labelledby="fx-upsell-heading"
    >
      <header className="fx-redemption-upsells__heading">
        <div>
          <p className="fx-redemption-upsells__eyebrow">{__("Optional additions")}</p>
          <h1 id="fx-upsell-heading">{__("Make the appointment your own")}</h1>
          <p>
            {__(
              "Only additions available for your selected schedule are shown. You pay only for what you add.",
            )}
          </p>
        </div>
        {maxProducts > 0 && (
          <span className="fx-redemption-upsells__count" aria-live="polite">
            {selectedItems.length > 0
              ? sprintf(
                  __("%1$s of %2$s selected"),
                  selectedItems.length,
                  maxProducts,
                )
              : sprintf(__("Choose up to %s"), maxProducts)}
          </span>
        )}
      </header>

      {loading && (
        <p className="fx-redemption-upsells__status" role="status">
          {__("Loading additions for your schedule…")}
        </p>
      )}

      {!loading && error && (
        <div
          className="fx-redemption-upsells__status fx-redemption-upsells__error"
          role="alert"
        >
          <p>{error}</p>
          <button
            type="button"
            className="fx-upsell-back"
            onClick={() => setRetry((value) => value + 1)}
          >
            {__("Try again")}
          </button>
        </div>
      )}

      {!loading && !error && recommendations.length === 0 && (
        <p className="fx-redemption-upsells__status" role="status">
          {__("There are no additions available for your selected schedule.")}
        </p>
      )}

      {!loading && !error && recommendations.length > 0 && (
        <div className="fx-servicecontainer">
          {recommendations.map((item) => {
            const allowed = allowedFor(item);
            const quantity = quantities[item.recommendation_key] || 0;
            const selected = quantity > 0;
            const blocked = !selected && limitReached;
            const atMax = selected && quantity >= allowed[allowed.length - 1];
            return (
              <ServiceCard
                key={item.recommendation_key}
                product={{
                  id: item.recommendation_key,
                  service_name: item.name,
                  svc_img: item.image,
                  svc_short_desc: item.description,
                }}
                showCategory={false}
                className={`fx-servicebox fx-bundle-content${selected ? " fx-servicebox-selected" : ""}${blocked ? " fx-servicebox-blocked" : ""}`}
                onClick={() => toggleItem(item)}
                imageControl={
                  <input
                    className="fx-upsell-service-checkbox"
                    type="checkbox"
                    checked={selected}
                    disabled={blocked}
                    onClick={(event) => event.stopPropagation()}
                    onChange={() => toggleItem(item)}
                    aria-label={sprintf(__("Select %s"), item.name)}
                  />
                }
              >
                <div className="fx-upsell-service-bottom">
                  <p className="price">
                    <span className="fx-price-one">{item.formatted_price}</span>
                  </p>
                  <div
                    className="fx-upsell-service__quantity"
                    role="group"
                    aria-label={sprintf(__("%s quantity"), item.name)}
                  >
                    <button
                      type="button"
                      disabled={!selected}
                      onClick={(event) => {
                        event.stopPropagation();
                        stepQuantity(item, -1);
                      }}
                      aria-label={sprintf(__("Decrease %s quantity"), item.name)}
                    >
                      <Minus size={13} aria-hidden="true" />
                    </button>
                    <output
                      aria-live="polite"
                      aria-label={sprintf(__("%s selected quantity"), item.name)}
                    >
                      {quantity}
                    </output>
                    <button
                      type="button"
                      disabled={blocked || atMax}
                      onClick={(event) => {
                        event.stopPropagation();
                        stepQuantity(item, 1);
                      }}
                      aria-label={sprintf(__("Increase %s quantity"), item.name)}
                    >
                      <Plus size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </ServiceCard>
            );
          })}
        </div>
      )}

      <footer className="fx-redemption-upsells__actions">
        <button
          type="button"
          className="fx-upsell-back"
          onClick={() => dispatch(setRedeemStep("datestep"))}
        >
          <ArrowLeft size={16} aria-hidden="true" /> {__("Back")}
        </button>
        <div className="fx-redemption-upsells__continue">
          <button
            type="button"
            className="fx-upsell-skip"
            onClick={skipAdditions}
          >
            {__("Skip")}
          </button>
          {!loading && !error && recommendations.length > 0 && (
            <button
              type="button"
              className="fx-upsell-continue"
              onClick={openPopup}
              disabled={selectedItems.length === 0}
            >
              {__("Continue")} <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </footer>

      <RedeemSelectedServices
        visible={popupVisible}
        items={selectedItems}
        quantities={quantities}
        slots={slots}
        onQuantity={changePopupQuantity}
        onSlot={(item, key) =>
          setSlots((previous) => ({
            ...previous,
            [item.recommendation_key]: key,
          }))
        }
        onRemove={removeFromPopup}
        onClose={() => setPopupVisible(false)}
        onContinue={confirmSelections}
      />
    </section>
  );
}
