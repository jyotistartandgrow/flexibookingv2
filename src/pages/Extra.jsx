import { useState, useEffect, useRef } from "react";
import { useSelector, useDispatch, useStore } from "react-redux";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import { Carousel } from "primereact/carousel";
import axiosInstance, { cachedGet, isCached } from "../Utils/Interceptor";
import moment from "moment";
import {
  decodeHtml,
  formatExtrasTimeSlot,
  toPlainText,
} from "../Utils/Functions";
import extra from "../assets/extra1.jpg";

import {
  setExtracapacity,
  setExtra,
  setBookingkey,
  setHasExtras,
  setEditingExtras,
} from "../store/step3Slice";
import { setStep, setLoading } from "../store/step1Slice";
import { setCart } from "../store/step2Slice";
import Swal from "sweetalert2";
import useDeviceType from "../Utils/useDeviceType";
import { __ } from "../i18n";
import SelectedExtrasDialog from "../components/SelectedExtrasDialog";
import {
  extraParentId,
  extraTimeKey,
  extraType,
  needsExtraTime,
  parentStart,
} from "../Utils/extraTimes";

// Use the extra's own image from /extras when the API sends one; otherwise
// (or if that URL fails to load) fall back to the default extra image.
// Quantities are keyed by type + id: extras of different types can share an
// id (e.g. global extra 5 and add-on service 5), and keying by id alone made
// them one entry, so only one of them was booked.
const extraKey = (item) => `${extraType(item)}:${item?.id}`;

const getExtraImage = (product) =>
  typeof product?.extra_image === "string" && product.extra_image.trim()
    ? product.extra_image.trim()
    : extra;
const fallbackToDefaultExtraImage = (event) => {
  const img = event.currentTarget;
  // Swap only once, so a failing default image can't loop.
  if (img.dataset.fallback) return;
  img.dataset.fallback = "true";
  img.src = extra;
};

function ExtraProductTitle({ product }) {
  const typeLabel = String(product.type_label ?? "").trim();

  return (
    <>
    {typeLabel && (
        <span className="fx-extra-type-badge" title={typeLabel}>
           Standalone add-on service
        </span>
      )}
      <h4 className="fx-extra-product-title">
        <span
          title={[product.extra_name, product.owner_label]
            .filter(Boolean)
            .join(" ")}
        >
          {product.extra_name} {product.owner_label}
        </span>
        
      </h4>
    </>
  );
}

// Bundle lines carry the participants chosen for each component (keyed
// "serviceId|HH:mm"); the server needs them with the same capacity line key.
const bundleGuestFields = (gift, line) =>
  !gift && line && Object.keys(line.capacity_component_guests || {}).length > 0
    ? {
        capacity_line_key: line.line_key,
        capacity_component_guests: line.capacity_component_guests,
      }
    : {};

export default function Extra(props) {
  const dispatch = useDispatch();
  const store = useStore();
  const isDesktop = useDeviceType();
  const desktopCarouselRef = useRef(null);

  const scrollDesktop = (dir) => {
    const el = desktopCarouselRef.current;
    if (!el) return;
    const itemWidth =
      el.querySelector(".fx-desktop-swipe-item")?.offsetWidth || 0;
    const gap = 16;
    el.scrollBy({
      left: dir === "next" ? itemWidth + gap : -(itemWidth + gap),
      behavior: "smooth",
    });
  };

  const date = useSelector((state) => state.step1.date);
  const step = useSelector((state) => state.step1.step);
  const service = useSelector((state) => state.step2.service);
  const capacity = useSelector((state) => state.step2.capacity);
  const slot = useSelector((state) => state.step2.slot);
  const cart = useSelector((state) => state.step2.cart);
  // Key of the booking already added to the cart (and maybe held by the
  // payment step), which a new /addtocart replaces.
  const bookingKey = useSelector((state) => state.step3.bookingkey);
  // Latest cart for the extras-step setup effect, which must not re-run when
  // the cart's prices change (that reset every quantity to 0 mid-step).
  const cartRef = useRef(cart);
  cartRef.current = cart;

  const gift = useSelector((state) => state.step1.gift);
  const openDatePurchase = useSelector((state) => state.step1.opendatepurchase);

  const [products, setProductsArr] = useState([]);
  const [isVisible, setIsVisible] = useState("grid");
  const [quantities, setQuantities] = useState({});
  // Chosen start ("HH:mm") of each timed extra, by extraTimeKey. Restored
  // from the order summary when the visitor comes back to this step.
  const [extraTimes, setExtraTimes] = useState({});
  const [showTimesDialog, setShowTimesDialog] = useState(false);
  // Date flow: clicking a box selects the extra (quantity 1), or unselects
  // it; quantity and slot are then chosen in the Selected Extras popup.
  // Gift cards keep the +/- buttons and are never marked active.
  const isExtraActive = (product) =>
    !gift && Number(quantities[extraKey(product)]) > 0;
  // Shows the card's selection. Clicking it selects or clears the card
  // through the card's own click; the card is the control screen readers use
  // (aria-pressed), so the checkbox is hidden from them. Gifts use quantities.
  const renderExtraCheckbox = (product) =>
    gift ? null : (
      <input
        type="checkbox"
        className="fx-extra-checkbox"
        checked={isExtraActive(product)}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
      />
    );
  const onExtraBoxClick = (product) => {
    if (gift) return;
    const key = extraKey(product);
    if (Number(quantities[key]) > 0) {
      setExtraTime(product, null);
      setQuantities((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
      return;
    }
    if (!(Number(product.cap_left) > 0) || isPoolFull(product)) return;
    setQuantities((previous) => ({ ...previous, [key]: 1 }));
  };
  const [hideCapLeft, setHideCapLeft] = useState(false);

  // An extra deleted from the order summary while this page is open (the step
  // doesn't change, so the list isn't reloaded): drop it from the chosen
  // quantities too, so its card goes back to 0. Other unsaved choices stay.
  const cartExtraIds = (Array.isArray(cart?.extra) ? cart.extra : [])
    .filter((item) => item?.id !== undefined && item?.id !== null)
    .map(extraKey)
    .sort()
    .join(",");
  const prevCartExtraIdsRef = useRef(cartExtraIds);
  useEffect(() => {
    const previous = prevCartExtraIdsRef.current
      ? prevCartExtraIdsRef.current.split(",")
      : [];
    prevCartExtraIdsRef.current = cartExtraIds;
    const current = new Set(cartExtraIds ? cartExtraIds.split(",") : []);
    const removed = previous.filter((id) => !current.has(id));
    if (!removed.length) return;
    setQuantities((prev) => {
      const next = { ...prev };
      removed.forEach((id) => delete next[id]);
      return next;
    });
  }, [cartExtraIds]);
  const [skeloading, setLoadingske] = useState(true);

  const selectedServiceOptionId = cart?.service_option
    ? Number(cart.service_option)
    : 0;
  const selectedServiceOptionDetails = cart?.service_option_details;
  const selectedBundleId = Number(cart.service?.[0]?.bundle_id) || 0;
  const selectedVirtualServiceId =
    Number(cart.service?.[0]?.virtual_service_id) || 0;
  const selectedService = cart.service?.find(
    (item) => String(item.id) === String(service),
  );
  const selectedComponentSlot = selectedService?.selected_component_slots?.find(
    (component) => String(component.service_id) === String(service),
  );
  const extrasTimeSlot = gift
    ? ""
    : formatExtrasTimeSlot(
        selectedComponentSlot || slot || selectedService?.slot,
      );
  const totalServiceBooking =
    selectedBundleId > 0
      ? Number(cart.service?.[0]?.bundle_quantity) || Number(capacity) || 1
      : capacity;

  const toggleDiv = (type) => {
    setIsVisible(type);
  };

  // /settings: show_grid_list_button false → always default_view_type, no
  // view buttons, and the automatic rule below is skipped.
  const viewSettings = useSelector((state) => state.step1.viewSettings);
  // On mobile a "grid" default is shown as list.
  const settingsViewType =
    viewSettings && viewSettings.showGridListButton === false
      ? viewSettings.defaultViewType
      : null;
  const fixedViewType =
    settingsViewType === "grid" && !isDesktop ? "list" : settingsViewType;

  useEffect(() => {
    if (fixedViewType) {
      setIsVisible(fixedViewType);
      return;
    }
    if (isDesktop) {
      if (products.length === 1) setIsVisible("list");
      else if (products.length <= 8) setIsVisible("grid");
      else if (products.length <= 12) setIsVisible("slider");
      else setIsVisible("list");
    } else {
      if (products.length <= 2) setIsVisible("grid");
      else if (products.length <= 5) setIsVisible("slider");
      else setIsVisible("list");
    }
  }, [products, isDesktop, fixedViewType]);

  useEffect(() => {
    if (isVisible !== "slider" || !isDesktop) return;
    const interval = setInterval(() => {
      const el = desktopCarouselRef.current;
      if (!el) return;
      const itemWidth =
        el.querySelector(".fx-desktop-swipe-item")?.offsetWidth || 0;
      const gap = 16;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (el.scrollLeft >= maxScroll - 1) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollBy({ left: itemWidth + gap, behavior: "smooth" });
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [isVisible, isDesktop, products]);

  useEffect(() => {
    if (step !== "extrastep") return;
    const cart = cartRef.current;
    // Start with the extras already in this booking's order summary, so going
    // back (step bar, Services → Continue, or edit in the summary) shows the
    // right quantities. cart.extra only ever holds the current booking's
    // extras: it is cleared when a service is (re)priced, the date changes or
    // Skip is used, so an older selection can't reappear.
    if (store.getState().step3.editingExtras) {
      dispatch(setEditingExtras(false));
    }
    const bookedQuantities = {};
    const bookedTimes = {};
    (Array.isArray(cart.extra) ? cart.extra : []).forEach((item) => {
      const quantity = Number(item?.capacity) || 0;
      if (item?.id && quantity > 0) bookedQuantities[extraKey(item)] = quantity;
      if (item?.extra_time_key && item?.extra_time) {
        bookedTimes[item.extra_time_key] = item.extra_time;
      }
    });
    setQuantities({});
    setExtraTimes(bookedTimes);
    setShowTimesDialog(false);
    if (date && service) {
      const extrasUrl = `/extras?date=${moment(date).format(
        "YYYY-MM-DD",
      )}&service_id=${service}&all=${gift ? true : false}&bundle_id=${selectedBundleId}&time_slot=${encodeURIComponent(extrasTimeSlot)}&selected_virtual_service_id=${selectedVirtualServiceId}`;
      // Cached extras (e.g. editing them from checkout): no skeleton flash.
      if (!isCached(extrasUrl)) setLoadingske(true);
      const showExtraError = (title) =>
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          title,
        });
      (async () => {
        try {
          const { data } = await cachedGet(extrasUrl);
          if (data && data.status == 200) {
            const extraList = Array.isArray(data.data)
              ? data.data
              : Array.isArray(data?.data?.extras)
                ? data.data.extras
                : [];
            dispatch(setHasExtras(extraList.length > 0));
            setHideCapLeft(Boolean(data?.ui?.hidden_cap_left_text));

            setProductsArr(
              extraList.map((product) => ({
                ...product,
                extra_type: String(product.extra_type ?? "").trim() || "local",
              })),
            );
            // Keep only booked extras still offered for this date/slot.
            const offered = new Set(extraList.map(extraKey));
            setQuantities(
              Object.fromEntries(
                Object.entries(bookedQuantities).filter(([id]) =>
                  offered.has(id),
                ),
              ),
            );

            if (extraList.length == 0) {
              const addToCartRes = await axiosInstance.post(`/addtocart`, {
                ...(!gift && cart.service?.[0]?.participant_guests?.length > 0
                  ? {
                      capacity_line_key: cart.service[0].line_key,
                      capacity_guests: cart.service[0].participant_guests,
                    }
                  : {}),
                ...bundleGuestFields(gift, cart.service?.[0]),
                ...(!gift && store.getState().step3.bookingkey
                  ? {
                      previous_booking_key: store.getState().step3.bookingkey,
                    }
                  : {}),
                service_id: service,
                date: moment(date).format("YYYY-MM-DD"),
                total_service_booking: totalServiceBooking,
                time_slot: slot,
                extra_svc_ids: null,
                extra_types: null,
                no_of_persons: 0,
                gift,
                ...(openDatePurchase
                  ? { is_open_date_purchase: true, purchase_kind: "open_date" }
                  : {}),
                selected_bundle_id: selectedBundleId,
                selected_virtual_service_id: selectedVirtualServiceId || null,
                selected_component_slots:
                  cart.service?.[0]?.selected_component_slots || [],
                option_value_ids:
                  selectedServiceOptionId > 0 ? selectedServiceOptionId : null,
              });
              if (
                addToCartRes?.data &&
                addToCartRes.data.status == 200 &&
                addToCartRes.data.data.booking_string
              ) {
                dispatch(setExtracapacity(0));
                dispatch(setExtra(null));
                dispatch(setBookingkey(addToCartRes.data.data.booking_string));
                dispatch(
                  setStep(
                    gift && !openDatePurchase
                      ? "customizestep"
                      : "checkoutstep",
                  ),
                );
                dispatch(setLoading(false));
              } else {
                showExtraError(
                  addToCartRes?.data?.message ??
                    __("There is some error , please try again"),
                );
              }
            }
          } else {
            showExtraError(data?.message || __("Unable to load extras"));
          }
        } catch (error) {
          console.error("Unable to load extras.", error);
          showExtraError(
            error?.data?.message ||
              __("Unable to load extras, please try again"),
          );
        } finally {
          setLoadingske(false);
          dispatch(setLoading(false));
        }
      })();
    }
  }, [
    date,
    service,
    capacity,
    slot,
    gift,
    openDatePurchase,
    step,
    selectedServiceOptionId,
    selectedBundleId,
    selectedVirtualServiceId,
    totalServiceBooking,
    extrasTimeSlot,
    dispatch,
    store,
  ]);

  // Template for each carousel item
  const productTemplate = (product, pp) => {
    if ((!gift && product.cap_left > 0) || gift) {
      return (
        <div
          className="fx-extrabox"
          key={pp}
          onClick={() => onExtraBoxClick(product)}
          role={gift ? undefined : "button"}
          tabIndex={gift ? undefined : 0}
          aria-pressed={gift ? undefined : isExtraActive(product)}
          onKeyDown={(e) => {
            if (!gift && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              onExtraBoxClick(product);
            }
          }}
        >
          <div className="fx-extrapicbox">
            <img
              src={getExtraImage(product)}
              alt={product.extra_name}
              onError={fallbackToDefaultExtraImage}
            />
            {/* <p className="fx-extrapicpriceboxright">
              {decodeHtml(product.price)}
            </p> */}
          </div>
          <div
            className={`fx-extracontentbox${isExtraActive(product) ? " fx-active-extracontentbox" : ""}`}
          >
            <ExtraProductTitle product={product} />
           
            {/* Always render the description slot so cards keep the same layout. */}
            <p>{decodeHtml(product.extra_desc?.trim() || "")}</p>

            <div className="fx-common">
              <p className="fx-extrapicpriceboxright">
                {decodeHtml(product.price)}
              </p>
             {renderExtraCheckbox(product)}
              {gift && (
                <div className="fx-quantitybox">
                  <button
                    type="button"
                    className="decrement"
                    onClick={() =>
                      slotbook(extraKey(product), "minus", product.cap_left)
                    }
                  >
                    -
                  </button>
                  <input
                    type="number"
                    value={quantities[extraKey(product)] || 0}
                    defaultValue={0}
                    min={0}
                    readOnly
                  />
                  <button
                    type="button"
                    className="increment"
                    disabled={isAddDisabled(product)}
                    onClick={() =>
                      slotbook(extraKey(product), "add", product.cap_left)
                    }
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }
  };

  // Extras backed by services in the same resource pool share its places
  // (e.g. all massages: 1 place per slot), sent by /extras as resource_pools.
  // A pool's places left = the lowest any of its extras reports; once the
  // selected extras fill it, + is disabled on the others in that pool.
  // Gift purchases book no slot yet: the voucher is redeemed into one slot
  // later, so the limit is the pool's places per slot (total_capacity).
  const poolPlaces = (pool) => {
    if (!gift) return Math.max(0, Number(pool.capacity_left) || 0);
    const total = Number(pool.total_capacity);
    // Older API without total_capacity: don't limit gifts.
    return Number.isFinite(total) && total > 0 ? total : Infinity;
  };
  const poolLimits = {};
  products.forEach((product) =>
    (Array.isArray(product.resource_pools)
      ? product.resource_pools
      : []
    ).forEach((pool) => {
      const key = String(pool.id);
      const left = poolPlaces(pool);
      poolLimits[key] =
        key in poolLimits ? Math.min(poolLimits[key], left) : left;
    }),
  );
  const poolUsed = {};
  products.forEach((product) => {
    const quantity = Number(quantities[extraKey(product)]) || 0;
    if (!quantity) return;
    (Array.isArray(product.resource_pools)
      ? product.resource_pools
      : []
    ).forEach((pool) => {
      const key = String(pool.id);
      poolUsed[key] =
        (poolUsed[key] || 0) + quantity * (Number(pool.consumption) || 1);
    });
  });
  const isPoolFull = (product) =>
    (Array.isArray(product?.resource_pools) ? product.resource_pools : []).some(
      (pool) =>
        (poolUsed[String(pool.id)] || 0) + (Number(pool.consumption) || 1) >
        (poolLimits[String(pool.id)] ?? Infinity),
    );

  // id: the extra's extraKey (type + id).
  // Gift purchases: the quantities the gift checkout accepts for an extra
  // (/extras gift_quantity_options, e.g. [1] for a shared extra with a
  // concurrent capacity of 1). null when the API doesn't send them.
  const giftQuantities = (product) =>
    gift && Array.isArray(product?.gift_quantity_options)
      ? product.gift_quantity_options
          .map(Number)
          .filter((value) => value > 0)
          .sort((a, b) => a - b)
      : null;
  const nextGiftQuantity = (product, current) =>
    giftQuantities(product)?.find((value) => value > current);
  const isAddDisabled = (product) =>
    isPoolFull(product) ||
    (giftQuantities(product) !== null &&
      nextGiftQuantity(product, Number(quantities[extraKey(product)]) || 0) ===
        undefined);

  const slotbook = (id, type, capacity_left) => {
    const currentCount = quantities[id] || 0;
    const product = products.find((item) => extraKey(item) === id);
    const allowed = giftQuantities(product);
    if (type === "add") {
      if (isPoolFull(product)) return;
      if (allowed) {
        const next = nextGiftQuantity(product, currentCount);
        if (next === undefined) {
          Swal.fire({
            toast: true,
            position: "top-end",
            showConfirmButton: false,
            timer: 3000,
            icon: "warning",
            title: __("Maximum capacity reached"),
          });
          return;
        }
        setQuantities((prev) => ({ ...prev, [id]: next }));
        return;
      }
      if (!gift && currentCount >= capacity_left) {
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "warning",
          title: __("Maximum capacity reached"),
        });
        return;
      }
      setQuantities((prev) => ({ ...prev, [id]: currentCount + 1 }));
    } else if (type === "minus") {
      // Gifts step down through the allowed quantities, then to 0.
      const newCount = allowed
        ? ([...allowed].reverse().find((value) => value < currentCount) ?? 0)
        : currentCount - 1;
      if (newCount > 0) {
        setQuantities((prev) => ({ ...prev, [id]: newCount }));
      } else if (newCount === 0) {
        setQuantities((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    }
  };

  // Prices the booking with the given extras ([] = none) and puts them in the
  // order summary. Returns the extras as the comma lists /addtocart takes.
  const getExtraParams = (selectedExtras) => ({
    extraIdStr: selectedExtras.map((item) => item.id).join(","),
    capacityStr: selectedExtras.map((item) => item.quantity).join(","),
    extraTypeStr: selectedExtras
      .map((item) => item.product?.extra_type || "local")
      .join(","),
  });

  // /price-format for the booking with these extras. Only a fallback: /addtocart
  // returns the booking's price itself (data.pricing); an older API without it
  // is priced here after /addtocart accepted the extras.
  const fetchExtrasPrice = async (selectedExtras) => {
    const { extraIdStr, capacityStr, extraTypeStr } =
      getExtraParams(selectedExtras);
    const capacityArr = capacityStr ? capacityStr.split(",") : [];
    const selectedComponentSlots =
      cart.service?.[0]?.selected_component_slots || [];
    const encodedComponentSlots = encodeURIComponent(
      JSON.stringify(selectedComponentSlots),
    );

    const { data } = await axiosInstance(
      `/price-format?service_id=${cart.service[0].id}&capacity=${
        cart.service[0].capacity
      }&date=${moment(date).format(
        "YYYY-MM-DD",
      )}&extra_id=${extraIdStr}&extra_capacity=${capacityArr.join(",")}&extra_types=${encodeURIComponent(extraTypeStr)}&bundle_id=${selectedBundleId}&service_option_id=${selectedServiceOptionId > 0 ? selectedServiceOptionId : null}&selected_component_slots=${encodedComponentSlots}&selected_virtual_service_id=${selectedVirtualServiceId}&gift=${gift ? true : false}`,
      {
        method: "get",
      },
    );
    return data;
  };

  // timeLabels: { extraTimeKey: "13:00 - 13:30" } for the timed extras.
  const applyExtrasPrice = (selectedExtras, data, timeLabels = {}) => {
    // /addtocart pricing lists each extra with its line total; match by id and
    // type. /price-format only has extra_total, in the order they were sent.
    const pricedExtras = Array.isArray(data?.data?.extras)
      ? data.data.extras
      : [];
    const extraArr = selectedExtras.map(({ id, product, quantity }, key) => {
      const type = extraType(product);
      const priced = pricedExtras.find(
        (item) =>
          String(item?.id) === String(id) &&
          (item?.extra_type || "local") === type,
      );
      const timeKey = extraTimeKey(product, service);
      const time = !gift && extraTimes[timeKey] ? extraTimes[timeKey] : "";
      return {
        id: parseInt(id),
        name: product?.extra_name,
        price: product?.price,
        total: priced ? priced.total : data?.data?.price,
        total_formatted: priced
          ? priced.total_formatted
          : data?.data?.extra_total?.[key],
        // Shown under the extra in the order summary.
        slot: time ? timeLabels[timeKey] || time : "",
        capacity: quantity,
        extra_type: type,
        extra_parent_service_id: extraParentId(product, service),
        extra_time: time,
        extra_time_key: time ? timeKey : "",
      };
    });
    dispatch(
      setCart({
        service: cart.service,
        extra: extraArr,
        total: data?.data?.total,
        total_formatted: data?.data?.total_formated,
        discount: 0,
        subtotal: data?.data?.total_formated,
        service_option:
          selectedServiceOptionId > 0 ? selectedServiceOptionId : null,
        service_option_details: selectedServiceOptionDetails || null,
      }),
    );
  };

  const goToNextStep = () =>
    dispatch(
      setStep(gift && !openDatePurchase ? "customizestep" : "checkoutstep"),
    );

  const bookextra = async () => {
    const selectedIds = Object.keys(quantities).filter(
      (id) => quantities[id] > 0,
    );
    if (selectedIds.length === 0) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        // Date flow: boxes are selected by clicking; the quantity is chosen
        // in the popup afterwards.
        title: gift
          ? __("Please choose capacity")
          : __("Please select an extra"),
      });
      return;
    }

    // Date flow: quantity (and, for timed extras and add-on services on a
    // booked date, the time) is chosen in the Selected Extras popup.
    if (!gift) {
      setShowTimesDialog(true);
      return;
    }
    await bookSelectedExtras();
  };

  // The extras with a quantity (quantities are keyed by extraKey).
  const getSelectedExtras = () =>
    Object.keys(quantities)
      .filter((key) => quantities[key] > 0)
      .map((key) => {
        const product = products.find((item) => extraKey(item) === key);
        return {
          product,
          id: product ? String(product.id) : "",
          quantity: quantities[key],
        };
      })
      .filter(({ product }) => product);

  // timeLabels: from the Selected Extras popup, for the order summary.
  const bookSelectedExtras = async (timeLabels = {}) => {
    const selectedExtras = getSelectedExtras();
    if (selectedExtras.length === 0) return;
    const { extraIdStr, capacityStr, extraTypeStr } =
      getExtraParams(selectedExtras);
    // Add to cart first: if the server refuses the extras (e.g. two massages
    // sharing one resource pool slot, or an extra time just sold out),
    // nothing is added to the order summary and the chosen quantities and
    // times stay so the visitor can adjust them.
    const added = await addtocart(
      extraIdStr,
      capacityStr,
      extraTypeStr,
      gift ? {} : extraBookingFields(selectedExtras),
    );
    if (!added) return false;
    setShowTimesDialog(false);
    await updateSummaryAndContinue(selectedExtras, added.pricing, timeLabels);
    return true;
  };

  // Owner service of each extra (bundles: the component offering it) and the
  // chosen extra times, as /addtocart takes them.
  const extraBookingFields = (selectedExtras) => {
    const times = {};
    selectedExtras.forEach(({ product }) => {
      const key = extraTimeKey(product, service);
      if (needsExtraTime(product) && extraTimes[key]) {
        times[key] = extraTimes[key];
      }
    });
    return {
      extra_parent_service_ids: selectedExtras
        .map(({ product }) => extraParentId(product, service))
        .join(","),
      capacity_extra_times: times,
    };
  };

  // bookingPricing: the price /addtocart returned for the booking. Without it
  // (older API) the summary is priced with /price-format.
  const updateSummaryAndContinue = async (
    selectedExtras,
    bookingPricing,
    timeLabels = {},
  ) => {
    try {
      dispatch(setLoading(true));
      const data =
        bookingPricing?.total_formated !== undefined
          ? { status: 200, data: bookingPricing }
          : await fetchExtrasPrice(selectedExtras);
      applyExtrasPrice(selectedExtras, data, timeLabels);
    } catch (error) {
      // The booking itself succeeded; only the summary refresh failed.
      console.error("Unable to update the order summary.", error);
    } finally {
      dispatch(setLoading(false));
    }
    goToNextStep();
  };

  // Truthy (the response data, with .pricing) when the server accepted the
  // booking and its extras; false otherwise.
  const addtocart = async (
    extraIdParam,
    bookParam,
    extraTypesParam = null,
    extraFields = {},
  ) => {
    try {
      return await addtocartRequest(
        extraIdParam,
        bookParam,
        extraTypesParam,
        extraFields,
      );
    } catch (error) {
      console.error("Unable to add to cart.", error);
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        titleText: toPlainText(
          error?.data?.message || __("There is some error , please try again"),
        ),
      });
      dispatch(setLoading(false));
      return false;
    }
  };

  const addtocartRequest = async (
    extraIdParam,
    bookParam,
    extraTypesParam = null,
    extraFields = {},
  ) => {
    dispatch(setLoading(true));
    const { data } = await axiosInstance.post(`/addtocart`, {
      ...(!gift && cart.service?.[0]?.participant_guests?.length > 0
        ? {
            capacity_line_key: cart.service[0].line_key,
            capacity_guests: cart.service[0].participant_guests,
          }
        : {}),
      ...bundleGuestFields(gift, cart.service?.[0]),
      service_id: service,
      date: moment(date).format("YYYY-MM-DD"),
      total_service_booking: totalServiceBooking,
      time_slot: slot,
      extra_svc_ids: extraIdParam,
      extra_types: extraTypesParam,
      no_of_persons: bookParam,
      gift,
      ...(openDatePurchase
        ? { is_open_date_purchase: true, purchase_kind: "open_date" }
        : {}),
      selected_bundle_id: selectedBundleId,
      selected_virtual_service_id: selectedVirtualServiceId || null,
      selected_component_slots:
        cart.service?.[0]?.selected_component_slots || [],
      option_value_ids:
        selectedServiceOptionId > 0 ? selectedServiceOptionId : null,
      // Releases the places the payment step held for the booking this one
      // replaces, so they don't count against it.
      ...(!gift && bookingKey ? { previous_booking_key: bookingKey } : {}),
      ...extraFields,
    });
    if (data && data.status == 200 && data.data.booking_string) {
      dispatch(setExtracapacity(bookParam));
      dispatch(setExtra(extraIdParam));
      dispatch(setBookingkey(data.data.booking_string));
      // Truthy; carries data.pricing (the booking's price) when the API sends it.
      return data.data;
    } else {
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "error", // 'success', 'error', 'warning', 'info', 'question'
        titleText: toPlainText(
          data?.message ?? __("There is some error , please try again"),
        ),
      });
      dispatch(setLoading(false));
      return false;
    }
  };

  // Rows of the Selected Extras popup.
  const mainService = cart.service?.[0];
  const parentGuests =
    selectedBundleId === 0 && mainService?.participant_guests?.length > 0
      ? mainService.participant_guests
      : null;
  const timeRows = showTimesDialog
    ? getSelectedExtras().map(({ product, quantity }) => ({
        key: extraTimeKey(product, service),
        product,
        quantity,
        // Open-date purchases book no slot yet: quantity only.
        needsTime: !openDatePurchase && needsExtraTime(product),
        request: {
          product: {
            id: product.id,
            extra_type: extraType(product),
            extra_parent_service_id: extraParentId(product, service),
          },
          serviceId: service,
          date: moment(date).format("YYYY-MM-DD"),
          start: parentStart(product, mainService, service, slot),
          quantity,
          // The line the payment step held this booking under, so its own
          // places aren't counted as taken.
          lineKey:
            mainService?.line_key || (bookingKey ? `order:${bookingKey}` : ""),
          // The main booking's participants share capacity with add-on
          // services offered by that same service.
          parentGuests:
            extraParentId(product, service) === Number(service)
              ? parentGuests
              : null,
        },
      }))
    : [];

  const setExtraTime = (product, time) =>
    setExtraTimes((previous) => {
      const key = extraTimeKey(product, service);
      if ((previous[key] || "") === (time || "")) return previous;
      const next = { ...previous };
      if (time) next[key] = time;
      else delete next[key];
      return next;
    });

  const removeTimedExtra = (product) => {
    setExtraTime(product, null);
    const key = extraKey(product);
    const othersLeft = Object.keys(quantities).some(
      (other) => other !== key && Number(quantities[other]) > 0,
    );
    if (!othersLeft) setShowTimesDialog(false);
    setQuantities((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const skipextra = async () => {
    // Skip books no extras, so drop any left in the order summary (e.g. after
    // edit → Skip) and re-price it without them.
    const hadExtras = Array.isArray(cart.extra) && cart.extra.length > 0;
    const added = await addtocart(null, 0);
    if (!added) return;
    setQuantities({});
    if (hadExtras) {
      await updateSummaryAndContinue([], added.pricing);
    } else {
      dispatch(setLoading(false));
      goToNextStep();
    }
  };

  return (
    <>
      <div
        className="fx-leftcontentbox"
        style={{ display: step === "extrastep" ? "block" : "none" }}
      >
        <div
          className={`fx-top-box-tab-content${fixedViewType ? " fx-view-toggle-hidden" : ""}`}
        >
          {props.stepsVisibility?.step_3_title_visible == "true" && (
            <h1
              className="fx-all-main-heading"
              style={{
                display:
                  props.mobileHeading == "false" && !isDesktop
                    ? "none"
                    : "block",
              }}
            >
              {props.stepTitles?.step_3_title ||
                __("What experience are you looking for?")}{" "}
            </h1>
          )}
        </div>
        <div id="fx-Icontab_nav">
          <ul
            style={{
              display:
                fixedViewType || (props.mobileHeading == "false" && !isDesktop)
                  ? "none"
                  : "block",
            }}
          >
            <li className="selected">
              <a
                href="#"
                className={isVisible == "grid" ? "selected" : ""}
                onClick={() => toggleDiv("grid")}
              >
                <i className="pi pi-th-large"></i>
              </a>
            </li>
            <li>
              <a
                href="#"
                className={isVisible == "list" ? "selected" : ""}
                onClick={() => toggleDiv("list")}
              >
                <i className="pi pi-list"></i>
              </a>
            </li>
            <li>
              <a
                href="#"
                className={isVisible == "slider" ? "selected" : ""}
                onClick={() => toggleDiv("slider")}
              >
                <i className="pi pi-sliders-h"></i>
              </a>
            </li>
          </ul>

          <div className={`fx-skeleton-row ${skeloading ? "show" : "hide"}`}>
            <div className="fx-card-skeleton">
              <div className="fx-sk-img"></div>
              <div className="fx-sk-tag"></div>
              <div className="fx-sk-title"></div>
              <div className="fx-sk-text"></div>
              <div className="fx-sk-text short"></div>
              <div className="fx-sk-price"></div>
            </div>

            <div className="fx-card-skeleton">
              <div className="fx-sk-img"></div>
              <div className="fx-sk-tag"></div>
              <div className="fx-sk-title"></div>
              <div className="fx-sk-text"></div>
              <div className="fx-sk-text short"></div>
              <div className="fx-sk-price"></div>
            </div>

            <div className="fx-card-skeleton">
              <div className="fx-sk-img"></div>
              <div className="fx-sk-tag"></div>
              <div className="fx-sk-title"></div>
              <div className="fx-sk-text"></div>
              <div className="fx-sk-text short"></div>
              <div className="fx-sk-price"></div>
            </div>

            <div className="fx-card-skeleton">
              <div className="fx-sk-img"></div>
              <div className="fx-sk-tag"></div>
              <div className="fx-sk-title"></div>
              <div className="fx-sk-text"></div>
              <div className="fx-sk-text short"></div>
              <div className="fx-sk-price"></div>
            </div>
          </div>

          {!skeloading && products.length == 0 && (
            <div className="fx-no-data">{__("No services found")}</div>
          )}
          {!skeloading && products.length > 0 && (
            <>
              <div
                className={
                  isVisible == "grid"
                    ? "fx-tabcontent selected"
                    : "fx-tabcontent"
                }
              >
                <div className="fx-extracontainer">
                  {products.length > 0 &&
                    products.map((product, p1) => {
                      if ((!gift && product.cap_left > 0) || gift) {
                        return (
                          <div
                            className="fx-extrabox"
                            key={p1}
                            onClick={() => onExtraBoxClick(product)}
                            role={gift ? undefined : "button"}
                            tabIndex={gift ? undefined : 0}
                            aria-pressed={
                              gift ? undefined : isExtraActive(product)
                            }
                            onKeyDown={(e) => {
                              if (
                                !gift &&
                                (e.key === "Enter" || e.key === " ")
                              ) {
                                e.preventDefault();
                                onExtraBoxClick(product);
                              }
                            }}
                          >
                            <div className="fx-extrapicbox">
                              <img
                                src={getExtraImage(product)}
                                alt={product.extra_name}
                                onError={fallbackToDefaultExtraImage}
                              />
                              {/* <p className="fx-extrapicpriceboxright">
                                {decodeHtml(product.price)}
                              </p> */}
                            </div>
                            <div
                              className={`fx-extracontentbox${isExtraActive(product) ? " fx-active-extracontentbox" : ""}`}
                            >
                              <ExtraProductTitle product={product} />
                              
                              {/* Always render the description slot so cards keep the same layout. */}
                              <p>
                                {decodeHtml(product.extra_desc?.trim() || "")}
                              </p>

                              <div className="fx-common">
                                <p className="fx-extrapicpriceboxright">
                                  {decodeHtml(product.price)}
                                </p>
                              {renderExtraCheckbox(product)}
                                {gift && (
                                  <div className="fx-quantitybox">
                                    <button
                                      type="button"
                                      className="decrement"
                                      onClick={() =>
                                        slotbook(
                                          extraKey(product),
                                          "minus",
                                          product.cap_left,
                                        )
                                      }
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      value={quantities[extraKey(product)] || 0}
                                      defaultValue={0}
                                      min={0}
                                      readOnly
                                    />
                                    <button
                                      type="button"
                                      className="increment"
                                      disabled={isAddDisabled(product)}
                                      onClick={() =>
                                        slotbook(
                                          extraKey(product),
                                          "add",
                                          product.cap_left,
                                        )
                                      }
                                    >
                                      +
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      }
                    })}
                </div>
              </div>

              <div
                className={
                  isVisible == "list"
                    ? "fx-tabcontent selected"
                    : "fx-tabcontent"
                }
              >
                {products.length > 0 &&
                  products.map((product, p2) => {
                    if ((!gift && product.cap_left > 0) || gift) {
                      return (
                        <div
                          className="fx-extraboxlist"
                          key={p2}
                          onClick={() => onExtraBoxClick(product)}
                          role={gift ? undefined : "button"}
                          tabIndex={gift ? undefined : 0}
                          aria-pressed={
                            gift ? undefined : isExtraActive(product)
                          }
                          onKeyDown={(e) => {
                            if (!gift && (e.key === "Enter" || e.key === " ")) {
                              e.preventDefault();
                              onExtraBoxClick(product);
                            }
                          }}
                        >
                          <div className="fx-extrapicboxlist">
                            <div className="fx-extra-main-img">
                              <img
                                src={getExtraImage(product)}
                                alt={product.extra_name}
                                onError={fallbackToDefaultExtraImage}
                              />
                            </div>
                            <span className="fx-servicepiccontentbox">
                              {product.extra_name}
                            </span>
                          </div>
                          <div
                            className={`fx-extracontentboxlist${isExtraActive(product) ? " fx-active-extracontentbox" : ""}`}
                          >
                            <div className="fx-extra-main-contentbox">
                              <div className="fx-extra-contentbox">
                                <ExtraProductTitle product={product} />
                               
                                {/* Always render the description slot so cards keep the same layout. */}
                                <p>
                                  {decodeHtml(product.extra_desc?.trim() || "")}
                                </p>
                              </div>
                              <p className="price">
                                {" "}
                                <span>{decodeHtml(product.price)}</span>
                              </p>
                            </div>

                            <div className="fx-common">
                             {renderExtraCheckbox(product)}
                              {gift && (
                                <div className="fx-quantitybox">
                                  <button
                                    type="button"
                                    className="decrement"
                                    onClick={() =>
                                      slotbook(
                                        extraKey(product),
                                        "minus",
                                        product.cap_left,
                                      )
                                    }
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    value={quantities[extraKey(product)] || 0}
                                    defaultValue={0}
                                    min={0}
                                    readOnly
                                  />
                                  <button
                                    type="button"
                                    className="increment"
                                    disabled={isAddDisabled(product)}
                                    onClick={() =>
                                      slotbook(
                                        extraKey(product),
                                        "add",
                                        product.cap_left,
                                      )
                                    }
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    }
                  })}
              </div>

              <div
                className={
                  isVisible == "slider"
                    ? "fx-tabcontent selected"
                    : "fx-tabcontent"
                }
              >
                <div className="slider responsive">
                  {!isDesktop ? (
                    <div className="fx-mobile-swipe-carousel">
                      {products
                        .filter((p) => (!gift && p.cap_left > 0) || gift)
                        .map((product, idx) => (
                          <div key={idx} className="fx-mobile-swipe-item">
                            {productTemplate(product)}
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="fx-desktop-swipe-wrapper">
                      <button
                        className="fx-dswipe-arrow fx-dswipe-prev"
                        onClick={() => scrollDesktop("prev")}
                      >
                        <i className="pi pi-chevron-left"></i>
                      </button>
                      <div
                        className={`fx-desktop-swipe-carousel${products.filter((p) => (!gift && p.cap_left > 0) || gift).length < 4 ? " fx-dswipe-few" : ""}`}
                        ref={desktopCarouselRef}
                      >
                        {products
                          .filter((p) => (!gift && p.cap_left > 0) || gift)
                          .map((product, idx) => (
                            <div key={idx} className="fx-desktop-swipe-item">
                              {productTemplate(product)}
                            </div>
                          ))}
                      </div>
                      <button
                        className="fx-dswipe-arrow fx-dswipe-next"
                        onClick={() => scrollDesktop("next")}
                      >
                        <i className="pi pi-chevron-right"></i>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <SelectedExtrasDialog
        visible={showTimesDialog && step === "extrastep"}
        rows={timeRows}
        times={extraTimes}
        hideCapLeft={hideCapLeft}
        isPoolFull={isPoolFull}
        onQuantity={(product, value) =>
          setQuantities((previous) => ({
            ...previous,
            [extraKey(product)]: value,
          }))
        }
        onSlot={setExtraTime}
        onRemove={removeTimedExtra}
        onClose={() => setShowTimesDialog(false)}
        onContinue={(timeLabels) => bookSelectedExtras(timeLabels)}
      />
      <div
        className="fx-bottom-bar"
        style={{ display: step === "extrastep" ? "block" : "none" }}
      >
        <input
          type="submit"
          className="btn-secondary fx-skip"
          value={__("Skip")}
          onClick={() => skipextra()}
        />
        <input
          type="submit"
          className="btn-primary fx-continue"
          value={__("Continue")}
          onClick={() => bookextra()}
        />
      </div>
    </>
  );
}
