import { useRef, useEffect, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import { Calendar } from "primereact/calendar";
import { addLocale } from "primereact/api";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import { ArrowLeft, CalendarDays, Clock, ImageOff, Info } from "lucide-react";
import moment from "moment";
import Swal from "sweetalert2";
import {
  setDate,
  setRedeemStep,
  setLoading,
  setRedeemBooking,
  setRedeemUpsell,
} from "../store/step1Slice";
import {
  setRedeemBundleSchedule,
  setRedeemBundleSlots,
  setRedeemUpsellQuote,
  setRedeemUpsellSelections,
  setSlot,
  setVoucherDetail,
} from "../store/step3Slice";
import axiosInstance from "../Utils/Interceptor";
import { decodeEntities, sanitizeHtml } from "../Utils/Functions";
import { useRedeemParticipants } from "../Utils/redeemParticipants";
import RedeemParticipants from "../components/RedeemParticipants";
import "../styles/redeem-upsell-services.scss";
import RedeemByPhone from "../components/RedeemByPhone";
import { isPhoneOnlyRedemption } from "../Utils/redeemByPhone";
import { calendarLocaleOptions } from "../i18n/dates";
import { __, sprintf, withElement } from "../i18n";

// Same locale as CalendarPage, with the page language's month/day names, so
// whichever loads last does not reset the other's translated names.
addLocale("en-monday", {
  ...calendarLocaleOptions(),
  firstDayOfWeek: 1, // Monday
});

function RedeemItemCard({ product, description }) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(product.image) && !imageFailed;

  return (
    <article className="fx-redeem-item-card">
      <div className="fx-redeem-item-media">
        {showImage ? (
          <img
            src={product.image}
            alt=""
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="fx-redeem-item-fallback" aria-hidden="true">
            <ImageOff size={22} />
          </span>
        )}
        {product.category_name && (
          <span className="fx-redeem-item-category">
            {product.category_name}
          </span>
        )}
      </div>
      <div className="fx-redeem-item-copy">
        <h3>{product.name}</h3>
        {description && (
          <div
            className="fx-redeem-item-desc"
            dangerouslySetInnerHTML={{
              __html: sanitizeHtml(decodeEntities(description)),
            }}
          />
        )}
      </div>
    </article>
  );
}

// Extra time choices come as "14:00" or "14:00:00"; the preflight compares "HH:mm".
function formatExtraTime(value) {
  const time = moment(String(value || ""), ["HH:mm", "H:mm", "HH:mm:ss", "h:mm A"], true);
  return time.isValid() ? time.format("HH:mm") : String(value || "");
}

function getSlotLabel(slot) {
  if (typeof slot === "string") return slot;
  if (!slot || typeof slot !== "object") return "";

  const label = slot.label ?? slot.slot_label;
  if (typeof label === "string" && label.trim()) return label;

  const from = slot.from ?? slot.slot_start ?? "";
  const to = slot.to ?? slot.slot_end ?? "";

  return [from, to].filter(Boolean).join(" - ");
}

export default function SelectDate(props) {
  const calendarRef = useRef(null);
  // Only the latest /voucher-detail request may update the screen; older replies are ignored.
  const voucherRequestRef = useRef(0);
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.redeemstep);
  const date = useSelector((state) => state.step1.date);
  const voucher = useSelector((state) => state.step1.voucher);
  const savedSlot = useSelector((state) => state.step3.slot);
  const savedVoucherDetail = useSelector((state) => state.step3.voucherdetail);
  const savedBundleSlots = useSelector(
    (state) => state.step3.redeemBundleSlots,
  );
  const savedBundleSchedule = useSelector(
    (state) => state.step3.redeemBundleSchedule,
  );
  const [voucherdetail, setVoucherdetail] = useState({});
  const savedParticipants = useSelector((state) => state.step3.redeemParticipants);
  const [selectedSlot, setSelectedSlot] = useState(savedSlot || null);
  // Chosen start time per included extra, keyed like "service_extra:1:parent:3".
  const [extraTimes, setExtraTimes] = useState(
    () => savedParticipants?.slot_selection?.capacity_extra_times || {},
  );
  const [selectedBundleSlots, setSelectedBundleSlots] = useState(
    () => savedBundleSlots || [],
  );
  const [expandedBundleIndex, setExpandedBundleIndex] = useState(() =>
    savedBundleSlots?.length ? savedBundleSlots.length - 1 : 0,
  );
  const [bundleSlotTabs, setBundleSlotTabs] = useState({});
  const [bundleSchedule, setBundleSchedule] = useState(
    () => savedBundleSchedule || null,
  );
  const [bundleScheduleLoading, setBundleScheduleLoading] = useState(false);
  // Date the customer picked when the server moved to the next available date instead.
  const [movedFromDate, setMovedFromDate] = useState(null);
  // /voucher-detail slots carry no extra times; bm-vouchers/time-slots (as in V1) does.
  // Services: once per date. Bundles: once every component has a slot.
  const [scheduleExtras, setScheduleExtras] = useState({
    key: "",
    choices: [],
    slots: [],
    loading: false,
  });

  const bundleProduct = voucherdetail?.products?.find(
    (product) =>
      product?.item_type === "bundle" &&
      Array.isArray(product?.bundle_components),
  );
  const bundleComponents = Array.isArray(bundleSchedule?.components)
    ? bundleSchedule.components
    : bundleProduct?.bundle_components || [];
  const isBundleVoucher = bundleComponents.length > 0;
  const bundleSelectionComplete =
    isBundleVoucher && selectedBundleSlots.length === bundleComponents.length;

  // Slots shown must belong to the date in the field, not to an earlier pick still loading.
  const detailMatchesDate =
    Boolean(date) &&
    moment(voucherdetail?.date).format("YYYY-MM-DD") === moment(date).format("YYYY-MM-DD");
  const products = voucherdetail?.products || [];
  const services = products.filter((product) => product.service_id);
  const extras = products.filter(
    (product) => product.id && !product.service_id,
  );
  const primaryLabel = isBundleVoucher
    ? selectedBundleSlots[0]?.slot_label
    : selectedSlot;
  const primarySlot = isBundleVoucher
    ? selectedBundleSlots[0]
    : voucherdetail?.slots?.find((item) => getSlotLabel(item) === selectedSlot);
  const scheduleExtrasKey = !detailMatchesDate
    ? ""
    : isBundleVoucher
      ? bundleSelectionComplete
        ? JSON.stringify([voucher, moment(date).format("YYYY-MM-DD"), selectedBundleSlots])
        : ""
      : selectedSlot
        ? JSON.stringify([voucher, moment(date).format("YYYY-MM-DD"), []])
        : "";
  const scheduleExtrasReady =
    Boolean(scheduleExtrasKey) && scheduleExtras.key === scheduleExtrasKey && !scheduleExtras.loading;
  const scheduleExtrasPending = Boolean(scheduleExtrasKey) && !scheduleExtrasReady;
  const scheduledSlot = !isBundleVoucher && scheduleExtrasReady
    ? scheduleExtras.slots.find(
        (item) =>
          getSlotLabel(item) === selectedSlot ||
          (primarySlot?.from && formatExtraTime(item?.from) === formatExtraTime(primarySlot.from)),
      )
    : null;
  // Included extras with their own time (e.g. a massage) must get a time for the chosen slot.
  const extraTimeChoices = (
    !scheduleExtrasReady
      ? []
      : isBundleVoucher
        ? scheduleExtras.choices
        : scheduledSlot?.extra_time_choices || primarySlot?.extra_time_choices || []
  ).filter(
        (choice) => choice?.key && Array.isArray(choice.slots) && choice.slots.length > 0,
      );
  // A single possible time is picked automatically; otherwise the customer chooses.
  const capacityExtraTimes = Object.fromEntries(
    extraTimeChoices
      .map((choice) => [
        choice.key,
        extraTimes[choice.key] ||
          (choice.slots.length === 1 ? formatExtraTime(choice.slots[0].from) : ""),
      ])
      .filter(([, from]) => from),
  );
  const extraTimesComplete = extraTimeChoices.every((choice) => capacityExtraTimes[choice.key]);
  const scheduleIncomplete =
    !date ||
    (isBundleVoucher ? !bundleSelectionComplete : !selectedSlot) ||
    scheduleExtrasPending ||
    !extraTimesComplete;
  const [fromLabel, toLabel] = String(primaryLabel || "").split(/\s*[-–—]\s*/);
  const formatTime = (value) => {
    const time = moment(value, ["HH:mm", "H:mm", "HH:mm:ss", "h:mm A"], true);
    return time.isValid() ? time.format("HH:mm") : value;
  };
  const slotSelection = {
    ...(typeof primarySlot === "object" ? primarySlot : {}),
    from: formatTime(primarySlot?.from || fromLabel),
    to: formatTime(primarySlot?.to || toLabel),
    label: primaryLabel,
    preflight_valid: true,
    ...(extraTimeChoices.length > 0 ? { capacity_extra_times: capacityExtraTimes } : {}),
  };
  const participants = useRedeemParticipants(
    !scheduleIncomplete &&
      moment(date).format("YYYY-MM-DD") ===
        moment(voucherdetail?.date).format("YYYY-MM-DD")
      ? {
          voucher,
          date: moment(date).format("YYYY-MM-DD"),
          slot: primaryLabel,
          slot_selection: slotSelection,
          ...(isBundleVoucher
            ? { selected_component_slots: selectedBundleSlots }
            : {}),
        }
      : null,
  );
  const isContinueDisabled =
    scheduleIncomplete || !participants.valid || participants.checking;

  const extraTimesBlock =
    extraTimeChoices.length > 0 ? (
      <div className="fx-redeem-extra-times">
                      {extraTimeChoices.map((choice) => (
                        <div className="fx-redeem-extra-time" key={choice.key}>
                          <p className="fx-redeem-extra-time__label">
                            {sprintf(__("Choose a time for %s"), choice.name)}
                            {Number(choice.quantity) > 0 && (
                              <small>{sprintf(__("Quantity: %s"), choice.quantity)}</small>
                            )}
                          </p>
                          <div className="fx-time-selector-grid">
                            {choice.slots.map((extraSlot) => {
                              const from = formatExtraTime(extraSlot.from);
                              const selected = capacityExtraTimes[choice.key] === from;
                              return (
                                <button
                                  type="button"
                                  key={`${choice.key}-${from}`}
                                  className={selected ? "fx-time-btn fx-selected" : "fx-time-btn"}
                                  aria-pressed={selected}
                                  onClick={() =>
                                    setExtraTimes((previous) => ({ ...previous, [choice.key]: from }))
                                  }
                                >
                                  {[formatExtraTime(extraSlot.from), formatExtraTime(extraSlot.to)]
                                    .filter(Boolean)
                                    .join(" – ")}
                                  {extraSlot.capacity_left != null && (
                                    <small>{sprintf(__("%s left"), extraSlot.capacity_left)}</small>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
    ) : null;

  const dateMovedNotice =
    detailMatchesDate &&
    movedFromDate &&
    movedFromDate !== moment(date).format("YYYY-MM-DD")
      ? sprintf(
          __(
            "No times are available on %1$s for everything included in this voucher, so we're showing the next available date: %2$s.",
          ),
          moment(movedFromDate).format("dddd, MMM DD"),
          moment(date).format("dddd, MMM DD"),
        )
      : "";

  const slotset = (slot) => {
    setSelectedSlot(slot);
    setExtraTimes({});
    dispatch(setSlot(slot));
  };

  useEffect(() => {
    if (!scheduleExtrasKey) return;
    const [code, requestedDate, components] = JSON.parse(scheduleExtrasKey);
    const controller = new AbortController();
    setScheduleExtras({ key: scheduleExtrasKey, choices: [], slots: [], loading: true });
    const url = axiosInstance.defaults.baseURL.replace(/\/booking\/v1\/?$/, "/bm-vouchers/v1/time-slots");
    axiosInstance
      .post(
        url,
        {
          action: "fetch_available_timeslots",
          post: { voucher: code, date: requestedDate, selected_component_slots: components },
        },
        { signal: controller.signal, bookingNonceBody: true },
      )
      .then(({ data }) => {
        const choices = data?.data?.extra_time_choices;
        const slots = data?.data?.slots;
        setScheduleExtras({
          key: scheduleExtrasKey,
          choices: Array.isArray(choices) ? choices : [],
          slots: Array.isArray(slots) ? slots : [],
          loading: false,
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Unable to load extra times.", error);
        // Let the preflight report the real problem instead of blocking Continue.
        setScheduleExtras({ key: scheduleExtrasKey, choices: [], slots: [], loading: false });
      });
    return () => controller.abort();
  }, [scheduleExtrasKey]);

  useEffect(() => {
    if (step == "datestep") {
      fetchVoucher();
    }
  }, [step, date]);

  const fetchVoucher = async () => {
    const requestId = ++voucherRequestRef.current;
    const requestedDate = moment(date).format("YYYY-MM-DD");
    dispatch(setLoading(true));
    let data;
    try {
      ({ data } = await axiosInstance(`/voucher-detail`, {
        method: "post",
        data: { voucher: voucher, date: requestedDate },
      }));
    } catch (error) {
      console.error("Unable to load voucher details.", error);
    }
    // A newer date was picked while this request was in flight.
    if (requestId !== voucherRequestRef.current) return;
    if (data && data.status == 200 && data?.data?.status == true) {
      const restoreBundleSelection =
        Array.isArray(savedBundleSlots) &&
        savedBundleSlots.length > 0 &&
        savedBundleSchedule?.components?.length > 0;
      setVoucherdetail(data.data);
      const restoredSlot =
        !restoreBundleSelection &&
        savedVoucherDetail?.date === data.data.date &&
        data.data.slots?.some((item) => getSlotLabel(item) === savedSlot)
          ? savedSlot
          : null;
      setSelectedSlot(restoredSlot);
      setBundleSlotTabs({});
      if (restoreBundleSelection) {
        setSelectedBundleSlots(savedBundleSlots);
        setBundleSchedule(savedBundleSchedule);
        setExpandedBundleIndex(savedBundleSlots.length - 1);
        dispatch(setSlot(savedBundleSlots[0]?.slot_label || null));
      } else {
        setSelectedBundleSlots([]);
        setExpandedBundleIndex(0);
        setBundleSchedule(null);
        dispatch(setSlot(restoredSlot));
        dispatch(setRedeemBundleSlots([]));
        dispatch(setRedeemBundleSchedule(null));
      }
      dispatch(setVoucherDetail(data.data));
      // Only follow the server when it moved the date (e.g. to the next available day).
      if (data.data.date && moment(data.data.date).format("YYYY-MM-DD") !== requestedDate) {
        setMovedFromDate(requestedDate);
        dispatch(setDate(data.data.date));
      }
    }
    dispatch(setLoading(false));
  };

  const getslot = async () => {
    if (isContinueDisabled || !(await participants.validate())) return;
    dispatch(setLoading(true));
    if (!date) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title: __("Please select a date"),
      });
      dispatch(setLoading(false));
      return;
    }

    if (isBundleVoucher ? !bundleSelectionComplete : !selectedSlot) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title: isBundleVoucher
          ? __("Please select a slot for every bundle component")
          : __("Please select a slot"),
      });
      dispatch(setLoading(false));
      return;
    }
    // Every redemption passes through Optional Additions, where the customer can skip or add services.
    dispatch(setRedeemBooking(false));
    dispatch(setRedeemUpsell(true));
    dispatch(setRedeemUpsellSelections([]));
    dispatch(setRedeemUpsellQuote(null));
    dispatch(setRedeemStep("upsellstep"));
    dispatch(setLoading(false));
  };

  const getBundleSlotMinutes = (slotItem) => {
    if (Number.isFinite(Number(slotItem?.start_minutes))) {
      return Number(slotItem.start_minutes);
    }
    const [hours, minutes] = String(slotItem?.from || "0:0")
      .split(":")
      .map(Number);
    return hours * 60 + minutes;
  };

  const getBundleSlotsByTab = (component, tab) => {
    const slotSource = component?.available_slots;
    if (slotSource && !Array.isArray(slotSource)) {
      if (Array.isArray(slotSource[tab])) return slotSource[tab];
      if (tab === "all") {
        return Object.values(slotSource)
          .filter(Array.isArray)
          .flat()
          .filter(
            (slotItem, index, slots) =>
              slots.findIndex(
                (candidate) =>
                  (candidate?.slot_key || candidate?.slot_label) ===
                  (slotItem?.slot_key || slotItem?.slot_label),
              ) === index,
          );
      }
    }

    const availableSlots = Array.isArray(slotSource) ? slotSource : [];
    if (tab === "all") return availableSlots;

    return availableSlots.filter((slotItem) => {
      const startMinutes = getBundleSlotMinutes(slotItem);
      return tab === "morning" ? startMinutes < 720 : startMinutes >= 720;
    });
  };

  const getDefaultBundleTab = (component) =>
    getBundleSlotsByTab(component, "morning").length > 0
      ? "morning"
      : getBundleSlotsByTab(component, "afternoon").length > 0
        ? "afternoon"
        : "all";

  const getBundleScheduleFromResponse = (responseData) => {
    const candidates = [
      responseData?.bundle_slots,
      responseData?.data?.bundle_slots,
      responseData?.bundle_time_slots,
      responseData?.data?.bundle_time_slots,
      responseData?.slots?.bundle_time_slots,
      responseData?.data?.slots?.bundle_time_slots,
      responseData?.data,
      responseData,
    ];

    return (
      candidates.find(
        (candidate) => candidate && Array.isArray(candidate.components),
      ) || null
    );
  };

  const selectBundleSlot = async (component, componentIndex, slotItem) => {
    if (componentIndex > selectedBundleSlots.length || bundleScheduleLoading) {
      return;
    }

    const slotLabel = slotItem?.label || slotItem?.slot_label || "";
    const selectedComponentSlot = {
      bundle_id: component?.bundle_id,
      bundle_item_id: component?.bundle_item_id,
      service_id: component?.component_service_id ?? component?.service_id,
      component_position:
        Number(component?.component_position) || componentIndex + 1,
      slot_key: slotItem?.slot_key,
      slot_label: slotLabel,
      from: slotItem?.from,
      to: slotItem?.to,
    };
    const nextSelections = [
      ...selectedBundleSlots.slice(0, componentIndex),
      selectedComponentSlot,
    ];
    setExtraTimes({});

    setBundleScheduleLoading(true);
    dispatch(setLoading(true));
    try {
      const { data: responseData } = await axiosInstance.post(
        "/bundle-component-schedule",
        {
          service_id: bundleProduct?.service_id,
          bundle_id:
            component?.bundle_id ??
            bundleProduct?.bundle_components?.[0]?.bundle_id,
          date: moment(date).format("YYYY-MM-DD"),
          total_service_booking: Number(bundleProduct?.quantity) || 1,
          time_slot: slotLabel,
          selected_component_slots: nextSelections,
        },
      );
      const nextSchedule = getBundleScheduleFromResponse(responseData);
      if (!nextSchedule) {
        throw new Error(
          responseData?.message ||
            __("Unable to load the next bundle component"),
        );
      }

      const responseSelections =
        Array.isArray(nextSchedule.selected_component_slots) &&
        nextSchedule.selected_component_slots.length > 0
          ? nextSchedule.selected_component_slots
          : nextSelections;
      const nextComponents = nextSchedule.components.map((nextComponent) => {
        const previousComponent = bundleComponents.find(
          (currentComponent) =>
            Number(currentComponent?.component_position) ===
            Number(nextComponent?.component_position),
        );
        return nextComponent?.state === "selected" && previousComponent
          ? {
              ...nextComponent,
              available_slots: previousComponent.available_slots,
            }
          : nextComponent;
      });

      const hydratedSchedule = {
        ...nextSchedule,
        components: nextComponents,
      };
      setBundleSchedule(hydratedSchedule);
      setSelectedBundleSlots(responseSelections);
      dispatch(setRedeemBundleSchedule(hydratedSchedule));
      dispatch(setRedeemBundleSlots(responseSelections));
      dispatch(setSlot(responseSelections[0]?.slot_label || null));
      setExpandedBundleIndex(
        responseSelections.length < nextComponents.length
          ? responseSelections.length
          : -1,
      );
    } catch (error) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        title:
          error?.response?.data?.message ||
          error?.message ||
          __("Unable to load the next bundle component"),
      });
    } finally {
      setBundleScheduleLoading(false);
      dispatch(setLoading(false));
    }
  };

  return (
    <div
      className="fx-tabcontent fx-gift-date-box"
      style={{ display: step === "datestep" ? "block" : "none" }}
    >
      <div className="redemption-Voucher-services-box">
        <div className="fx-booking-container">
          <div className="fx-content-body">
            {isPhoneOnlyRedemption(voucherdetail) ? (
              <RedeemByPhone
                detail={voucherdetail}
                onBack={() => dispatch(setRedeemStep("codestep"))}
                onSelectDate={(value) => {
                  setSelectedSlot(null);
                  dispatch(setSlot(null));
                  dispatch(setDate(value));
                }}
              />
            ) : (
            <>
            <div className="fx-redeem-slot-heading">
              {props.stepsVisibility?.step_2_title_visible == "true" && (
                <h1 className="fx-all-main-heading">
                  {props.stepTitles?.step_2_title || __("Select Date & Time")}{" "}
                </h1>
              )}
              <p>{__("Choose when you’d like to use this voucher.")}</p>
            </div>

            <div
              className={`fx-redeem-date-layout${participants.visible ? " fx-has-participants" : ""}`}
            >
              <div className="fx-redeem-date-main">
                {services.length > 0 && (
                  <section className="fx-section-group">
                    <h2 className="fx-section-title">
                      {services.length === 1
                        ? __("Included service")
                        : __("Included services")}
                    </h2>
                    {services.map((product, index) => (
                      <RedeemItemCard
                        key={product.service_id || index}
                        product={product}
                        description={product.service_desc}
                      />
                    ))}
                  </section>
                )}
                <section className="fx-scheduling-panel">
                  <div className="fx-date-picker-group">
                    <label className="fx-label" htmlFor="redeem-slot-date">
                      {__("Date")}
                    </label>
                    <div className="fx-input-with-icon">
                      <Calendar
                        inputId="redeem-slot-date"
                        value={
                          date && moment(date).isValid()
                            ? moment(date).toDate()
                            : null
                        }
                        onChange={(e) => {
                          setSelectedSlot(null);
                          setExtraTimes({});
                          setMovedFromDate(null);
                          setSelectedBundleSlots([]);
                          setExpandedBundleIndex(0);
                          setBundleSchedule(null);
                          dispatch(setSlot(null));
                          dispatch(setRedeemBundleSlots([]));
                          dispatch(setRedeemBundleSchedule(null));
                          dispatch(
                            setDate(
                              e.value ? moment(e.value).format("YYYY-MM-DD") : "",
                            ),
                          );
                        }}
                        className="fx-datepicker"
                        minDate={new Date()}
                        ref={calendarRef}
                        onClick={() => {
                          calendarRef.current?.show();
                        }}
                        locale="en-monday"
                        dateFormat="dd/mm/yy"
                        footerTemplate={() =>
                          dateMovedNotice ? (
                            <div className="fx-redeem-date-moved fx-redeem-date-moved--calendar">
                              <Info size={14} aria-hidden="true" />
                              <span>{dateMovedNotice}</span>
                            </div>
                          ) : null
                        }
                      />
                      <span className="fx-icon" aria-hidden="true">
                        <CalendarDays size={18} />
                      </span>
                    </div>
                  </div>

                  {dateMovedNotice && (
                    <div className="fx-redeem-date-moved" role="status">
                      <Info size={16} aria-hidden="true" />
                      <span>{dateMovedNotice}</span>
                    </div>
                  )}

                  {!isBundleVoucher && detailMatchesDate && voucherdetail?.slots?.length > 0 && (
                    <p className="fx-availability-note">
                      {withElement(
                        __("Available times for %s"),
                        <strong>
                          {moment(voucherdetail?.date).format("dddd, MMM DD")}
                        </strong>,
                      )}
                    </p>
                  )}

                  {!isBundleVoucher && detailMatchesDate && (
                    <div className="fx-time-selector-grid">
                      {voucherdetail?.slots?.length == 0 && (
                        <div>{__("No slots available for the selected date.")}</div>
                      )}
                      {voucherdetail?.slots?.map((slot, index) => {
                        const slotLabel = getSlotLabel(slot);

                        if (!slotLabel) return null;

                        return (
                          <div
                            key={slot?.slot_id ?? slotLabel ?? index}
                            className={
                              slotLabel === selectedSlot
                                ? "fx-time-btn fx-selected"
                                : "fx-time-btn"
                            }
                            onClick={() => slotset(slotLabel)}
                          >
                            {slotLabel}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!isBundleVoucher && detailMatchesDate && selectedSlot && extraTimesBlock}

                  {isBundleVoucher && (
                    <div className="fx-slot-bundle-modal-box fx-redeem-bundle-slots">
                      <div className="fx-booking-modal-header">
                        <div className="fx-bundle-modal-heading">
                          <h2 className="fx-booking-modal-title">
                            {__("Bundle slots")}
                          </h2>
                          <p>{__("Pick slots for each package component in order.")}</p>
                        </div>
                        <span className="fx-bundle-progress">
                          {sprintf(
                            __("%1$s of %2$s selected"),
                            selectedBundleSlots.length,
                            bundleComponents.length,
                          )}
                        </span>
                      </div>

                      <div className="fx-booking-modal-content">
                        <div className="fx-service-slots-details">
                          {bundleComponents.map((component, componentIndex) => {
                            const position =
                              Number(component?.component_position) ||
                              componentIndex + 1;
                            const selectedComponentSlot =
                              selectedBundleSlots[componentIndex];
                            const isWaiting =
                              componentIndex > selectedBundleSlots.length;
                            const isSelected = Boolean(selectedComponentSlot);
                            const isExpanded =
                              !isWaiting &&
                              expandedBundleIndex === componentIndex;
                            const activeTab =
                              bundleSlotTabs[position] ||
                              getDefaultBundleTab(component);
                            const componentSlots = getBundleSlotsByTab(
                              component,
                              activeTab,
                            );
                            const voucherComponent =
                              bundleProduct?.bundle_components?.find(
                                (voucherBundleComponent) =>
                                  Number(
                                    voucherBundleComponent?.component_position,
                                  ) === position,
                              );
                            const componentQuantity =
                              Number(voucherComponent?.quantity_consumed) ||
                              (Number(
                                voucherComponent?.component_quantity_per_bundle ??
                                  voucherComponent?.quantity ??
                                  component?.component_quantity_per_bundle ??
                                  component?.quantity,
                              ) || 1) *
                                (Number(bundleProduct?.quantity) || 1) ||
                              1;

                            return (
                              <div
                                className={`fx-massage-card${isExpanded ? " fx-expanded" : ""}${isWaiting ? " fx-waiting" : ""}${isSelected ? " fx-component-selected" : ""}`}
                                key={
                                  component?.bundle_item_id || componentIndex
                                }
                              >
                                <div
                                  className="fx-massage-card-header"
                                  onClick={() => {
                                    if (!isWaiting) {
                                      setExpandedBundleIndex(
                                        isExpanded ? -1 : componentIndex,
                                      );
                                    }
                                  }}
                                >
                                  <div className="fx-massage-card-info">
                                    <div className="fx-component-label-row">
                                      <span>{sprintf(__("Component %s"), position)}</span>
                                      <span
                                        className={`fx-component-status fx-status-${isSelected ? "selected" : isWaiting ? "waiting" : "active"}`}
                                      >
                                        {" "}
                                        {isSelected
                                          ? __("Selected")
                                          : isWaiting
                                            ? __("Waiting")
                                            : __("Choose now")}
                                      </span>
                                    </div>
                                    <div className="fx-bundle-component-title-row">
                                      <h3 className="fx-massage-title">
                                        {component?.service_name}
                                      </h3>
                                      <p className="fx-massage-description">
                                        {sprintf(
                                          __("Quantity: %s"),
                                          componentQuantity,
                                        )}
                                      </p>
                                    </div>
                                  </div>
                                  {!isWaiting && (
                                    <span className="fx-massage-accordion-icon"></span>
                                  )}
                                </div>

                                {isWaiting && (
                                  <p className="fx-component-waiting-message">
                                    {sprintf(
                                      __(
                                        "Choose slot after completing Component %s",
                                      ),
                                      componentIndex,
                                    )}
                                  </p>
                                )}

                                {isExpanded && (
                                  <div className="fx-massage-card-content">
                                    <div className="fx-bundle-slot-tabs">
                                      {[
                                        ["morning", __("Morning")],
                                        ["afternoon", __("Afternoon")],
                                        ["all", __("All day")],
                                      ].map(([tabKey, tabLabel]) => (
                                        <button
                                          className={
                                            activeTab === tabKey
                                              ? "fx-active"
                                              : ""
                                          }
                                          key={tabKey}
                                          type="button"
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            setBundleSlotTabs(
                                              (previousTabs) => ({
                                                ...previousTabs,
                                                [position]: tabKey,
                                              }),
                                            );
                                          }}
                                        >
                                          {tabLabel}
                                        </button>
                                      ))}
                                    </div>

                                    {componentSlots.length > 0 ? (
                                      <div className="fx-time-slots">
                                        {componentSlots.map(
                                          (slotItem, slotIndex) => {
                                            const selectedSlotKey =
                                              selectedComponentSlot?.slot_key;
                                            const availableSlotKey =
                                              slotItem?.slot_key;
                                            const availableSlotLabel =
                                              slotItem?.label ||
                                              slotItem?.slot_label;
                                            const isSlotSelected = Boolean(
                                              (selectedSlotKey != null &&
                                                availableSlotKey != null &&
                                                String(selectedSlotKey) ===
                                                  String(availableSlotKey)) ||
                                              (selectedComponentSlot?.slot_label &&
                                                selectedComponentSlot.slot_label ===
                                                  availableSlotLabel),
                                            );
                                            return (
                                              <button
                                                className={`fx-time-slot${isSlotSelected ? " fx-selected" : ""}`}
                                                disabled={bundleScheduleLoading}
                                                key={`${slotItem?.slot_key || slotItem?.label}-${slotIndex}`}
                                                type="button"
                                                onClick={() =>
                                                  selectBundleSlot(
                                                    component,
                                                    componentIndex,
                                                    slotItem,
                                                  )
                                                }
                                              >
                                                <span className="fx-slot-time">
                                                  {isSlotSelected && (
                                                    <i
                                                      className="pi pi-check"
                                                      aria-hidden="true"
                                                    ></i>
                                                  )}
                                                  <span>
                                                    {slotItem?.label ||
                                                      slotItem?.slot_label}
                                                  </span>
                                                </span>
                                                <small>
                                                  {sprintf(
                                                    __("%s left"),
                                                    slotItem?.capacity_left,
                                                  )}
                                                </small>
                                              </button>
                                            );
                                          },
                                        )}
                                      </div>
                                    ) : (
                                      <p className="fx-no-bundle-slots">
                                        {activeTab === "morning"
                                          ? __("No morning slots available")
                                          : activeTab === "afternoon"
                                            ? __("No afternoon slots available")
                                            : __("No all slots available")}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {bundleSelectionComplete && extraTimesBlock}
                        <p
                          className={`fx-bundle-selection-message${bundleSelectionComplete ? " fx-complete" : ""}`}
                        >
                          {bundleSelectionComplete
                            ? __("All component slots are selected.")
                            : __("Choose every bundle component slot.")}
                        </p>
                      </div>
                    </div>
                  )}
                </section>
                {extras.length > 0 && (
                  <section className="fx-section-group">
                    <h2 className="fx-section-title">
                      {extras.length === 1 ? __("Extra") : __("Extras")}
                    </h2>
                    {extras.map((product, index) => (
                      <RedeemItemCard
                        key={product.id || index}
                        product={product}
                        description={product.service_desc}
                      />
                    ))}
                  </section>
                )}
              </div>
              {participants.visible && (
                <aside className="fx-redeem-date-aside">
                  {/* Same height as the "Included service" label, so both boxes start on one line */}
                  {services.length > 0 && (
                    <span
                      className="fx-section-title fx-redeem-date-aside-spacer"
                      aria-hidden="true"
                    >
                      &nbsp;
                    </span>
                  )}
                  <RedeemParticipants selection={participants} />
                </aside>
              )}
            </div>

            <div className="fx-footer-actions">
              <button
                type="button"
                className="fx-btn-back"
                onClick={() => dispatch(setRedeemStep("codestep"))}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                {__("Back")}
              </button>
              <div className="fx-footer-primary-actions">
                <button
                  type="button"
                  className={`btn-primary btn-primary-countinu ${isContinueDisabled ? "fx-btn-disable" : ""}`}
                  onClick={() => {
                    if (!isContinueDisabled) {
                      getslot();
                    }
                  }}
                  disabled={isContinueDisabled}
                >
                  {__("Continue")}
                </button>
              </div>
            </div>
            </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
