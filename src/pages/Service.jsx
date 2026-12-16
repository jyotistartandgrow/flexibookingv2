import { useState, useEffect, useRef } from "react";
import { useSelector, useDispatch } from "react-redux";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import { Sidebar as Calendarsidebar } from "primereact/sidebar";
import axiosInstance, {
  cachedGet,
  isCached,
  SESSION_TTL,
} from "../Utils/Interceptor";
import moment from "moment";
import {
  decodeHtml,
  formatExtrasTimeSlot,
  toPlainText,
} from "../Utils/Functions";
import { Dialog } from "primereact/dialog";
import { OverlayPanel } from "primereact/overlaypanel";
import { setDate, setStep, setLoading } from "../store/step1Slice";
import {
  setBookingkey,
  setExtra,
  setExtracapacity,
  setHasExtras,
} from "../store/step3Slice";
import {
  setTimeslot,
  setCapacity,
  setService,
  setCart,
} from "../store/step2Slice";
import Swal from "sweetalert2";
import useDeviceType from "../Utils/useDeviceType";
import CalendarPage from "./CalendarPage";
import ServiceCard from "../components/ServiceCard";
import { cartWithoutCoupons, clearBookingCoupons } from "../Utils/coupons";
import ServiceSlotSelection from "../components/ServiceSlotSelection";
import ServiceSlotQuantity from "../components/ServiceSlotQuantity";
import ServiceParticipants from "../components/ServiceParticipants";
import BundleParticipants from "../components/BundleParticipants";
import VirtualServiceParticipants from "../components/VirtualServiceParticipants";
import {
  buildBundleParticipantsRequest,
  buildVirtualParticipantsRequest,
  useBundleParticipants,
  useComponentParticipants,
} from "../Utils/bundleParticipants";
import "../styles/service-participants.scss";
import {
  getParticipantSlotStart,
  getBreakdownTotal,
  getCategoryBandCounts,
  getCategoryParticipantSelection,
  normalizeParticipantCategories,
} from "../Utils/participants";
import { useParticipantQuote } from "../Utils/participantQuote";
import { __, sprintf } from "../i18n";
import { serviceIdsQuery } from "../Utils/serviceIds";

// "YYYY-MM-DD" for a date string or Date, so the same day always compares equal
// (the calendar returns Date objects; the rest of the app stores strings).
const dayKey = (value) => (value ? moment(value).format("YYYY-MM-DD") : "");

// Slot availability for one month. Shared by the popup (which starts it early)
// and the calendar, so both use the same cached request.
const slotCalendarUrl = (monthYear, serviceId, bundleId) =>
  `/slot-availability-calendar?month=${monthYear}&service_id=${serviceId}&is_bundle=${bundleId > 0 ? true : false}&bundle_id=${bundleId}`;

export default function Service(props) {
  const dispatch = useDispatch();
  const op = useRef(null);

  const date = useSelector((state) => state.step1.date);
  const step = useSelector((state) => state.step1.step);
  const gift = useSelector((state) => state.step1.gift);
  const opendatepurchase = useSelector((state) => state.step1.opendatepurchase);
  // Key of the booking already added to the cart (and maybe held by the
  // payment step), which a new /addtocart replaces.
  const bookingKey = useSelector((state) => state.step3.bookingkey);
  const all = useSelector((state) => state.step1.all);
  const category = useSelector((state) => state.step1.category);
  const serviceID = useSelector((state) => state.step2.service);
  const cart = useSelector((state) => state.step2.cart);
  const redeemBooking = useSelector((state) => state.step1.redeemBooking);
  const [products, setProductsArr] = useState([]);
  const [visible, setVisible] = useState(false);
  const [productDetails, setProductDetails] = useState({});
  const [detailsDate, setDetailsDate] = useState("");
  const [detailsPending, setDetailsPending] = useState(false);
  const [dateslot, setDateslot] = useState([]);
  const [isVisible, setIsVisible] = useState("grid");
  const [slotVisible, setSlotVisible] = useState("morning");
  const [disabledDates, setDisabledDates] = useState([]);
  const [calendarslots, setCalendarslots] = useState([]);
  const [serviceid, setServiceId] = useState(null);
  const [book, setBook] = useState(0);
  const [showParticipantStep, setShowParticipantStep] = useState(false);
  // Visitors per age category (adult, children, …) and, for categories that
  // need an age breakdown, per age band (e.g. senior:41-100).
  const [participants, setParticipants] = useState({});
  const [participantBreakdown, setParticipantBreakdown] = useState({});
  const [participantConfig, setParticipantConfig] = useState(null);
  const [participantConfigKey, setParticipantConfigKey] = useState("");
  const [participantLoading, setParticipantLoading] = useState(false);
  const [participantError, setParticipantError] = useState("");
  const [participantRetry, setParticipantRetry] = useState(0);
  const participantLineKey = useRef(null);
  const participantDefaultsKey = useRef(null);
  // Choice to restore when reopening a service already in the order:
  // { slot, bands } (bands = saved participant counts per age band).
  const restoreSelectionRef = useRef(null);
  // Bumped whenever the popup loads a service, so a slow bundle-slot restore
  // from an earlier opening can't overwrite the current one.
  const bundleRestoreTokenRef = useRef(0);
  const [giftQuantity, setGiftQuantity] = useState(1);
  const [slot, setSlot] = useState("");
  const [readmorecl, setReadmorecl] = useState(false);
  const [skeloading, setLoadingske] = useState(false);
  const [currentitem, setCurrentItem] = useState({});
  const [loadedServiceImages, setLoadedServiceImages] = useState({});
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  // Category order from /service-categories (cat_position). null = not loaded.
  const [orderedCategoryNames, setOrderedCategoryNames] = useState(null);
  const categoryPillsRef = useRef(null);
  const [showCategoryScrollControls, setShowCategoryScrollControls] =
    useState(false);
  const [canScrollCategoryLeft, setCanScrollCategoryLeft] = useState(false);
  const [canScrollCategoryRight, setCanScrollCategoryRight] = useState(false);
  const prevDate = useRef(date);
  const isInitialMount = useRef(true);
  const isDesktop = useDeviceType();
  const desktopCarouselRef = useRef(null);
  const [isDesktopCarouselHovered, setIsDesktopCarouselHovered] =
    useState(false);
  const [bundleId, setBundleId] = useState(0);
  const [virtualServiceId, setVirtualServiceId] = useState(0);
  const [serviceOptionChoices, setServiceOptionChoices] = useState(null);
  const [selectedServiceOptionId, setSelectedServiceOptionId] = useState(0);
  const [serviceOptionsConfirmed, setServiceOptionsConfirmed] = useState(false);
  const [showBundleSlots, setShowBundleSlots] = useState(false);
  const [bundleSchedule, setBundleSchedule] = useState(null);
  const [bundleSelectedSlots, setBundleSelectedSlots] = useState([]);
  const [bundleSlotTabs, setBundleSlotTabs] = useState({});
  const [bundleQuantity, setBundleQuantity] = useState(1);
  // A gift bundle's quantity comes from the gift stepper (limited to Core's
  // gift_quantity_rules); bundleQuantity is the scheduled-bundle quantity.
  const orderBundleQuantity = gift ? giftQuantity : bundleQuantity;
  const [bundleScheduleLoading, setBundleScheduleLoading] = useState(false);
  const [expandedBundlePosition, setExpandedBundlePosition] = useState(null);
  const [selectedSlotContext, setSelectedSlotContext] = useState({
    serviceId: null,
    bundleId: 0,
    virtualServiceId: 0,
  });

  const normalizeBundleId = (value) => {
    const numericBundleId = Number(value);
    return numericBundleId > 0 ? numericBundleId : 0;
  };

  const detailCapacity = productDetails?.svc_total_cap_left;
  // service-details flags. Missing → current behaviour: capacity text shown,
  // age-wise participant step.
  const showCapacityLeft = ![false, 0, "0", "false"].includes(
    productDetails?.show_cap_left_text,
  );
  // Shortcode data-hide-slotbar: hide the Morning / Afternoon / All tabs in
  // the popup (service and bundle slots) and always list all slots.
  const hideSlotbar =
    props.hideSlotbar === true || props.hideSlotbar === "true";
  // "total_guests": the original design — pick a quantity per slot and book,
  // without the age-wise participant step.
  const isTotalGuestsMode =
    productDetails?.participant_input_mode === "total_guests" &&
    !gift &&
    bundleId === 0 &&
    virtualServiceId === 0;
  // Places on the selected date according to its own slots (date_slots).
  const selectedDaySlots = dateslot.find(
    (slotItem) => slotItem?.date === moment(date).format("YYYY-MM-DD"),
  )?.slots;
  const selectedDayHasPlaces =
    Number(selectedDaySlots?.total_capacity_left) > 0 ||
    [
      ...(Array.isArray(selectedDaySlots?.time_slots)
        ? selectedDaySlots.time_slots
        : []),
      selectedDaySlots?.single_time_slot,
    ].some(
      (slotItem) =>
        slotItem?.slot_type === "active" && Number(slotItem?.capacity_left) > 0,
    );
  // svc_total_cap_left 0 blocks the popup only when the date's slots agree;
  // older backends read a legacy counter that could be 0 while slots had places.
  const hasNoServiceCapacity =
    detailCapacity !== null &&
    detailCapacity !== undefined &&
    String(detailCapacity).trim() !== "" &&
    Number(detailCapacity) === 0 &&
    !selectedDayHasPlaces;
  const isPopupBookingDisabled =
    !gift &&
    (detailsPending ||
      detailsDate !== moment(date).format("YYYY-MM-DD") ||
      hasNoServiceCapacity);

  const selectedSlotCapacity = Math.max(
    0,
    Number(currentitem.capacity_left) || 0,
  );
  const participantStart = getParticipantSlotStart(currentitem);
  const participantRequestKey = JSON.stringify([
    serviceid,
    moment(date).format("YYYY-MM-DD"),
    participantStart,
    selectedServiceOptionId,
    slot,
  ]);
  const participantConfigReady =
    participantConfigKey === participantRequestKey &&
    Boolean(participantConfig) &&
    !participantLoading &&
    !participantError;
  const participantCategories =
    normalizeParticipantCategories(participantConfig);
  const participantSelection = getCategoryParticipantSelection(
    participantConfig,
    participantCategories,
    participants,
    participantBreakdown,
    selectedSlotCapacity,
    detailCapacity,
  );
  const validParticipantQuantity =
    participantConfigReady && participantSelection.valid;
  const canContinueToParticipants =
    !isPopupBookingDisabled &&
    selectedSlotCapacity > 0 &&
    Boolean(slot) &&
    selectedSlotContext.serviceId === serviceid &&
    selectedSlotContext.bundleId === normalizeBundleId(bundleId) &&
    selectedSlotContext.virtualServiceId === virtualServiceId;

  // Live price for the chosen participants (group rates, age bands).
  const participantQuote = useParticipantQuote(
    showParticipantStep &&
      visible &&
      !gift &&
      bundleId === 0 &&
      virtualServiceId === 0 &&
      participantConfigReady &&
      participantSelection.valid &&
      participantSelection.guests.length > 0
      ? {
          serviceId: serviceid,
          body: {
            date: moment(date).format("YYYY-MM-DD"),
            start: participantStart,
            guests: participantSelection.guests,
            line_key: participantLineKey.current,
            option_value_ids:
              selectedServiceOptionId > 0 ? selectedServiceOptionId : "",
          },
        }
      : null,
  );

  // Virtual services: the booking quantity is chosen directly, and visitors per
  // included service come from the component-participants API (as for bundles).
  const isVirtualSelection = virtualServiceId > 0 && !gift;
  const virtualMinQuantity = Math.max(1, Number(currentitem.min_capacity) || 1);
  const virtualMaxQuantity = Math.max(
    0,
    Math.min(
      selectedSlotCapacity,
      Number(currentitem.max_capacity) > 0
        ? Number(currentitem.max_capacity)
        : Infinity,
      detailCapacity !== null &&
        detailCapacity !== undefined &&
        String(detailCapacity).trim() !== ""
        ? Number(detailCapacity)
        : Infinity,
    ),
  );
  const virtualQuantityValid =
    book >= virtualMinQuantity && book <= virtualMaxQuantity;
  const virtualParticipants = useComponentParticipants(
    isVirtualSelection &&
      visible &&
      showParticipantStep &&
      canContinueToParticipants &&
      virtualQuantityValid
      ? buildVirtualParticipantsRequest({
          serviceId: serviceid,
          virtualServiceId,
          date: moment(date).format("YYYY-MM-DD"),
          quantity: book,
          timeSlot: slot,
          lineKey: participantLineKey.current,
        })
      : null,
  );
  const virtualParticipantsBlocking =
    !virtualParticipants.visible ||
    virtualParticipants.loading ||
    virtualParticipants.checking ||
    Boolean(virtualParticipants.error) ||
    (virtualParticipants.required && !virtualParticipants.valid);

  const totalGuestsMinimum = Math.max(1, Number(currentitem.min_capacity) || 1);
  const canContinueService = isTotalGuestsMode
    ? canContinueToParticipants &&
      book >= totalGuestsMinimum &&
      book <= selectedSlotCapacity
    : isVirtualSelection
      ? canContinueToParticipants &&
        virtualQuantityValid &&
        !virtualParticipantsBlocking
      : canContinueToParticipants &&
        validParticipantQuantity &&
        book === participantSelection.total &&
        participantQuote.ready;
  const participantQuantityMessage = participantSelection.message;

  const serviceOptionList = serviceOptionChoices
    ? [
        serviceOptionChoices.base_option,
        ...(Array.isArray(serviceOptionChoices.options)
          ? serviceOptionChoices.options
          : []),
      ].filter(Boolean)
    : [];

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

  useEffect(() => {
    if (isVisible !== "slider" || !isDesktop || isDesktopCarouselHovered)
      return;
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
    }, 5000);
    return () => clearInterval(interval);
  }, [
    isVisible,
    isDesktop,
    products,
    selectedCategory,
    isDesktopCarouselHovered,
  ]);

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

  const updateCategoryScrollState = () => {
    const el = categoryPillsRef.current;
    if (!el) {
      setShowCategoryScrollControls(false);
      setCanScrollCategoryLeft(false);
      setCanScrollCategoryRight(false);
      return;
    }

    const hasOverflow = el.scrollWidth > el.clientWidth + 1;
    setShowCategoryScrollControls(hasOverflow);
    setCanScrollCategoryLeft(hasOverflow && el.scrollLeft > 1);
    setCanScrollCategoryRight(
      hasOverflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    );
  };

  const scrollCategoryPills = (direction) => {
    const el = categoryPillsRef.current;
    if (!el) return;

    const scrollAmount = Math.max(180, Math.floor(el.clientWidth * 0.5));
    el.scrollBy({
      left: direction === "right" ? scrollAmount : -scrollAmount,
      behavior: "smooth",
    });
  };

  // Auto-set default view based on service count and device type
  useEffect(() => {
    if (fixedViewType) {
      setIsVisible(fixedViewType);
      return;
    }
    if (products.length === 0) return;
    if (isDesktop) {
      if (products.length === 1) setIsVisible("list");
      else if (products.length <= 8) setIsVisible("grid");
      else if (products.length <= 12) setIsVisible("slider");
      else setIsVisible("list");
    } else {
      if (products.length <= 2) setIsVisible("grid");
      else if (products.length <= 5) setIsVisible("slider");
      else setIsVisible("slider");
    }
  }, [products, isDesktop, fixedViewType]);

  // Category pills: unique names from each service's category_names (/services).
  // A service can be in several categories; an empty list means it is only
  // shown under "All". Older responses without category_names fall back to
  // category_name.
  const usesCategoryNames = products.some((p) =>
    Array.isArray(p?.category_names),
  );
  const getProductCategoryNames = (product) =>
    (usesCategoryNames
      ? Array.isArray(product?.category_names)
        ? product.category_names
        : []
      : [product?.category_name || product?.category]
    )
      .map((name) => String(name ?? "").trim())
      .filter(Boolean);

  useEffect(() => {
    let cancelled = false;
    cachedGet("/service-categories", { ttl: SESSION_TTL })
      .then(({ data }) => {
        if (cancelled) return;
        const names =
          data?.status == 200 && Array.isArray(data.data)
            ? data.data
                .map((cat) => String(cat?.name ?? "").trim())
                .filter(Boolean)
            : [];
        setOrderedCategoryNames(names);
      })
      .catch(() => {
        // Older backend without this route: keep the /services order.
        if (!cancelled) setOrderedCategoryNames([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Pills show only categories that have services in the current list,
  // ordered by cat_position. Names not returned by /service-categories keep
  // their /services order at the end.
  useEffect(() => {
    const productCats = new Set(products.flatMap(getProductCategoryNames));
    const ordered = (orderedCategoryNames || []).filter((name) =>
      productCats.has(name),
    );
    const rest = [...productCats].filter((name) => !ordered.includes(name));
    setCategories([...new Set([...ordered, ...rest])]);
  }, [products, orderedCategoryNames]);

  useEffect(() => {
    setSelectedCategory("all");
  }, [products]);

  useEffect(() => {
    const el = categoryPillsRef.current;
    if (!el) return;

    const onScroll = () => updateCategoryScrollState();
    const onResize = () => updateCategoryScrollState();

    updateCategoryScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [categories, isDesktop, products.length, skeloading]);

  useEffect(() => {
    const el = categoryPillsRef.current;
    if (!el) return;

    const activePill = el.querySelector(".fx-category-pill-active");
    if (activePill) {
      activePill.scrollIntoView({ behavior: "smooth", inline: "nearest" });
    }
  }, [selectedCategory]);

  // Reset service id on step change
  useEffect(() => {
    setServiceId(null);
  }, [step]);

  useEffect(() => {
    if (props.popupOnly) return;
    if (step !== "servicesstep") return;

    if (!date) {
      dispatch(setDate(moment().format("YYYY-MM-DD")));
    }
    if (date) {
      // Fetch products on initial mount or when date changes
      if (
        isInitialMount.current ||
        dayKey(date) !== dayKey(prevDate.current) ||
        category !== prevDate.currentCategory
      ) {
        setBook(0);
        setSlot("");
        console.log("Selected date in Service component:", date);
        fetchProductsByDate(date);
        if (serviceid) {
          // servicedetail shows the loader itself when it has to wait.
          servicedetail(serviceid, bundleId, virtualServiceId);
        }
        isInitialMount.current = false;
      }
      prevDate.current = date;
      prevDate.currentCategory = category;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    date,
    step,
    serviceid,
    category,
    bundleId,
    virtualServiceId,
    props.popupOnly,
  ]);

  const fetchProductsByDateRequest = async (selectedDate) => {
    let allService = gift ? true : false;
    allService = all ? true : allService;
    const servicesUrl = `/services?date=${moment(selectedDate).format(
      "YYYY-MM-DD",
    )}&category=${category}&all=${allService}&gift=${gift ? true : false}${serviceIdsQuery(props.serviceIds)}`;
    // Cached list: show it straight away, without the skeleton.
    if (!isCached(servicesUrl)) setLoadingske(true);
    const { data } = await cachedGet(servicesUrl);
    if (data && data.status == 200 && data.total_services > 0) {
      setProductsArr(data.data);
      setLoadingske(false);
    } else {
      setProductsArr([]);
      setLoadingske(false);
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "warning", // 'success', 'error', 'warning', 'info', 'question'
        titleText: toPlainText(
          data?.message || __("No services found for the selected date"),
        ),
      });
    }
  };

  const getVirtualServiceId = (product) =>
    product?.product_type === "virtual_service"
      ? normalizeBundleId(
          product.virtual_service_id ??
            product.selected_virtual_service_id ??
            product.product_id,
        )
      : 0;

  const openProductDetails = (product) => {
    servicedetail(
      product.id,
      product.bundle_id ?? 0,
      getVirtualServiceId(product),
    );
  };

  const servicedetailRequest = async (
    id,
    selectedBundleId = 0,
    selectedVirtualId = 0,
  ) => {
    participantDefaultsKey.current = null;
    bundleRestoreTokenRef.current += 1;
    setShowParticipantStep(false);
    setParticipants({});
    setParticipantBreakdown({});
    setParticipantConfig(null);
    setParticipantError("");
    setBook(0);
    setSlot("");
    setCurrentItem({});
    const requestDate = moment(date).format("YYYY-MM-DD");
    setDetailsPending(true);
    const normalizedVirtualId = normalizeBundleId(selectedVirtualId);
    const normalizedBundleId =
      normalizedVirtualId > 0 ? 0 : normalizeBundleId(selectedBundleId);
    setShowBundleSlots(false);
    setBundleSchedule(null);
    setBundleSelectedSlots([]);
    setBundleSlotTabs({});
    setBundleQuantity(1);
    setExpandedBundlePosition(null);
    if (!visible) {
      setServiceOptionsConfirmed(false);
    }
    const isSameDetailContext =
      serviceid === id &&
      normalizeBundleId(bundleId) === normalizedBundleId &&
      virtualServiceId === normalizedVirtualId;
    if (!visible || !isSameDetailContext || !participantLineKey.current) {
      participantLineKey.current = `v1:${crypto.randomUUID()}`;
    }
    const savedService = cart.service?.find(
      (item) =>
        String(item.id) === String(id) &&
        normalizeBundleId(item.bundle_id) === normalizedBundleId &&
        normalizeBundleId(item.virtual_service_id) === normalizedVirtualId,
    );
    const savedComponentSlot = savedService?.selected_component_slots?.find(
      (component) => String(component.service_id) === String(id),
    );
    const extrasTimeSlot = gift
      ? ""
      : formatExtrasTimeSlot(
          (isSameDetailContext && slot) ||
            savedComponentSlot ||
            savedService?.slot,
        );

    if (!isSameDetailContext) {
      setSlot("");
      setBook(0);
      setCurrentItem({});
      setSelectedSlotContext({
        serviceId: null,
        bundleId: 0,
        virtualServiceId: 0,
      });
      if (serviceid !== id || virtualServiceId !== normalizedVirtualId) {
        setServiceOptionChoices(null);
        setSelectedServiceOptionId(0);
      }
    }

    let allService = gift ? true : false;
    allService = all ? true : allService;
    const detailsUrl = `/service-details?date=${moment(date).format(
      "YYYY-MM-DD",
    )}&service_id=${id}${normalizedVirtualId > 0 ? `&virtual_service_id=${normalizedVirtualId}` : ""}&all=${allService}&is_bundle=${normalizedBundleId > 0 ? true : false}&bundle_id=${normalizedBundleId}&gift=${gift ? true : false}`;
    // Details already cached (e.g. reopening the service): no loader flash.
    if (!isCached(detailsUrl)) dispatch(setLoading(true));
    setReadmorecl(false);
    setGiftQuantity(1);
    setServiceId(id);
    setBundleId(normalizedBundleId);
    setVirtualServiceId(normalizedVirtualId);
    // The month's slot calendar is loaded after the details (below), but it
    // does not depend on them: start it now so it arrives with them. The later
    // call gets this same request from the cache.
    if (!gift && normalizedVirtualId === 0) {
      cachedGet(
        slotCalendarUrl(moment().format("YYYY-MM"), id, normalizedBundleId),
      ).catch(() => null);
    }
    const [{ data }, extrasResponse] = await Promise.all([
      cachedGet(detailsUrl),
      cachedGet(
        `/extras?date=${moment(date).format(
          "YYYY-MM-DD",
        )}&service_id=${id}&all=${gift ? true : false}&bundle_id=${normalizedBundleId}&time_slot=${encodeURIComponent(extrasTimeSlot)}&selected_virtual_service_id=${normalizedVirtualId}`,
      ).catch(() => null),
    ]);

    const extrasData = extrasResponse?.data;
    if (extrasData?.status == 200) {
      const choices =
        extrasData?.service_option_choices ||
        extrasData?.data?.service_option_choices;
      setServiceOptionChoices(choices?.mode === "choice" ? choices : null);
      if (choices?.mode === "choice") {
        const options = [
          choices.base_option,
          ...(Array.isArray(choices.options) ? choices.options : []),
        ].filter(Boolean);
        const savedOptionId = normalizeBundleId(cart?.service_option?.id);
        const selectedOption =
          options.find(
            (option) => normalizeBundleId(option?.id) === savedOptionId,
          ) ||
          options.find((option) => option?.is_default) ||
          choices.base_option ||
          options[0];
        const selectedOptionId = normalizeBundleId(selectedOption?.id);
        setSelectedServiceOptionId(selectedOptionId);
        if (selectedOption) {
          dispatch(
            setCart({
              ...cart,
              service_option: selectedOptionId,
              service_option_details: selectedOption,
            }),
          );
        }
      }
    }

    if (data && data.status == 200) {
      if (data.data.length == 0) {
        setProductDetails({});
        setDetailsDate("");
        setDetailsPending(false);
        Swal.fire({
          toast: true,
          position: "top-end", // or 'bottom-end', 'top-start', etc.
          showConfirmButton: false,
          timer: 3000, // auto-close after 3 seconds
          icon: "warning", // 'success', 'error', 'warning', 'info', 'question'
          titleText: toPlainText(data?.message),
        });
        dispatch(setLoading(false));
        return;
      }
      setProductDetails(data?.data);
      const capacityLeft = data?.data?.svc_total_cap_left;
      if (
        capacityLeft !== null &&
        capacityLeft !== undefined &&
        String(capacityLeft).trim() !== "" &&
        Number(capacityLeft) === 0
      ) {
        setSlot("");
        setBook(0);
        setCurrentItem({});
      }
      setDetailsDate(requestDate);
      setDetailsPending(false);
      setVisible(true);

      if (data?.data?.date_slots) {
        const serviceDateSlots = data?.data?.date_slots || [];
        setDateslot(serviceDateSlots);

        const selectedDateExists = serviceDateSlots.some((slotItem) =>
          moment(slotItem?.date).isSame(
            moment(date).format("YYYY-MM-DD"),
            "day",
          ),
        );

        if (!selectedDateExists && serviceDateSlots[0]?.date) {
          dispatch(setDate(serviceDateSlots[0].date));
        }
      }

      // Reopening a service that's already in the order: show its slot and
      // quantity again — only for the same date, and only if that slot is
      // still active with places.
      restoreSelectionRef.current = null;
      if (savedService && normalizedBundleId > 0 && !gift) {
        // Bundle: replay the saved component slots (same date only).
        const savedSlots = Array.isArray(savedService.selected_component_slots)
          ? savedService.selected_component_slots
          : [];
        const savedDate =
          savedService.date || savedService.bundle_components?.[0]?.date;
        if (
          savedSlots.length > 0 &&
          (savedDate || requestDate) === requestDate
        ) {
          const daySchedule = (data?.data?.date_slots || []).find(
            (slotItem) =>
              moment(slotItem?.date).format("YYYY-MM-DD") === requestDate,
          )?.slots?.bundle_time_slots;
          restoreBundleSlots({
            serviceId: data?.data?.id || id,
            bundle: normalizedBundleId,
            requestDate,
            savedSlots,
            daySchedule,
          });
        }
      }
      if (savedService && normalizedBundleId === 0) {
        if (gift) {
          const savedQuantity = Number(savedService.booked_quantity) || 0;
          if (savedQuantity > 0) setGiftQuantity(savedQuantity);
        } else if (
          savedService.slot &&
          (savedService.date || requestDate) === requestDate
        ) {
          const daySlots = (data?.data?.date_slots || []).find(
            (slotItem) =>
              moment(slotItem?.date).format("YYYY-MM-DD") === requestDate,
          )?.slots;
          const savedItem = [
            ...(Array.isArray(daySlots?.time_slots) ? daySlots.time_slots : []),
            daySlots?.single_time_slot,
          ].find(
            (slotItem) =>
              slotItem?.time_slot === savedService.slot &&
              slotItem?.slot_type === "active" &&
              Number(slotItem?.capacity_left) > 0,
          );
          if (savedItem) {
            setCurrentItem(savedItem);
            setSlot(savedItem.time_slot);
            setBook(
              Math.min(
                Number(savedService.booked_quantity) || 0,
                Number(savedItem.capacity_left),
              ),
            );
            setSelectedSlotContext({
              serviceId: id,
              bundleId: normalizedBundleId,
              virtualServiceId: normalizedVirtualId,
            });
            restoreSelectionRef.current = {
              slot: savedItem.time_slot,
              bands: savedService.participants || null,
            };
          }
        }
      }

      if (!gift && normalizedVirtualId > 0) {
        setCalendarslots(
          (data.data.date_slots || []).map((item) => ({
            ...item,
            ...item.slots,
          })),
        );
        setDisabledDates([]);
        dispatch(setLoading(false));
      } else if (!gift) {
        const monthYear = moment().format("YYYY-MM");
        getslotavailabilitycalendar(
          monthYear,
          id,
          normalizedBundleId,
          normalizedVirtualId,
        );
      } else {
        dispatch(setLoading(false));
      }
    } else {
      setDetailsPending(false);
      dispatch(setLoading(false));
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        titleText: toPlainText(
          data?.message || __("Unable to load service details"),
        ),
      });
    }
  };

  const getslotavailabilitycalendarRequest = async (
    monthYear,
    id,
    selectedBundleId = bundleId,
    selectedVirtualId = virtualServiceId,
  ) => {
    const normalizedBundleId = normalizeBundleId(selectedBundleId);
    /* Slot availability calendar */
    const { data: dataa } = await cachedGet(
      selectedVirtualId > 0
        ? `/service-details?service_id=${id}&virtual_service_id=${selectedVirtualId}&date=${moment.max(moment(`${monthYear}-01`), moment().startOf("day")).format("YYYY-MM-DD")}&gift=${gift ? true : false}`
        : slotCalendarUrl(monthYear, id, normalizedBundleId),
    );

    if (dataa?.data) {
      const datedarr = [];
      const calendarDays =
        selectedVirtualId > 0
          ? (dataa.data.date_slots || []).map((item) => ({
              ...item,
              ...item.slots,
            }))
          : dataa.data;
      setCalendarslots(calendarDays);
      calendarDays.forEach((dateItem) => {
        if (dateItem.is_bookable === false) {
          // moment parses "YYYY-MM-DD" as local midnight; new Date() would use UTC
          // and shift the day for users west of UTC.
          datedarr.push(moment(dateItem.date).toDate());
        }
      });
      setDisabledDates(datedarr);
    }
    dispatch(setLoading(false));
  };

  useEffect(() => {
    if (!props.popupOnly || !props.openRequest || !props.requestedServiceId) {
      return;
    }

    servicedetail(
      props.requestedServiceId,
      props.requestedBundleId ?? 0,
      props.requestedVirtualServiceId ?? 0,
    );
    // The request counter deliberately controls each external popup launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props.openRequest,
    props.popupOnly,
    props.requestedServiceId,
    props.requestedBundleId,
    props.requestedVirtualServiceId,
  ]);

  useEffect(() => {
    if (props.popupOnly && visible && serviceid) {
      setSlot("");
      setBook(0);
      servicedetail(serviceid, bundleId, virtualServiceId);
    }
    // Refresh the popup details when its selected date changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => {
    if (
      !showParticipantStep ||
      !visible ||
      gift ||
      bundleId > 0 ||
      virtualServiceId > 0 ||
      !serviceid ||
      !participantStart
    )
      return;

    const controller = new AbortController();
    let active = true;
    setParticipantLoading(true);
    setParticipantError("");

    const loadParticipants = async () => {
      try {
        const { data: response } = await axiosInstance.get(
          `/services/${serviceid}/participants`,
          {
            params: {
              date: moment(date).format("YYYY-MM-DD"),
              start: participantStart,
              line_key: participantLineKey.current,
              option_value_ids:
                selectedServiceOptionId > 0 ? selectedServiceOptionId : "",
            },
            signal: controller.signal,
          },
        );
        if (!active) return;
        if (response?.status !== 200 || !response?.data?.categories) {
          throw new Error(
            response?.message ||
              __("Participant options are unavailable for this slot."),
          );
        }
        setParticipantConfig(response.data);
        setParticipantConfigKey(participantRequestKey);
        if (participantDefaultsKey.current !== participantRequestKey) {
          const categories = normalizeParticipantCategories(response.data);
          // Reopened from the order with the same slot: restore its visitors
          // (band counts → category counts + age breakdown).
          const restore = restoreSelectionRef.current;
          restoreSelectionRef.current = null;
          let restoredTotal = 0;
          if (restore && restore.slot === slot && restore.bands) {
            const counts = {};
            const breakdown = {};
            Object.entries(restore.bands).forEach(([key, value]) => {
              const quantity = Number(value) || 0;
              if (!quantity) return;
              const category = categories.find(
                (item) =>
                  item.key === key ||
                  item.bands.some((band) => band.key === key),
              );
              if (!category || category.disabled) return;
              counts[category.key] = (counts[category.key] || 0) + quantity;
              if (
                category.needsBreakdown &&
                category.bands.some((band) => band.key === key)
              ) {
                breakdown[key] = (breakdown[key] || 0) + quantity;
              }
              restoredTotal += quantity;
            });
            if (restoredTotal > 0) {
              setParticipants(counts);
              setParticipantBreakdown(breakdown);
              setBook(restoredTotal);
            }
          }
          if (!restoredTotal) {
            const adult = categories.find(
              (category) => category.category === "adult" && !category.disabled,
            );
            setParticipants(adult ? { [adult.key]: 1 } : {});
            setParticipantBreakdown({});
            setBook(adult ? 1 : 0);
          }
          participantDefaultsKey.current = participantRequestKey;
        }
      } catch (error) {
        if (!active) return;
        setParticipantConfig(null);
        setParticipantError(
          error?.data?.message ||
            error?.response?.data?.message ||
            error?.message ||
            __("Unable to load participant options. Please try again."),
        );
      } finally {
        if (active) setParticipantLoading(false);
      }
    };
    loadParticipants();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    showParticipantStep,
    visible,
    gift,
    bundleId,
    virtualServiceId,
    serviceid,
    date,
    participantStart,
    selectedServiceOptionId,
    participantRequestKey,
    participantRetry,
    slot,
  ]);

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
      // Reset to current month
      return;
    }
    const monthYear = `${e.year}-${month}`;
    if (
      virtualServiceId > 0 ||
      !isCached(
        slotCalendarUrl(monthYear, serviceid, normalizeBundleId(bundleId)),
      )
    ) {
      dispatch(setLoading(true));
    }
    getslotavailabilitycalendar(monthYear, serviceid);
  };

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
      const matchedObj = calendarslots?.find((item) => {
        const itemDate = item?.date
          ? moment(item.date).format("YYYY-MM-DD")
          : null;
        return itemDate === dateStr;
      });
      price = matchedObj ? decodeHtml(matchedObj.price).split(",")[0] : "";

      if (matchedObj) {
        // example: set tooltip based on matched object's properties
        if (matchedObj.single_time_slot) {
          tooltipText = sprintf(
            __("1 Slot, (%s) Capacity"),
            matchedObj.total_capacity_left,
          );
        } else if (matchedObj.time_slots) {
          tooltipText = sprintf(
            __("%1$s Slots, (%2$s) Capacity"),
            matchedObj.time_slots.length,
            matchedObj.total_capacity_left,
          );
        } else {
          tooltipText = __("0 Slot");
        }
        tooltipText = `${tooltipText}`;
        availabilityPercent = matchedObj.capacity_left_percentage;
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
        </div>

        {props.calendarInfoVisibility === "true" &&
          (props.calendarInfo == "price" ? (
            <div className="fx-calender-price">{price}</div>
          ) : (
            <div
              className="percent-bar"
              style={{ width: `${availabilityPercent}%` }}
            ></div>
          ))}
        <div className="fx-tooltip">{tooltipText}</div>
      </>
    );
  };

  const getslotbydate = async (date) => {
    dispatch(setDate(date));
  };

  const parsePriceToNumber = (priceValue) => {
    const decoded = decodeHtml(priceValue || "")
      .toString()
      .trim();
    let normalized = decoded.replace(/[^\d,.-]/g, "");

    // Support both comma and dot decimal formats in API price strings.
    if (normalized.includes(",") && normalized.includes(".")) {
      if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
        normalized = normalized.replace(/\./g, "").replace(",", ".");
      } else {
        normalized = normalized.replace(/,/g, "");
      }
    } else if (normalized.includes(",")) {
      normalized = normalized.replace(",", ".");
    }

    const numericValue = Number(normalized);
    return Number.isNaN(numericValue) ? 0 : numericValue;
  };

  const formatCalculatedPrice = (price, formattedPrice, quantity) => {
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice)) return "";

    const decodedTemplate = decodeHtml(formattedPrice || "").toString();
    const firstDigitIndex = decodedTemplate.search(/\d/);
    const lastDigitIndex = Math.max(
      decodedTemplate.lastIndexOf("0"),
      decodedTemplate.lastIndexOf("1"),
      decodedTemplate.lastIndexOf("2"),
      decodedTemplate.lastIndexOf("3"),
      decodedTemplate.lastIndexOf("4"),
      decodedTemplate.lastIndexOf("5"),
      decodedTemplate.lastIndexOf("6"),
      decodedTemplate.lastIndexOf("7"),
      decodedTemplate.lastIndexOf("8"),
      decodedTemplate.lastIndexOf("9"),
    );
    const decimalSeparator = decodedTemplate.includes(",") ? "," : ".";
    const total = (numericPrice * quantity)
      .toFixed(2)
      .replace(".", decimalSeparator);

    if (firstDigitIndex === -1 || lastDigitIndex === -1) return total;

    return `${decodedTemplate.slice(0, firstDigitIndex)}${total}${decodedTemplate.slice(lastDigitIndex + 1)}`;
  };

  const getBundleIncludedCount = (product) => {
    const rawCount = product?.is_bundle;
    const count = Number(rawCount);
    return count > 0 ? count : 0;
  };

  const getServiceCardClassName = (product) => {
    const includedCount = getBundleIncludedCount(product);
    const productBundleId = normalizeBundleId(product?.bundle_id);

    const classes = [
      props.showBookNowButton == "true"
        ? "fx-servicebox fx-servicebox-add-button"
        : "fx-servicebox fx-bundle-content",
    ];

    if (
      serviceid === product.id &&
      normalizeBundleId(bundleId) === productBundleId &&
      virtualServiceId === getVirtualServiceId(product)
    ) {
      classes.push("fx-servicebox-selected");
    }
    if (includedCount > 0) {
      classes.push("fx-servicebox-has-tooltip");
      classes.push("fx-servicebox-bundle-highlight");
    }
    return classes.join(" ");
  };

  const getListCardClassName = (product) => {
    const includedCount = getBundleIncludedCount(product);
    const classes = ["fx-serviceboxlist"];

    if (includedCount > 0) {
      classes.push("fx-servicebox-has-tooltip");
      classes.push("fx-servicebox-bundle-highlight");
    }

    return classes.join(" ");
  };

  const renderBundleTooltip = (product) => {
    const includedCount = getBundleIncludedCount(product);
    if (includedCount <= 0) return null;

    const tooltipText =
      product?.bundle_tooltip ||
      product?.svc_long_desc ||
      __(
        "Open this experience to view all included details, options, and pricing information.",
      );

    return (
      <div className="fx-tooltip-wrapper">
        <div className="fx-top-icon" aria-hidden="true">
          <i className="pi pi-gift"></i>
        </div>
        <div className="fx-tooltip-box" role="tooltip">
          {tooltipText}
        </div>{" "}
      </div>
    );
  };

  // Template for each carousel item
  const productTemplate = (product) => {
    return (
      <ServiceCard
        product={product}
        className={getServiceCardClassName(product)}
        onClick={() => openProductDetails(product)}
        decoration={renderBundleTooltip(product)}
        showCategory={props.categoryLabelVisibility == "true"}
        imageLoaded={Boolean(loadedServiceImages[product.id])}
        onImageLoad={() => markServiceImageLoaded(product.id)}
        description={decodeHtml(product.svc_short_desc)}
      >
        <p className="price">
          <span
            className="fx-price-form"
            style={{ display: gift ? "none" : "inline" }}
          >
            {__("from")}
          </span>
          <span className="fx-price-one">
            {decodeHtml(product.svc_price).split(",")[0]}
          </span>
          {parsePriceToNumber(product.svc_default_price) >
            parsePriceToNumber(product.svc_price) && (
            <span className="fx-price-two">
              {decodeHtml(product.svc_default_price).split(",")[0]}
            </span>
          )}
          {props.showBookNowButton !== "true" && (
            <i className="pi pi-chevron-right"></i>
          )}
        </p>
        {props.showBookNowButton == "true" && (
          <div
            className="booknowbtn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openProductDetails(product);
            }}
          >
            <a href="#" onClick={(e) => e.preventDefault()}>
              {gift ? __("Select Gift") : __("Book Now")}
            </a>
          </div>
        )}
      </ServiceCard>
    );
  };

  // total_guests mode: − / + on a slot row sets the guest count and selects
  // that slot (switching slots starts again from 0).
  const changeSlotQuantity = (item, delta) => {
    if (
      isPopupBookingDisabled ||
      item?.slot_type !== "active" ||
      Number(item.capacity_left) <= 0
    )
      return;
    const current = slot === item.time_slot ? Number(book) || 0 : 0;
    const next = current + delta;
    if (next < 0) return;
    if (next > Number(item.capacity_left)) {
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
    if (slot !== item.time_slot) {
      participantDefaultsKey.current = null;
      setParticipants({});
      setParticipantBreakdown({});
      setParticipantConfig(null);
      setParticipantError("");
    }
    setCurrentItem(item);
    setSlot(item.time_slot);
    setBook(next);
    setSelectedSlotContext({
      serviceId: serviceid,
      bundleId: normalizeBundleId(bundleId),
      virtualServiceId,
    });
  };

  const selectServiceTimeSlot = (item) => {
    if (
      isPopupBookingDisabled ||
      item?.slot_type !== "active" ||
      Number(item.capacity_left) <= 0
    )
      return;
    if (slot !== item.time_slot) {
      participantDefaultsKey.current = null;
      setParticipants({});
      setParticipantBreakdown({});
      setParticipantConfig(null);
      setParticipantError("");
      setBook(0);
    }
    setCurrentItem(item);
    setSlot(item.time_slot);
    setSelectedSlotContext({
      serviceId: serviceid,
      bundleId: normalizeBundleId(bundleId),
      virtualServiceId,
    });
  };

  const changeParticipantCount = (categoryKey, delta) => {
    if (isPopupBookingDisabled || !participantConfigReady) return;
    const category = participantCategories.find(
      (item) => item.key === categoryKey,
    );
    if (!category || category.disabled) return;
    const nextCount = (Number(participants[categoryKey]) || 0) + delta;
    if (nextCount < 0) return;
    const nextParticipants = { ...participants, [categoryKey]: nextCount };
    let nextBreakdown = participantBreakdown;
    // Removing a visitor from a broken-down category also removes them from
    // the last age band that has someone, so the breakdown never exceeds it.
    if (
      category.needsBreakdown &&
      getBreakdownTotal(category, participantBreakdown) > nextCount
    ) {
      const band = [...category.bands]
        .reverse()
        .find((item) => (Number(participantBreakdown[item.key]) || 0) > 0);
      if (band) {
        nextBreakdown = {
          ...participantBreakdown,
          [band.key]: Number(participantBreakdown[band.key]) - 1,
        };
      }
    }
    const nextSelection = getCategoryParticipantSelection(
      participantConfig,
      participantCategories,
      nextParticipants,
      nextBreakdown,
      selectedSlotCapacity,
      detailCapacity,
    );
    if (
      delta > 0 &&
      (nextSelection.total > nextSelection.maximum ||
        nextSelection.counting > nextSelection.physicalCapacity)
    )
      return;
    setParticipants(nextParticipants);
    setParticipantBreakdown(nextBreakdown);
    setBook(nextSelection.total);
  };

  // Assign a visitor of a broken-down category to one of its age bands.
  const changeParticipantBand = (category, bandKey, delta) => {
    if (isPopupBookingDisabled || !participantConfigReady) return;
    const band = category.bands.find((item) => item.key === bandKey);
    if (!band || band.disabled) return;
    const nextValue = (Number(participantBreakdown[bandKey]) || 0) + delta;
    if (nextValue < 0) return;
    if (
      delta > 0 &&
      getBreakdownTotal(category, participantBreakdown) >=
        (Number(participants[category.key]) || 0)
    )
      return;
    setParticipantBreakdown({ ...participantBreakdown, [bandKey]: nextValue });
  };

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

    const directSchedule = candidates.find(
      (candidate) =>
        candidate &&
        Array.isArray(candidate.components) &&
        Object.prototype.hasOwnProperty.call(candidate, "bookable"),
    );
    if (directSchedule) {
      return {
        ...directSchedule,
        bundle_capacity_left:
          responseData?.data?.bundle_capacity_left ??
          responseData?.bundle_capacity_left ??
          directSchedule.bundle_capacity_left,
      };
    }

    const dateSlotCollections = [
      responseData?.date_slots,
      responseData?.data?.date_slots,
    ];
    for (const collection of dateSlotCollections) {
      const matchingDateSlot = collection?.find(
        (dateSlot) => dateSlot?.date === moment(date).format("YYYY-MM-DD"),
      );
      if (matchingDateSlot?.slots?.bundle_time_slots) {
        return matchingDateSlot.slots.bundle_time_slots;
      }
    }

    return null;
  };

  const getDefaultBundleTab = (component) => {
    if (component?.available_slots?.morning?.length) return "morning";
    if (component?.available_slots?.afternoon?.length) return "afternoon";
    return "all";
  };

  // Reopened bundle: send all saved component slots to
  // /bundle-component-schedule at once. If the server still accepts every one,
  // show the picker with them selected; otherwise leave it empty as before.
  const restoreBundleSlots = async ({
    serviceId,
    bundle,
    requestDate,
    savedSlots,
    daySchedule,
  }) => {
    const token = bundleRestoreTokenRef.current;
    const orderedSlots = [...savedSlots].sort(
      (a, b) => Number(a?.component_position) - Number(b?.component_position),
    );
    setBundleScheduleLoading(true);
    try {
      const { data: responseData } = await axiosInstance.post(
        "/bundle-component-schedule",
        {
          service_id: serviceId,
          bundle_id: bundle,
          date: requestDate,
          total_service_booking: 1,
          time_slot: orderedSlots[orderedSlots.length - 1]?.slot_label,
          selected_component_slots: orderedSlots,
        },
      );
      if (token !== bundleRestoreTokenRef.current) return;
      const nextSchedule = getBundleScheduleFromResponse(responseData);
      if (!nextSchedule) return;
      const restoredSlots =
        Array.isArray(nextSchedule.selected_component_slots) &&
        nextSchedule.selected_component_slots.length > 0
          ? nextSchedule.selected_component_slots
          : orderedSlots;
      if (restoredSlots.length < orderedSlots.length) return;
      const dayComponents = Array.isArray(daySchedule?.components)
        ? daySchedule.components
        : [];
      setBundleSelectedSlots(restoredSlots);
      setBundleSchedule({
        ...nextSchedule,
        // Selected components keep their slot lists (as when choosing by hand).
        components: nextSchedule.components.map((nextComponent) => {
          if (nextComponent?.state !== "selected") return nextComponent;
          const dayComponent = dayComponents.find(
            (component) =>
              Number(component?.component_position) ===
              Number(nextComponent?.component_position),
          );
          return dayComponent
            ? {
                ...nextComponent,
                available_slots: dayComponent.available_slots,
              }
            : nextComponent;
        }),
      });
      setExpandedBundlePosition(Number(nextSchedule.active_position) || 0);
    } catch (error) {
      // Saved slots no longer valid: the picker simply starts empty.
      console.error("Unable to restore the bundle slots.", error);
    } finally {
      if (token === bundleRestoreTokenRef.current) {
        setBundleScheduleLoading(false);
      }
    }
  };

  const selectBundleComponentSlot = async (component, slotItem) => {
    if (isPopupBookingDisabled) return;
    if (component?.state === "waiting" || bundleScheduleLoading) return;

    const componentPosition = Number(component?.component_position);
    const selectedSlot = {
      bundle_item_id: component?.bundle_item_id,
      service_id: component?.service_id,
      component_position: componentPosition,
      slot_label: slotItem?.slot_label,
      from: slotItem?.from,
      to: slotItem?.to,
    };
    const nextSelectedSlots = [
      ...selectedBundleComponentSlots.filter(
        (item) => Number(item?.component_position) < componentPosition,
      ),
      selectedSlot,
    ];

    setBundleScheduleLoading(true);
    dispatch(setLoading(true));
    try {
      const { data: responseData } = await axiosInstance.post(
        "/bundle-component-schedule",
        {
          service_id: productDetails.id,
          bundle_id: bundleId,
          date: moment(date).format("YYYY-MM-DD"),
          total_service_booking: bundleQuantity,
          time_slot: slotItem?.slot_label,
          selected_component_slots: nextSelectedSlots,
        },
      );
      const nextSchedule = getBundleScheduleFromResponse(responseData);

      if (!nextSchedule) {
        throw new Error(
          responseData?.message ||
            __("Unable to load the next bundle component"),
        );
      }

      setBundleSelectedSlots(
        Array.isArray(nextSchedule.selected_component_slots) &&
          nextSchedule.selected_component_slots.length > 0
          ? nextSchedule.selected_component_slots
          : nextSelectedSlots,
      );
      setBundleSchedule({
        ...nextSchedule,
        components: nextSchedule.components.map((nextComponent) => {
          if (nextComponent?.state !== "selected") return nextComponent;

          const previousComponent = bundleComponents.find(
            (currentComponent) =>
              Number(currentComponent?.component_position) ===
              Number(nextComponent?.component_position),
          );
          return previousComponent
            ? {
                ...nextComponent,
                available_slots: previousComponent.available_slots,
              }
            : nextComponent;
        }),
      });
      setExpandedBundlePosition(Number(nextSchedule.active_position) || 0);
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

  const bookBundleService = async () => {
    if (isPopupBookingDisabled) return;
    if (!bundleAllSelected || selectedBundleComponentSlots.length === 0) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title:
          bundleTimeSlots?.blocker_message ||
          __("Please choose every bundle component slot"),
      });
      return;
    }

    if (bundleParticipantsBlocking) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "info",
        title: __("Please choose the participants for each included service"),
      });
      return;
    }
    // Re-check the chosen parties against live capacity before pricing.
    if (bundleParticipants.required && !(await bundleParticipants.validate())) {
      return;
    }

    const fetchPrice = async () => {
      const encodedComponentSlots = encodeURIComponent(
        JSON.stringify(selectedBundleComponentSlots),
      );
      let data;
      try {
        ({ data } = await axiosInstance(
          `/price-format?service_id=${productDetails.id}&capacity=${bundleQuantity}&date=${moment(
            date,
          ).format(
            "YYYY-MM-DD",
          )}&extra_id=null&extra_capacity=0&extra_types=&is_bundle=true&bundle_id=${bundleId}&service_option_id=${selectedServiceOptionId}&selected_component_slots=${encodedComponentSlots}&gift=${gift ? true : false}`,
          { method: "get" },
        ));
      } catch (error) {
        // Shown by the shared error handler: the server's message, else the
        // bundle-specific one (instead of the generic "Failed to fetch extras").
        throw {
          data: {
            message:
              error?.data?.message ||
              error?.response?.data?.message ||
              __("Unable to calculate the bundle price"),
          },
        };
      }
      return data;
    };
    const applyPrice = (data) => {
      cartupdate(data);
      dispatch(setTimeslot(""));
      dispatch(setCapacity(bundleQuantity));
      dispatch(setService(serviceid));
    };
    await hasExtra({ fetchPrice, applyPrice });
  };

  const bookserviceRequest = async () => {
    if (!canContinueService) {
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "warning", // 'success', 'error', 'warning', 'info', 'question'
        title: __("Please choose slot and capacity"),
      });
      return;
    }

    if (isVirtualSelection) {
      if (!virtualQuantityValid || virtualParticipantsBlocking) return;
      // Re-check the chosen visitors against live capacity before pricing.
      if (
        virtualParticipants.required &&
        !(await virtualParticipants.validate())
      )
        return;
    } else if (
      book <
      (participantConfig?.quantity_rules?.minimum_quantity ??
        currentitem.min_capacity)
    ) {
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "warning", // 'success', 'error', 'warning', 'info', 'question'
        title: sprintf(
          __("Minimum capacity to book is %s"),
          currentitem.min_capacity,
        ),
      });
      return;
    }

    const fetchPrice = async () => {
      const { data } = await axiosInstance(
        `/price-format?service_id=${
          productDetails.id
        }&capacity=${book}&date=${moment(date).format("YYYY-MM-DD")}&time_slot=${encodeURIComponent(slot)}&extra_id=null&extra_capacity=0&extra_types=&is_bundle=${bundleId > 0 ? true : false}&bundle_id=${bundleId}&service_option_id=${selectedServiceOptionId}&selected_virtual_service_id=${virtualServiceId}&gift=${gift ? true : false}`,
        {
          method: "get",
        },
      );
      return data;
    };
    const applyPrice = (data) => {
      cartupdate(data);
      dispatch(setTimeslot(slot));
      dispatch(setCapacity(book));
      dispatch(setService(serviceid));
    };
    await hasExtra({ fetchPrice, applyPrice });
  };

  const cartupdate = (data) => {
    let cartobj = {};
    if (
      bundleId > 0 &&
      (!data?.data?.bundle_items || !data?.data?.bundle_components)
    ) {
      const pricedBundleComponents =
        [
          data?.data?.bundle_items?.items,
          data?.data?.bundle_components,
          data?.data?.bundle_component_details,
          data?.data?.bundle_details?.components,
          data?.data?.components,
        ].find(Array.isArray) || [];
      const cartBundleComponents = bundleComponents.map((component) => {
        const componentPosition = Number(component?.component_position);
        const selectedComponentSlot = selectedBundleComponentSlots.find(
          (selectedItem) =>
            Number(selectedItem?.component_position) === componentPosition,
        );
        const pricedComponent = pricedBundleComponents.find(
          (pricedItem) =>
            Number(pricedItem?.bundle_item_id ?? pricedItem?.id) ===
              Number(component?.bundle_item_id) ||
            Number(
              pricedItem?.component_position ??
                Number(pricedItem?.item_position) + 1,
            ) === componentPosition,
        );
        const componentAvailableSlots = Object.values(
          component?.available_slots || {},
        )
          .filter(Array.isArray)
          .flat();
        const selectedAvailableSlot = componentAvailableSlots.find(
          (availableSlot) =>
            availableSlot?.slot_label === selectedComponentSlot?.slot_label,
        );
        const componentQuantity =
          (Number(component?.quantity) || 0) * orderBundleQuantity;
        const slotUnitPrice =
          pricedComponent?.item_price ??
          selectedAvailableSlot?.slot_price ??
          pricedComponent?.unit_price ??
          pricedComponent?.price ??
          component?.unit_price ??
          component?.price;
        const slotUnitPriceFormatted =
          pricedComponent?.unit_price_formatted ||
          pricedComponent?.price_formatted ||
          selectedAvailableSlot?.slot_price_formatted ||
          component?.unit_price_formatted ||
          component?.price_formatted ||
          "";
        const calculatedLineTotal = formatCalculatedPrice(
          slotUnitPrice,
          slotUnitPriceFormatted,
          componentQuantity,
        );
        const apiLineTotalFormatted = formatCalculatedPrice(
          pricedComponent?.line_total,
          data?.data?.total_formated,
          1,
        );

        return {
          bundle_item_id: component?.bundle_item_id,
          service_id: component?.service_id,
          component_position: componentPosition,
          component_label: component?.component_label,
          service_name: component?.service_name,
          quantity: componentQuantity,
          date: moment(date).format("YYYY-MM-DD"),
          slot_label: selectedComponentSlot?.slot_label || "",
          from: selectedComponentSlot?.from || "",
          to: selectedComponentSlot?.to || "",
          unit_price: slotUnitPrice,
          unit_price_formatted: slotUnitPriceFormatted,
          line_total_formatted:
            pricedComponent?.line_total_formatted ||
            pricedComponent?.total_formatted ||
            apiLineTotalFormatted ||
            component?.line_total_formatted ||
            component?.total_formatted ||
            calculatedLineTotal ||
            pricedComponent?.line_total ||
            pricedComponent?.total ||
            "",
        };
      });
      const bundleTotals = data?.data?.bundle_items?.totals;

      cartobj = {
        id: data?.data?.service_id || productDetails.id,
        name: productDetails.service_title,
        price: productDetails.svc_price,
        total: data?.data?.service_total,
        total_formatted: data?.data?.service_total,
        slot: "",
        // Used to restore the bundle slots when the popup is reopened.
        date: moment(date).format("YYYY-MM-DD"),
        capacity: data?.data?.service_capacity || orderBundleQuantity,
        bundle_quantity: orderBundleQuantity,
        bundle_id: bundleId,
        selected_component_slots: selectedBundleComponentSlots,
        bundle_components: cartBundleComponents,
        line_key: participantLineKey.current,
        capacity_component_guests: bundleParticipants.required
          ? bundleParticipants.guests
          : {},
        bundle_pricing: bundleTotals
          ? {
              subtotal: bundleTotals.subtotal,
              subtotal_formatted: formatCalculatedPrice(
                bundleTotals.subtotal,
                data?.data?.total_formated,
                1,
              ),
              discount_type: bundleTotals.discount_type,
              discount_value: bundleTotals.discount_value,
              discount_amount: bundleTotals.discount_amount,
              discount_amount_formatted: formatCalculatedPrice(
                bundleTotals.discount_amount,
                data?.data?.total_formated,
                1,
              ),
              final_price: bundleTotals.final_price,
              final_price_formatted:
                data?.data?.service_total || data?.data?.total_formated,
            }
          : null,
      };
    } else {
      cartobj = {
        id: data?.data?.service_id,
        name: productDetails.service_title,
        price: productDetails.svc_price,
        total: data?.data?.service_total,
        total_formatted: data?.data?.service_total,
        slot: slot,
        capacity: data?.data?.service_capacity,
        // Used to restore the slot/quantity when the popup is reopened.
        date: moment(date).format("YYYY-MM-DD"),
        booked_quantity: gift ? giftQuantity : book,
        bundle_id: bundleId > 0 ? bundleId : null,
        product_type: virtualServiceId > 0 ? "virtual_service" : "service",
        product_id: virtualServiceId > 0 ? virtualServiceId : productDetails.id,
        virtual_service_id: virtualServiceId || null,
        selected_virtual_service_id: virtualServiceId || null,
        components: virtualServiceId > 0 ? productDetails.components || [] : [],
        // Band-level counts (e.g. "senior:41-100") for the order summary.
        participants:
          gift || isVirtualSelection || isTotalGuestsMode
            ? null
            : getCategoryBandCounts(
                participantCategories,
                participants,
                participantBreakdown,
              ),
        participant_guests:
          gift || isVirtualSelection || isTotalGuestsMode
            ? []
            : participantSelection.guests,
        participant_configuration:
          gift || isVirtualSelection || isTotalGuestsMode
            ? null
            : participantConfig,
        capacity_component_guests:
          isVirtualSelection && virtualParticipants.required
            ? virtualParticipants.guests
            : {},
        line_key: participantLineKey.current,
      };
    }
    // A newly priced service starts with no extras (chosen on the next step),
    // so a previous extra selection can't stay in the cart or be pre-filled.
    dispatch(setExtra(null));
    dispatch(setExtracapacity(0));
    dispatch(setHasExtras(null));
    // A changed service is a new booking: drop coupons applied to the old one
    // so their discount isn't shown against the new service. Coupons checked
    // on the date screen stay and are applied to this booking at checkout.
    clearBookingCoupons(dispatch);
    dispatch(
      setCart({
        ...cartWithoutCoupons(cart),
        service: [cartobj],
        extra: [],
        total: data?.data?.total,
        total_formatted: data?.data?.total_formated,
        discount: 0,
        subtotal: data?.data?.total_formated,
      }),
    );
  };

  const giftbookserviceRequest = async () => {
    if (giftQuantity < 1) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "warning",
        title: __("Please choose at least 1 quantity"),
      });
      return;
    }

    const fetchPrice = async () => {
      const { data } = await axiosInstance(
        `/price-format?service_id=${productDetails.id}&capacity=${giftQuantity}&date=${moment(
          date,
        ).format(
          "YYYY-MM-DD",
        )}&extra_id=null&extra_capacity=0&extra_types=&is_bundle=${bundleId > 0 ? true : false}&bundle_id=${bundleId}&service_option_id=${selectedServiceOptionId}&selected_virtual_service_id=${virtualServiceId}&gift=${gift ? true : false}`,
        {
          method: "get",
        },
      );
      return data;
    };
    const applyPrice = (data) => {
      cartupdate(data);
      dispatch(setTimeslot(""));
      dispatch(setCapacity(giftQuantity));
      dispatch(setService(serviceid));
    };
    await hasExtra({ fetchPrice, applyPrice });
  };

  // After the service is chosen, /has-extra decides the order:
  //  - extras:    price it (order summary) → extras step, where it's added to
  //               cart together with the extras;
  //  - no extras: /addtocart first → price it → next step. If the server
  //               refuses, nothing is priced into the order summary and the
  //               popup stays open so another slot can be chosen.
  // fetchPrice runs /price-format for the chosen service; applyPrice puts the
  // result in the cart. /price-format does not depend on /has-extra or
  // /addtocart, so it starts together with /has-extra and its result is only
  // applied once the order above allows it.
  const hasExtraRequest = async ({ fetchPrice, applyPrice }) => {
    const selectedComponentSlot = selectedBundleComponentSlots.find(
      (component) => String(component.service_id) === String(serviceid),
    );
    const timeSlot = gift
      ? ""
      : formatExtrasTimeSlot(bundleId > 0 ? selectedComponentSlot : slot);
    dispatch(setLoading(true));
    // Never rejects, so an unused result can't become an unhandled rejection.
    const pricePromise = fetchPrice().then(
      (priceData) => ({ priceData }),
      (priceError) => ({ priceError }),
    );
    const { data } = await cachedGet(
      `/has-extra?date=${moment(date).format(
        "YYYY-MM-DD",
      )}&service_id=${serviceid}&all=${gift ? true : false}&bundle_id=${bundleId}&time_slot=${encodeURIComponent(timeSlot)}&selected_virtual_service_id=${virtualServiceId}`,
    );
    if (data && data.status == 200) {
      dispatch(setHasExtras(Boolean(data.has_extra)));
      if (data.has_extra) {
        const { priceData, priceError } = await pricePromise;
        if (priceError) throw priceError;
        applyPrice(priceData);
        setVisible(false);
        dispatch(setStep("extrastep"));
        dispatch(setLoading(false));
      } else {
        const added = await addtocart();
        if (!added) return;
        // /addtocart returns the booking's price (the amount checkout charges),
        // so /price-format isn't waited for. Bundles still use /price-format:
        // the summary needs its per-component bundle_items breakdown.
        const bookingPricing =
          bundleId === 0 && added?.pricing?.total_formated !== undefined
            ? added.pricing
            : null;
        const { priceData, priceError } = bookingPricing
          ? { priceData: { status: 200, data: bookingPricing } }
          : await pricePromise;
        if (priceError) {
          // Booked; only the order summary refresh failed.
          console.error("Unable to update the order summary.", priceError);
        } else {
          try {
            applyPrice(priceData);
          } catch (error) {
            console.error("Unable to update the order summary.", error);
          }
        }
        setVisible(false);
        dispatch(setLoading(false));
        dispatch(
          setStep(gift && !opendatepurchase ? "customizestep" : "checkoutstep"),
        );
      }
    } else {
      dispatch(setLoading(false));
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "error", // 'success', 'error', 'warning', 'info', 'question'
        title: __("Failed to fetch extras"),
      });
    }
  };

  const addtocartRequest = async () => {
    dispatch(setLoading(true));
    const { data } = await axiosInstance.post(`/addtocart`, {
      ...(!gift &&
      bundleId === 0 &&
      virtualServiceId === 0 &&
      participantSelection.guests.length > 0
        ? {
            capacity_line_key: participantLineKey.current,
            capacity_guests: participantSelection.guests,
          }
        : {}),
      ...(!gift && bundleId > 0 && bundleParticipants.required
        ? {
            capacity_line_key: participantLineKey.current,
            capacity_component_guests: bundleParticipants.guests,
          }
        : {}),
      ...(isVirtualSelection && virtualParticipants.required
        ? {
            capacity_line_key: participantLineKey.current,
            capacity_component_guests: virtualParticipants.guests,
          }
        : {}),
      service_id: serviceid,
      date: moment(date).format("YYYY-MM-DD"),
      total_service_booking:
        bundleId > 0 ? orderBundleQuantity : gift ? giftQuantity : book,
      time_slot: slot,
      extra_svc_ids: [],
      extra_types: null,
      no_of_persons: 0,
      gift,
      ...(opendatepurchase
        ? { is_open_date_purchase: true, purchase_kind: "open_date" }
        : {}),
      selected_bundle_id: bundleId > 0 ? bundleId : null,
      selected_virtual_service_id: virtualServiceId || null,
      selected_component_slots:
        bundleId > 0 ? selectedBundleComponentSlots : [],
      option_value_ids:
        selectedServiceOptionId > 0 ? selectedServiceOptionId : null,
      // Releases the places the payment step held for the booking this one
      // replaces, so they don't count against it.
      ...(!gift && bookingKey ? { previous_booking_key: bookingKey } : {}),
    });
    if (data && data.status == 200 && data.data.booking_string) {
      dispatch(setBookingkey(data.data.booking_string));
      // Truthy; carries data.pricing (the booking's price) when the API sends it.
      return data.data;
    }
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
  };

  // Every API step below can fail (network, 5xx, nonce refresh failure). Without a
  // guard the rejected promise leaves the fullscreen loader on forever.
  const guardRequest =
    (request, fallbackMessage) =>
    async (...args) => {
      try {
        return await request(...args);
      } catch (error) {
        console.error(fallbackMessage, error);
        setLoadingske(false);
        setDetailsPending(false);
        dispatch(setLoading(false));
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "error",
          titleText: toPlainText(
            error?.data?.message ||
              error?.response?.data?.message ||
              fallbackMessage,
          ),
        });
        return undefined;
      }
    };
  const fetchProductsByDate = guardRequest(
    fetchProductsByDateRequest,
    __("Unable to load services for the selected date"),
  );
  const servicedetail = guardRequest(
    servicedetailRequest,
    __("Unable to load service details"),
  );
  const getslotavailabilitycalendar = guardRequest(
    getslotavailabilitycalendarRequest,
    __("Unable to load slot availability"),
  );
  const bookservice = guardRequest(
    bookserviceRequest,
    __("Unable to calculate the price"),
  );
  const giftbookservice = guardRequest(
    giftbookserviceRequest,
    __("Unable to calculate the price"),
  );
  const hasExtra = guardRequest(hasExtraRequest, __("Failed to fetch extras"));
  const addtocart = guardRequest(
    addtocartRequest,
    __("Unable to add the service to the cart"),
  );

  const displayedProducts =
    selectedCategory === "all"
      ? products
      : products.filter((p) =>
          getProductCategoryNames(p).includes(selectedCategory),
        );

  const selectedDate = moment(date).format("YYYY-MM-DD");
  const slotObj = dateslot.find((s) => s?.date === selectedDate);
  const bundleTimeSlots =
    bundleSchedule || slotObj?.slots?.bundle_time_slots || null;
  const bundleComponents = Array.isArray(bundleTimeSlots?.components)
    ? bundleTimeSlots.components
    : [];
  const selectedBundleComponentSlots =
    Array.isArray(bundleTimeSlots?.selected_component_slots) &&
    bundleTimeSlots.selected_component_slots.length > 0
      ? bundleTimeSlots.selected_component_slots
      : bundleSelectedSlots;
  const bundleAllSelected =
    !isPopupBookingDisabled &&
    Boolean(
      bundleTimeSlots?.bookable ||
      (Number(bundleTimeSlots?.total_count) > 0 &&
        selectedBundleComponentSlots.length >=
          Number(bundleTimeSlots?.total_count)),
    );
  const maxBundleQuantity = Math.max(
    1,
    Number(bundleTimeSlots?.bundle_capacity_left) || 1,
  );
  const openBundlePosition =
    expandedBundlePosition ?? (Number(bundleTimeSlots?.active_position) || 0);

  const shouldShowCategoryFilter =
    !skeloading &&
    categories.length >= 2 &&
    (isDesktop ? products.length >= 9 : products.length >= 6);

  const isBundleSelection = normalizeBundleId(bundleId) > 0;

  // Once every bundle component has a slot, load the participant rules for each
  // component (POST bm-capacity/v1/services/{id}/component-participants).
  const bundleParticipants = useBundleParticipants(
    isBundleSelection && showBundleSlots && bundleAllSelected && !gift
      ? buildBundleParticipantsRequest({
          serviceId: serviceid,
          bundleId: normalizeBundleId(bundleId),
          date: moment(date).format("YYYY-MM-DD"),
          quantity: bundleQuantity,
          componentSlots: selectedBundleComponentSlots,
          lineKey: participantLineKey.current,
        })
      : null,
  );
  const bundleParticipantsBlocking =
    bundleParticipants.visible &&
    (bundleParticipants.loading ||
      bundleParticipants.checking ||
      Boolean(bundleParticipants.error) ||
      (bundleParticipants.required && !bundleParticipants.valid));

  // Gift quantities Core accepts for this product (service-details
  // gift_quantity_rules). Empty = rules unknown: fall back to any quantity ≥ 1.
  const giftAllowedQuantities = [
    ...new Set(
      (productDetails?.gift_quantity_rules?.allowed_quantities || [])
        .map(Number)
        .filter((quantity) => Number.isInteger(quantity) && quantity > 0),
    ),
  ].sort((a, b) => a - b);
  const giftAllowedKey = giftAllowedQuantities.join(",");
  const giftDefaultQuantity = Number(
    productDetails?.gift_quantity_rules?.default_quantity,
  );
  const giftMinQuantity = giftAllowedQuantities[0] ?? 1;
  const giftMaxQuantity = giftAllowedQuantities.length
    ? giftAllowedQuantities[giftAllowedQuantities.length - 1]
    : Infinity;

  // Start on an allowed quantity whenever a product's rules load.
  useEffect(() => {
    const allowed = giftAllowedKey ? giftAllowedKey.split(",").map(Number) : [];
    if (allowed.length === 0) return;
    setGiftQuantity((quantity) =>
      allowed.includes(Number(quantity))
        ? quantity
        : allowed.includes(giftDefaultQuantity)
          ? giftDefaultQuantity
          : allowed[0],
    );
    // productDetails: the quantity resets to 1 on every product load.
  }, [giftAllowedKey, giftDefaultQuantity, productDetails]);

  const updateGiftQuantity = (type) => {
    setGiftQuantity((prev) => {
      const current = Number(prev) || 1;
      // Step to the next/previous allowed quantity (they may not be 1 apart).
      if (giftAllowedQuantities.length > 0) {
        if (type === "minus") {
          const lower = giftAllowedQuantities.filter((q) => q < current);
          return lower.length ? lower[lower.length - 1] : giftMinQuantity;
        }
        return (
          giftAllowedQuantities.find((q) => q > current) ?? giftMaxQuantity
        );
      }
      if (type === "minus") {
        return Math.max(1, current - 1);
      }
      return current + 1;
    });
  };

  const markServiceImageLoaded = (id) => {
    setLoadedServiceImages((prev) => {
      if (prev[id]) return prev;
      return { ...prev, [id]: true };
    });
  };

  const selectServiceOption = (option) => {
    const optionId = normalizeBundleId(option?.id);
    setSelectedServiceOptionId(optionId);
    dispatch(
      setCart({
        ...cart,
        service_option: optionId,
        service_option_details: option,
      }),
    );
  };

  // Auto-select the first tab that has available slots
  useEffect(() => {
    if (!slotObj) return;
    const slots = slotObj?.slots;
    if (hideSlotbar) {
      setSlotVisible("all");
    } else if (slots?.single_time_slot?.slot_type) {
      setSlotVisible("all");
    } else if (slots?.morning && slots.morning.length > 0) {
      setSlotVisible("morning");
    } else if (slots?.afternoon && slots.afternoon.length > 0) {
      setSlotVisible("afternoon");
    } else {
      setSlotVisible("all");
    }
  }, [slotObj, hideSlotbar]);

  useEffect(() => {
    setBundleQuantity((quantity) =>
      Math.min(Math.max(1, quantity), maxBundleQuantity),
    );
  }, [maxBundleQuantity]);

  return (
    <div
      className="fx-leftcontentbox"
      style={{
        display: props.popupOnly
          ? "none"
          : step === "servicesstep"
            ? "block"
            : "none",
      }}
    >
      <div
        className={`fx-top-box-tab-content${fixedViewType ? " fx-view-toggle-hidden" : ""}`}
      >
        {!redeemBooking &&
          props.stepsVisibility?.step_2_title_visible == "true" && (
            <h1
              className="fx-all-main-heading"
              style={{
                display:
                  props.mobileHeading == "false" && !isDesktop
                    ? "none"
                    : "block",
              }}
            >
              {props.stepTitles?.step_2_title ||
                __("What experience are you looking for?")}{" "}
            </h1>
          )}
        {/* Category filter toggle button + dropdown */}
        {/* Category filter pills */}
        {shouldShowCategoryFilter && (
          <div className="fx-category-pills-row">
            {showCategoryScrollControls && (
              <button
                type="button"
                className="fx-category-scroll-arrow"
                onClick={() => scrollCategoryPills("left")}
                disabled={!canScrollCategoryLeft}
                aria-label={__("Scroll categories left")}
              >
                <i className="pi pi-chevron-left"></i>
              </button>
            )}

            <div className="fx-category-pills-bar" ref={categoryPillsRef}>
              <button
                className={`fx-category-pill${selectedCategory === "all" ? " fx-category-pill-active" : ""}`}
                onClick={() => setSelectedCategory("all")}
              >
                {__("All")}
              </button>
              {categories.map((cat, idx) => (
                <button
                  key={idx}
                  className={`fx-category-pill${selectedCategory === cat ? " fx-category-pill-active" : ""}`}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            {showCategoryScrollControls && (
              <button
                type="button"
                className="fx-category-scroll-arrow"
                onClick={() => scrollCategoryPills("right")}
                disabled={!canScrollCategoryRight}
                aria-label={__("Scroll categories right")}
              >
                <i className="pi pi-chevron-right"></i>
              </button>
            )}
          </div>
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
        <div
          className={`fx-no-data ${
            !skeloading && products.length == 0 ? "show" : "hide"
          }`}
        >
          {__("No services found")}
        </div>

        <div
          className={
            isVisible == "grid" && !skeloading
              ? "fx-tabcontent selected"
              : "fx-tabcontent"
          }
        >
          <div className="fx-servicecontainer">
            {displayedProducts.length > 0 &&
              displayedProducts.map((product, p1) => {
                return (
                  <ServiceCard
                    product={product}
                    className={getServiceCardClassName(product)}
                    key={p1}
                    onClick={() => openProductDetails(product)}
                    decoration={renderBundleTooltip(product)}
                    showCategory={props.categoryLabelVisibility == "true"}
                    imageLoaded={Boolean(loadedServiceImages[product.id])}
                    onImageLoad={() => markServiceImageLoaded(product.id)}
                  >
                    <p className="price">
                      <span
                        className="fx-price-form"
                        style={{ display: gift ? "none" : "block" }}
                      >
                        {__("from")}
                      </span>
                      <span className="fx-price-one">
                        {decodeHtml(product.svc_price).split(",")[0]}
                      </span>
                      {parsePriceToNumber(product.svc_default_price) >
                        parsePriceToNumber(product.svc_price) && (
                        <span className="fx-price-two">
                          {decodeHtml(product.svc_default_price).split(",")[0]}
                        </span>
                      )}
                      {props.showBookNowButton !== "true" && (
                        <i className="pi pi-chevron-right"></i>
                      )}
                    </p>

                    {props.showBookNowButton == "true" && (
                      <div
                        className="booknowbtn"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openProductDetails(product);
                        }}
                      >
                        <a href="#" onClick={(e) => e.preventDefault()}>
                          {gift ? __("Select Gift") : __("Book Now")}
                        </a>
                      </div>
                    )}
                  </ServiceCard>
                );
              })}
          </div>
        </div>
        <div
          className={
            isVisible == "list" && !skeloading
              ? "fx-tabcontent selected"
              : "fx-tabcontent"
          }
        >
          {displayedProducts.length > 0 &&
            displayedProducts.map((product, p2) => {
              return (
                <div
                  className={getListCardClassName(product)}
                  key={p2}
                  onClick={() => openProductDetails(product)}
                >
                  <div className="fx-servicepicboxlist">
                    <div className="fx-list-img-box">
                      {!loadedServiceImages[product.id] && (
                        <div className="fx-image-loader"></div>
                      )}
                      <img
                        src={product.svc_img}
                        alt={product.service_title || product.service_name}
                        onLoad={() => markServiceImageLoaded(product.id)}
                        onError={() => markServiceImageLoaded(product.id)}
                      />
                    </div>
                    {renderBundleTooltip(product)}
                    {props.categoryLabelVisibility == "true" && (
                      <span className="fx-servicepiccontentbox">
                        {product.category_name}
                      </span>
                    )}
                  </div>
                  <div className="fx-servicecontentboxlist">
                    <div className="list-view-text-content">
                      {/* List view has room for the full name (service_name is truncated by the API). */}
                      <h4>{product.service_title || product.service_name}</h4>
                      <p>{product.svc_short_desc}</p>
                    </div>
                    <p className="price">
                      <span
                        className="fx-price-form"
                        style={{ display: gift ? "none" : "block" }}
                      >
                        {__("from")}
                      </span>
                      <span className="fx-price-one">
                        {decodeHtml(product.svc_price).split(",")[0]}
                      </span>
                      {parsePriceToNumber(product.svc_default_price) >
                        parsePriceToNumber(product.svc_price) && (
                        <span className="fx-price-two">
                          {decodeHtml(product.svc_default_price).split(",")[0]}
                        </span>
                      )}
                      <i className="pi pi-chevron-right"></i>
                    </p>
                    {/* <span
                      className="booknowbtn"
                      onClick={() => servicedetail(product.id)}
                    >
                      {gift ? "Select Gift" : "fr"}
                    </span> */}
                  </div>
                </div>
              );
            })}
        </div>

        <div
          className={
            isVisible == "slider" && !skeloading
              ? "fx-tabcontent selected"
              : "fx-tabcontent"
          }
        >
          <div className="slider responsive">
            {!isDesktop ? (
              <div className="fx-mobile-swipe-carousel">
                {displayedProducts.map((product, idx) => (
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
                  className={`fx-desktop-swipe-carousel${displayedProducts.length < 4 ? " fx-dswipe-few" : ""}`}
                  ref={desktopCarouselRef}
                  onMouseEnter={() => setIsDesktopCarouselHovered(true)}
                  onMouseLeave={() => setIsDesktopCarouselHovered(false)}
                >
                  {displayedProducts.map((product, idx) => (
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
        <div
          className="fx-bottom-bar"
          style={{
            display:
              step === "servicesstep" && serviceID && !skeloading
                ? "block"
                : "none",
          }}
        >
          <input
            type="submit"
            className="btn-primary fx-continue"
            value={__("Continue")}
            onClick={() => dispatch(setStep("extrastep"))}
          />
        </div>
        <Dialog
          visible={visible}
          onHide={() => {
            if (!visible) return;
            setShowBundleSlots(false);
            setVisible(false);
          }}
          maximizable
          // style={{ width: "50vw" }}
          // breakpoints={{ "960px": "75vw", "641px": "100vw" }}
          className="fx-booking fx-main-modal-box"
          contentClassName="fx-expand-details-popup"
        >
          <div
            className="fx-overlay"
            style={{
              opacity: visible ? 1 : 0,
              visibility: visible ? "visible" : "hidden",
            }}
          >
            <div className="fx-popup">
              {serviceOptionList.length > 0 && !serviceOptionsConfirmed && (
                <div className="fx-service-details-content-box">
                  <h1>{__("Service Variant")}</h1>
                  {serviceOptionChoices?.description && (
                    <div className="fx-info-box">
                      <span className="fx-info-icon">i</span>
                      <span>{serviceOptionChoices.description}</span>
                    </div>
                  )}

                  <div className="fx-service-grid">
                    {serviceOptionList.map((option) => {
                      const optionId = normalizeBundleId(option?.id);
                      const isSelected = optionId === selectedServiceOptionId;
                      return (
                        <label className="fx-service-card" key={optionId}>
                          <input
                            type="radio"
                            name="service-option"
                            checked={isSelected}
                            onChange={() => selectServiceOption(option)}
                          />
                          <h3 className="fx-service-title">
                            {decodeHtml(option?.name || __("Option"))}
                          </h3>
                          <div className="fx-service-description-box">
                            {/* Always render, even when empty, so option cards line up. */}
                            <p className="fx-service-description">
                              {decodeHtml(option?.description || "")}
                            </p>
                          </div>
                          <div className="fx-service-price">
                            {option?.effective_price_display ||
                              decodeHtml(String(option?.effective_price ?? ""))}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="fx-service-option-continue"
                    onClick={() => setServiceOptionsConfirmed(true)}
                  >
                    {__("Continue")}
                  </button>
                </div>
              )}
              {(serviceOptionList.length === 0 || serviceOptionsConfirmed) && (
                <>
                  <div
                    className="fx-service-details-popup"
                    style={{
                      display:
                        isBundleSelection && showBundleSlots
                          ? "none"
                          : undefined,
                    }}
                  >
                    <div className="fx-leftpopup">
                      {serviceOptionList.length > 0 && (
                        <button
                          type="button"
                          className="fx-service-option-back"
                          onClick={() => setServiceOptionsConfirmed(false)}
                        >
                          <i
                            className="pi pi-arrow-left"
                            aria-hidden="true"
                          ></i>
                          {__("Back")}
                        </button>
                      )}
                      {productDetails.svc_img && (
                        <div className="fix-maximiz-popup-img">
                          <img
                            src={productDetails.svc_img}
                            alt={productDetails.service_title}
                          />
                        </div>
                      )}
                      <span className="fx-servicepiccontentbox">
                        {productDetails.service_title}
                      </span>
                      <p className="fx-pricebox">
                        {decodeHtml(productDetails.svc_price).split(",")[0]}
                      </p>
                    </div>

                    <div
                      className={
                        gift
                          ? "fx-rightpopup-middle fx-rightpopup fx-gift-details-box"
                          : "fx-rightpopup"
                      }
                    >
                      <div
                        className={
                          gift
                            ? "fx-right-box-detsila"
                            : "fx-right-box-detsila fx-right-box-date-calendar-details"
                        }
                      >
                        {gift && (
                          <>
                            <div className="fx-center-content">
                              <h4>{productDetails.service_title}</h4>
                              <a
                                className="close"
                                href="#"
                                onClick={() => setVisible(false)}
                              >
                                &times;
                              </a>

                              <p>
                                <span
                                  className={
                                    readmorecl || gift
                                      ? "fx-expand-readmore"
                                      : "fx-des"
                                  }
                                >
                                  {decodeHtml(productDetails.svc_long_desc)}
                                </span>
                                {productDetails.svc_long_desc != "N/A" &&
                                  (productDetails.svc_long_desc
                                    ?.trim()
                                    .split(/\s+/).length ?? 0) > 25 &&
                                  !gift && (
                                    <span
                                      className="readmore"
                                      onClick={() => setReadmorecl(!readmorecl)}
                                    >
                                      {readmorecl
                                        ? __("Read Less")
                                        : __("Read More")}
                                    </span>
                                  )}
                              </p>
                            </div>
                          </>
                        )}

                        {!gift && (
                          <>
                            <h4>{productDetails.service_title}</h4>
                            <a
                              className="close"
                              href="#"
                              onClick={() => setVisible(false)}
                            >
                              &times;
                            </a>
                            <p>
                              <span
                                className={
                                  readmorecl || gift
                                    ? "fx-expand-readmore"
                                    : "fx-des"
                                }
                              >
                                {decodeHtml(productDetails.svc_long_desc)}
                              </span>
                              {productDetails.svc_long_desc != "N/A" &&
                                (productDetails.svc_long_desc
                                  ?.trim()
                                  .split(/\s+/).length ?? 0) > 25 && (
                                  <span
                                    className="readmore"
                                    onClick={() => setReadmorecl(!readmorecl)}
                                  >
                                    {readmorecl
                                      ? __("Read Less")
                                      : __("Read More")}
                                  </span>
                                )}
                            </p>{" "}
                            <div
                              style={{
                                display: showParticipantStep
                                  ? "none"
                                  : undefined,
                              }}
                            >
                              <p className="datetext">
                                {moment(date).format("MMM YYYY")}
                              </p>
                              <div className="calendarboxbar">
                                {dateslot &&
                                  dateslot.map((slot, k) => (
                                    <div
                                      key={k}
                                      className={
                                        moment(
                                          moment(date).format("YYYY-MM-DD"),
                                        ).isSame(slot.date)
                                          ? "calendarbox active"
                                          : "calendarbox"
                                      }
                                      onClick={() => getslotbydate(slot.date)}
                                    >
                                      {moment(slot.date).format("ddd")}
                                      <br />
                                      <span>
                                        {moment(slot.date).format("DD")}
                                      </span>
                                      <div className="fx-date-progress-bar"></div>
                                    </div>
                                  ))}
                                {/* The whole box opens the calendar, not just the icon. */}
                                <div
                                  className="calendarbox fx-open-calendar-box"
                                  role="button"
                                  tabIndex={0}
                                  aria-label={__("Open Calendar")}
                                  onClick={(e) => {
                                    // Clicks inside the calendar (rendered in a
                                    // portal) bubble here too: ignore them.
                                    if (!e.currentTarget.contains(e.target))
                                      return;
                                    if (
                                      e.target.closest?.(
                                        "#fx-calendarContainer",
                                      )
                                    )
                                      return;
                                    if (isDesktop) op.current?.toggle(e);
                                    else setCalendarVisible(true);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.target !== e.currentTarget) return;
                                    if (e.key !== "Enter" && e.key !== " ")
                                      return;
                                    e.preventDefault();
                                    if (isDesktop) op.current?.toggle(e);
                                    else setCalendarVisible(true);
                                  }}
                                >
                                  <i
                                    className="pi pi-calendar"
                                    id="fx-openCalendar"
                                    aria-hidden="true"
                                  ></i>

                                  <div id="fx-calendarContainer">
                                    {isDesktop ? (
                                      <OverlayPanel
                                        ref={op}
                                        className="fx-calendar-box"
                                      >
                                        <CalendarPage
                                          inline
                                          value={date}
                                          onChange={(e) => {
                                            dispatch(setDate(dayKey(e.value)));
                                            op.current.hide();
                                          }}
                                          dateTemplate={dateTemplate}
                                          disabledDates={disabledDates}
                                          handleMonthChange={handleMonthChange}
                                        />
                                      </OverlayPanel>
                                    ) : (
                                      <Calendarsidebar
                                        visible={calendarVisible}
                                        onHide={() => setCalendarVisible(false)}
                                        position="bottom"
                                        className="fx-calendar-sidebar"
                                      >
                                        <CalendarPage
                                          inline
                                          value={date}
                                          onChange={(e) => {
                                            dispatch(setDate(dayKey(e.value)));
                                            setCalendarVisible(false);
                                          }}
                                          dateTemplate={dateTemplate}
                                          disabledDates={disabledDates}
                                          handleMonthChange={handleMonthChange}
                                        />
                                      </Calendarsidebar>
                                    )}
                                  </div>
                                </div>
                              </div>
                              {bundleId > 0 && (
                                <div className="fx-bundle-box">
                                  <div className="fx-bundle-title">
                                    <svg
                                      className="fx-bundle-icon"
                                      viewBox="0 0 24 24"
                                      fill="currentColor"
                                    >
                                      <path d="M20 7h-3.17l-1.41-1.41A1.98 1.98 0 0 0 14 5h-4c-.7 0-1.3.3-1.42.59L7.17 7H4a2 2 0 0 0-2 2v9c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2Zm-8 9a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" />
                                    </svg>

                                    <span>
                                      {__("What's included in this bundle")}
                                    </span>
                                  </div>

                                  {bundleComponents.map((component, index) => (
                                    <div
                                      className="fx-bundle-item"
                                      key={
                                        component?.bundle_item_id ??
                                        `${component?.service_id ?? "component"}-${index}`
                                      }
                                    >
                                      <h3 className="fx-bundle-item-title">
                                        {decodeHtml(
                                          component?.component_label || "",
                                        )}
                                      </h3>
                                      <p className="fx-bundle-item-description">
                                        <span>
                                          {decodeHtml(
                                            component?.service_name || "",
                                          )}
                                        </span>
                                        <span>
                                          {decodeHtml(
                                            component?.quantity_label || "",
                                          )}
                                        </span>
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {bundleId == 0 && isTotalGuestsMode && (
                                <ServiceSlotQuantity
                                  availability={slotObj?.slots}
                                  selectedSlot={slot}
                                  quantity={book}
                                  tab={slotVisible}
                                  onTabChange={setSlotVisible}
                                  hideTabs={hideSlotbar}
                                  onChange={changeSlotQuantity}
                                  disabled={isPopupBookingDisabled}
                                  fallbackPrice={productDetails.svc_price}
                                />
                              )}
                              {bundleId == 0 && !isTotalGuestsMode && (
                                <ServiceSlotSelection
                                  availability={slotObj?.slots}
                                  selectedSlot={slot}
                                  tab={slotVisible}
                                  onTabChange={setSlotVisible}
                                  hideTabs={hideSlotbar}
                                  onSelect={selectServiceTimeSlot}
                                  disabled={isPopupBookingDisabled}
                                  fallbackPrice={productDetails.svc_price}
                                  showCapacityLeft={showCapacityLeft}
                                />
                              )}
                            </div>
                            {showParticipantStep &&
                              bundleId === 0 &&
                              isVirtualSelection && (
                                <VirtualServiceParticipants
                                  slot={slot}
                                  price={decodeHtml(
                                    String(
                                      currentitem.slot_price_formatted ||
                                        currentitem.formatted_price ||
                                        productDetails.svc_price ||
                                        "",
                                    ),
                                  )}
                                  quantity={book}
                                  minQuantity={virtualMinQuantity}
                                  maxQuantity={virtualMaxQuantity}
                                  onQuantityChange={(next) =>
                                    setBook(
                                      Math.min(
                                        virtualMaxQuantity,
                                        Math.max(virtualMinQuantity, next),
                                      ),
                                    )
                                  }
                                  onBack={() => setShowParticipantStep(false)}
                                  disabled={isPopupBookingDisabled}
                                  selection={virtualParticipants}
                                />
                              )}
                            {showParticipantStep &&
                              bundleId === 0 &&
                              !isVirtualSelection && (
                                <ServiceParticipants
                                  slot={slot}
                                  price={decodeHtml(
                                    String(
                                      currentitem.slot_price_formatted ||
                                        currentitem.formatted_price ||
                                        productDetails.svc_price ||
                                        "",
                                    ),
                                  )}
                                  categories={participantCategories}
                                  counts={participants}
                                  breakdown={participantBreakdown}
                                  onCategoryChange={changeParticipantCount}
                                  onBandChange={changeParticipantBand}
                                  onBack={() => setShowParticipantStep(false)}
                                  disabled={
                                    isPopupBookingDisabled ||
                                    !participantConfigReady
                                  }
                                  loading={
                                    participantLoading ||
                                    (!participantConfigReady &&
                                      !participantError)
                                  }
                                  error={participantError}
                                  onRetry={() =>
                                    setParticipantRetry((retry) => retry + 1)
                                  }
                                  maxQuantity={participantSelection.maximum}
                                  counting={participantSelection.counting}
                                  physicalCapacity={
                                    participantSelection.physicalCapacity
                                  }
                                  quote={participantQuote}
                                  total={book}
                                  validQuantity={validParticipantQuantity}
                                  quantityMessage={participantQuantityMessage}
                                />
                              )}
                          </>
                        )}
                      </div>

                      {gift && (
                        <div className="fx-common  fx-gift-quantity-box">
                          {/* <h5>Quantity</h5> */}
                          <div className="fx-quantitybox">
                            <button
                              type="button"
                              className="decrement"
                              disabled={giftQuantity <= giftMinQuantity}
                              onClick={() => updateGiftQuantity("minus")}
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={giftMinQuantity}
                              max={
                                Number.isFinite(giftMaxQuantity)
                                  ? giftMaxQuantity
                                  : undefined
                              }
                              value={giftQuantity}
                              readOnly
                            />
                            <button
                              type="button"
                              className="increment"
                              disabled={giftQuantity >= giftMaxQuantity}
                              onClick={() => updateGiftQuantity("add")}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}

                      {bundleId > 0 && !gift && (
                        <div className="fx-popup-rightslot-continuebtn">
                          <div
                            className={`continuebtn fx-bundle-cnt${isPopupBookingDisabled ? " fx-disable-button" : ""}`}
                            aria-disabled={isPopupBookingDisabled}
                            onClick={() => {
                              if (!isPopupBookingDisabled)
                                setShowBundleSlots(true);
                            }}
                          >
                            {__("Continue")}
                          </div>
                        </div>
                      )}
                      {bundleId == 0 && !gift && (
                        <div className="fx-popup-rightslot-continuebtn fx-service-step-footer">
                          {showParticipantStep && (
                            <button
                              type="button"
                              className="fx-service-back-to-slots"
                              onClick={() => setShowParticipantStep(false)}
                            >
                              {__("Back to Slots")}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={
                              showParticipantStep || isTotalGuestsMode
                                ? !canContinueService
                                : !canContinueToParticipants
                            }
                            className={`continuebtn${(showParticipantStep || isTotalGuestsMode ? canContinueService : canContinueToParticipants) ? "" : " fx-disable-button"}`}
                            onClick={() => {
                              // total_guests: book straight from the slot list.
                              if (showParticipantStep || isTotalGuestsMode) {
                                bookservice();
                              } else if (canContinueToParticipants) {
                                // Virtual services start at the slot's minimum quantity.
                                if (
                                  isVirtualSelection &&
                                  !virtualQuantityValid
                                ) {
                                  setBook(
                                    Math.min(
                                      virtualMaxQuantity,
                                      virtualMinQuantity,
                                    ),
                                  );
                                }
                                setShowParticipantStep(true);
                              }
                            }}
                          >
                            {__("Continue")}
                          </button>
                        </div>
                      )}
                      {gift && (
                        <div
                          className="continuebtn"
                          onClick={() => giftbookservice()}
                        >
                          {__("Continue")}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
              <div
                className="fx-slot-bundle-modal-box fx-service-bundle-slots"
                style={{
                  display:
                    isBundleSelection && showBundleSlots ? undefined : "none",
                }}
              >
                <div className="fx-booking-modal-header">
                  <div className="fx-bundle-modal-heading">
                    <h2 className="fx-booking-modal-title">
                      {decodeHtml(bundleTimeSlots?.title || __("Bundle slots"))}
                    </h2>
                    <p>{decodeHtml(bundleTimeSlots?.description || "")}</p>
                  </div>
                  <div className="fx-bundle-header-actions">
                    <span className="fx-bundle-progress">
                      {decodeHtml(bundleTimeSlots?.progress || "")}
                    </span>
                  </div>
                </div>

                <div className="fx-booking-modal-content">
                  <div className="fx-service-slots-details">
                    {bundleComponents.map((component, index) => {
                      const position = Number(component?.component_position);
                      const componentQuantity = Number(component?.quantity);
                      const componentQuantityLabel = Number.isFinite(
                        componentQuantity,
                      )
                        ? sprintf(
                            __("Quantity: %s"),
                            componentQuantity * bundleQuantity,
                          )
                        : component?.quantity_label || "";
                      const selectedComponentSlot =
                        selectedBundleComponentSlots.find(
                          (item) =>
                            Number(item?.component_position) === position,
                        );
                      const selectedSlotLabel =
                        component?.selected_slot?.slot_label ||
                        component?.selected_slot?.time_slot ||
                        (component?.selected_slot?.from &&
                        component?.selected_slot?.to
                          ? `${component.selected_slot.from} - ${component.selected_slot.to}`
                          : "") ||
                        (typeof component?.selected_slot === "string"
                          ? component.selected_slot
                          : "") ||
                        selectedComponentSlot?.slot_label;
                      const isSelected =
                        component?.state === "selected" ||
                        Boolean(selectedSlotLabel);
                      const isWaiting = component?.state === "waiting";
                      const isExpanded =
                        !isWaiting && openBundlePosition === position;
                      const activeTab = hideSlotbar
                        ? "all"
                        : bundleSlotTabs[position] ||
                          getDefaultBundleTab(component);
                      const allComponentSlots = Array.isArray(
                        component?.available_slots?.all,
                      )
                        ? component.available_slots.all
                        : Object.values(component?.available_slots || {})
                            .filter(Array.isArray)
                            .flat()
                            .filter(
                              (slotItem, slotIndex, slots) =>
                                slots.findIndex(
                                  (candidate) =>
                                    candidate?.slot_label ===
                                    slotItem?.slot_label,
                                ) === slotIndex,
                            );
                      // Tabs hidden: list every slot (merged if there's no "all").
                      const componentSlots = hideSlotbar
                        ? allComponentSlots
                        : Array.isArray(component?.available_slots?.[activeTab])
                          ? component.available_slots[activeTab]
                          : [];

                      return (
                        <div
                          className={`fx-massage-card${isExpanded ? " fx-expanded" : ""}${isWaiting ? " fx-waiting" : ""}${isSelected ? " fx-component-selected" : ""}`}
                          key={
                            component?.bundle_item_id ??
                            `${component?.service_id}-${index}`
                          }
                        >
                          <div
                            className="fx-massage-card-header"
                            onClick={() => {
                              if (!isWaiting) {
                                setExpandedBundlePosition(
                                  isExpanded ? 0 : position,
                                );
                              }
                            }}
                          >
                            <div className="fx-massage-card-info">
                              <div className="fx-component-label-row">
                                <span
                                  className={`fx-component-status fx-status-${component?.state || "waiting"}`}
                                >
                                  {decodeHtml(component?.status_label || "")}
                                </span>
                              </div>
                              <div className="fx-bundle-component-title-row">
                                <h3 className="fx-massage-title">
                                  {decodeHtml(component?.service_name || "")}
                                </h3>
                                <p className="fx-massage-description">
                                  {decodeHtml(componentQuantityLabel)}
                                </p>
                              </div>
                            </div>
                            {!isWaiting && (
                              <span className="fx-massage-accordion-icon"></span>
                            )}
                          </div>

                          {isWaiting && (
                            <p className="fx-component-waiting-message">
                              {decodeHtml(
                                component?.message ||
                                  sprintf(
                                    __(
                                      "Choose slot after completing Component %s",
                                    ),
                                    Math.max(1, position - 1),
                                  ),
                              )}
                            </p>
                          )}

                          {isExpanded && (
                            <div className="fx-massage-card-content">
                              {!hideSlotbar && allComponentSlots.length > 1 && (
                                <div className="fx-bundle-slot-tabs">
                                  {[
                                    ["morning", __("Morning")],
                                    ["afternoon", __("Afternoon")],
                                    ["all", __("All day")],
                                  ].map(([tabKey, tabLabel]) => (
                                    <button
                                      className={
                                        activeTab === tabKey ? "fx-active" : ""
                                      }
                                      key={tabKey}
                                      type="button"
                                      onClick={() =>
                                        setBundleSlotTabs((previousTabs) => ({
                                          ...previousTabs,
                                          [position]: tabKey,
                                        }))
                                      }
                                    >
                                      {tabLabel}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {componentSlots.length > 0 ? (
                                <div className="fx-time-slots">
                                  {componentSlots.map((slotItem, slotIndex) => (
                                    <button
                                      className={`fx-time-slot${selectedSlotLabel === slotItem?.slot_label ? " fx-selected" : ""}`}
                                      disabled={bundleScheduleLoading}
                                      key={`${slotItem?.slot_label}-${slotIndex}`}
                                      type="button"
                                      onClick={() =>
                                        selectBundleComponentSlot(
                                          component,
                                          slotItem,
                                        )
                                      }
                                    >
                                      <span className="fx-slot-time">
                                        {selectedSlotLabel ===
                                          slotItem?.slot_label && (
                                          <i
                                            className="pi pi-check"
                                            aria-hidden="true"
                                          ></i>
                                        )}
                                        <span>{slotItem?.slot_label}</span>
                                      </span>
                                      {slotItem?.capacity_label && (
                                        <small>{slotItem.capacity_label}</small>
                                      )}
                                    </button>
                                  ))}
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
                  <p
                    className={`fx-bundle-selection-message${bundleAllSelected ? " fx-complete" : ""}`}
                  >
                    {bundleAllSelected
                      ? __(
                          "All component slots are selected. Choose quantity to continue.",
                        )
                      : bundleTimeSlots?.blocker_message ||
                        __("Choose every bundle component slot.")}
                  </p>

                  {/* Bundle quantity is fixed at 1; visitors are chosen per component below. */}
                  {bundleAllSelected && (
                    <BundleParticipants selection={bundleParticipants} />
                  )}
                </div>
                <div className="fx-booking-modal-footer">
                  <span
                    className="fx-back-btn"
                    type="button"
                    onClick={() => setShowBundleSlots(false)}
                  >
                    <i className="pi pi-arrow-left" aria-hidden="true"></i>
                    {__("Back")}
                  </span>

                  <span className="fx-bundle-footer-message">
                    {!bundleAllSelected
                      ? __("Complete all components to continue")
                      : bundleParticipants.checking
                        ? __("Checking availability…")
                        : bundleParticipantsBlocking
                          ? __("Choose participants to continue")
                          : __("Ready to continue")}
                  </span>

                  <span
                    className="fx-continue-btn"
                    disabled={
                      !bundleAllSelected ||
                      bundleScheduleLoading ||
                      bundleParticipantsBlocking
                    }
                    type="button"
                    onClick={bookBundleService}
                  >
                    {__("Continue")}
                    <i className="pi pi-arrow-right" aria-hidden="true"></i>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </Dialog>
      </div>
    </div>
  );
}
