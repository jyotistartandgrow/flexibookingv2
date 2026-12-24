import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Dialog } from "primereact/dialog";
import Swal from "sweetalert2";
import "primeicons/primeicons.css";
import ServiceCard from "../components/ServiceCard";
import { sprintf, __ } from "../i18n";
import axiosInstance, { cachedGet, isCached } from "../Utils/Interceptor";
import useCatalogView from "../Utils/useCatalogView";
import { sanitizeHtml, toPlainText } from "../Utils/Functions";
import {
  CARDS_PER_PAGE,
  formatCardAmount,
  formatMoney,
  fromAmount,
  giftCardArt,
  isValidCustom,
  normalizeGiftCard,
  isHexColor,
  PREVIEW_COLORS,
} from "../Utils/giftCard";
import {
  setBookingCoupons,
  setGiftCardDetails,
  setGiftCardSelection,
  setLoading,
  setStep,
  selectGiftCard,
} from "../store/step1Slice";
import { setCart } from "../store/step2Slice";
import { setBookingkey } from "../store/step3Slice";
import { setCheckoutkey, setPaymentstring } from "../store/step4Slice";

// Step 1 of the gift card shortcode (SgbmGiftCard.jsx): the visitor picks a
// gift card; its amounts open in a popup (same popup as the service details,
// Service.jsx). Shown while step1.step is "giftcardstep".
// The cards come from GET /gift-cards (class-booking-api.php): the same
// products as the native [flexibooking_gift_cards] catalogue. The shortcode's
// data-gift-card-ids ("1,2") limits the list, like the native ids attribute.

// Skeleton cards shown while the list loads (same as Service.jsx).
const SKELETON_CARDS = 3;

export default function GiftCardSelect({
  giftCardIds = [],
  stepTitles = {},
  stepsVisibility = {},
  mobileHeading,
}) {
  const dispatch = useDispatch();
  const step = useSelector((state) => state.step1.step);
  const {
    card: chosenCard,
    amount: chosenAmount,
    details,
  } = useSelector(selectGiftCard);
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  // True while the chosen card is being added to the cart.
  const [adding, setAdding] = useState(false);
  const [cards, setCards] = useState([]);
  const [perPage, setPerPage] = useState(CARDS_PER_PAGE);
  // "loading", "ready" or "error".
  const [status, setStatus] = useState("loading");
  const [selectedId, setSelectedId] = useState(null);
  // A listed amount (as a string) or "custom".
  const [choice, setChoice] = useState("");
  const [customValue, setCustomValue] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [page, setPage] = useState(1);
  const cardsRef = useRef(null);
  const customRef = useRef(null);
  // Grid / list / slider, with the Services page's default rule.
  const { view, setView, fixedViewType, isDesktop } = useCatalogView(
    cards.length,
  );
  const sliderRef = useRef(null);
  const [sliderHovered, setSliderHovered] = useState(false);
  const pageCount = Math.ceil(cards.length / perPage);
  const pageCards = cards.slice((page - 1) * perPage, page * perPage);

  // Sent as a string: a new array on every render must not refetch.
  const idsParam = giftCardIds.join(",");
  const cardsUrl = `/gift-cards${idsParam ? `?ids=${idsParam}` : ""}`;

  const loadCards = useCallback(
    async (isActive = () => true) => {
      // A cached list shows straight away, without the skeleton.
      if (!isCached(cardsUrl)) setStatus("loading");
      try {
        const { data } = await cachedGet(cardsUrl);
        if (!isActive()) return;
        if (!data || Number(data.status) !== 200) {
          throw new Error(data?.message || "Unable to load gift cards");
        }
        const list = Array.isArray(data.data?.cards) ? data.data.cards : [];
        setCards(
          list
            .map((card) => normalizeGiftCard(card, data.data))
            .filter(Boolean),
        );
        setPerPage(
          Number(data.data?.per_page) > 0
            ? Number(data.data.per_page)
            : CARDS_PER_PAGE,
        );
        setPage(1);
        setStatus("ready");
      } catch (error) {
        if (!isActive()) return;
        console.error("Unable to load gift cards.", error);
        setStatus("error");
      }
    },
    [cardsUrl],
  );

  useEffect(() => {
    let active = true;
    loadCards(() => active);
    return () => {
      active = false;
    };
  }, [loadCards]);

  const changePage = (next) => {
    setPage(next);
    requestAnimationFrame(() =>
      cardsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      }),
    );
  };

  const selected = cards.find((card) => card.id === selectedId);
  const isCustom = choice === "custom";
  const amount = !selected
    ? null
    : isCustom
      ? isValidCustom(selected, customValue)
        ? Number(customValue)
        : null
      : Number(choice) || null;

  // The first listed amount starts selected, as on the native catalogue.
  const selectCard = (card) => {
    setSelectedId(card.id);
    setChoice(
      card.amounts.length
        ? String(card.amounts[0])
        : card.customAmount
          ? "custom"
          : "",
    );
    setCustomValue("");
    setDialogOpen(true);
  };

  const chooseAmount = (value) => {
    setChoice(value);
    if (value === "custom")
      requestAnimationFrame(() => customRef.current?.focus());
  };

  // Same as the native catalogue's "Personalise this gift": the card and
  // amount become a prepared gift booking (POST /gift-card-cart, Core
  // BM_Gift_Service::prepare_checkout). Its key is the booking key Checkout
  // and Payment work with.
  const addToCart = async () => {
    const { data } = await axiosInstance.post("/gift-card-cart", {
      product_id: selected.id,
      amount: String(amount),
    });
    const result = data?.data;
    if (
      Number(data?.status) !== 200 ||
      result?.status !== "success" ||
      !result.booking_string
    ) {
      throw new Error(
        data?.message ||
          __("This gift card could not be added. Please try again."),
      );
    }
    // A new booking: the previous checkout and coupons no longer apply.
    dispatch(setBookingkey(result.booking_string));
    dispatch(setCart(result.cart || null));
    dispatch(setCheckoutkey(null));
    dispatch(setPaymentstring(null));
    dispatch(setBookingCoupons({ bookingKey: null, codes: [] }));
  };

  const handleContinue = async () => {
    if (!selected || !selected.purchasable || amount === null || adding) {
      return;
    }
    // The same card and amount are already in the cart: keep that booking.
    const unchanged =
      Boolean(bookingkey) &&
      chosenCard?.id === selected.id &&
      chosenAmount === amount;
    if (!unchanged) {
      setAdding(true);
      dispatch(setLoading(true));
      try {
        await addToCart();
      } catch (error) {
        console.error("Unable to add the gift card to the cart.", error);
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 5000,
          icon: "error",
          titleText: toPlainText(
            error?.data?.message ||
              error?.response?.data?.message ||
              error?.message ||
              __("This gift card could not be added. Please try again."),
          ),
        });
        return;
      } finally {
        setAdding(false);
        dispatch(setLoading(false));
      }
    }
    dispatch(setGiftCardSelection({ card: selected, amount }));
    // The preview starts in the chosen card's colour.
    if (!details.color) {
      dispatch(
        setGiftCardDetails({
          color: isHexColor(selected.color)
            ? selected.color.toLowerCase()
            : PREVIEW_COLORS[0],
        }),
      );
    }
    setDialogOpen(false);
    dispatch(setStep("personalisestep"));
  };

  // Same fallback text and validity line as the native catalogue.
  const defaultDescription = __(
    "A thoughtful gift for any occasion. Choose a value for someone special.",
  );
  const validityText = (card) =>
    card.expiryDays > 0
      ? sprintf(__("Valid for %d days after purchase"), card.expiryDays)
      : __("No expiry");

  // Popup content: the same markup as the service details popup
  // (Service.jsx, gift mode), with the amount picker on the right.
  const renderPopup = () => {
    if (!selected) return null;
    const { currency, customAmount, purchasable } = selected;
    const canContinue = purchasable && amount !== null && !adding;
    return (
      <div className="fx-service-details-popup fx-giftcard-popup">
        <div className="fx-leftpopup">
          <div className="fix-maximiz-popup-img">
            <img
              src={selected.image || giftCardArt(selected.color)}
              alt={selected.name}
            />
          </div>
          <span className="fx-servicepiccontentbox">{__("Gift Card")}</span>
          <p className="fx-pricebox">
            {amount !== null
              ? formatCardAmount(selected, amount)
              : sprintf(
                  __("from %s"),
                  formatCardAmount(selected, fromAmount(selected)),
                )}
          </p>
        </div>

        <div className="fx-rightpopup-middle fx-rightpopup fx-gift-details-box">
          <div className="fx-right-box-detsila">
            <div className="fx-center-content">
              <h4>{selected.name}</h4>
              <a
                className="close"
                href="#"
                onClick={(event) => {
                  event.preventDefault();
                  setDialogOpen(false);
                }}
              >
                &times;
              </a>
              <p>
                <span className="fx-expand-readmore">
                  {selected.description || defaultDescription}
                </span>
              </p>
              <p className="fx-gc-validity">{validityText(selected)}</p>
              {selected.details && (
                <div
                  className="fx-gc-details"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(selected.details),
                  }}
                />
              )}

              {!purchasable ? (
                <p className="fx-gc-unavailable" role="status">
                  {__(
                    "This gift card is temporarily unavailable for purchase.",
                  )}
                </p>
              ) : (
                /* Amount picker (gift-card.scss). */
                <div className="fx-gc-flow fx-gc-popup-amounts">
                  <h5 className="fx-gc-popup-label" id="fx-gc-amount-label">
                    {__("Choose an amount")}
                  </h5>
                  <div
                    className="fx-gc-amounts"
                    role="group"
                    aria-labelledby="fx-gc-amount-label"
                  >
                    {selected.amounts.map((value, index) => (
                      <button
                        key={value}
                        type="button"
                        className={`fx-gc-amount${choice === String(value) ? " is-selected" : ""}`}
                        aria-pressed={choice === String(value)}
                        onClick={() => chooseAmount(String(value))}
                      >
                        {selected.amountsFormatted[index] ||
                          formatMoney(value, currency)}
                      </button>
                    ))}
                    {customAmount && (
                      <button
                        type="button"
                        className={`fx-gc-amount${isCustom ? " is-selected" : ""}`}
                        aria-pressed={isCustom}
                        onClick={() => chooseAmount("custom")}
                      >
                        {__("Other")}
                      </button>
                    )}
                  </div>

                  {isCustom && customAmount && (
                    <div className="fx-gc-custom">
                      <label htmlFor="fx-gc-custom-amount">
                        {customAmount.max == null
                          ? sprintf(
                              __("Amount, from %s"),
                              formatCardAmount(selected, customAmount.min),
                            )
                          : sprintf(
                              __("Amount, %1$s to %2$s"),
                              formatCardAmount(selected, customAmount.min),
                              formatCardAmount(selected, customAmount.max),
                            )}
                      </label>
                      <input
                        ref={customRef}
                        id="fx-gc-custom-amount"
                        type="number"
                        inputMode="decimal"
                        min={customAmount.min}
                        max={customAmount.max ?? undefined}
                        step={customAmount.step}
                        placeholder={__("e.g. 75")}
                        value={customValue}
                        aria-invalid={
                          customValue !== "" &&
                          !isValidCustom(selected, customValue)
                        }
                        onChange={(event) => setCustomValue(event.target.value)}
                      />
                    </div>
                  )}

                  <p className="fx-gc-note">
                    {sprintf(
                      __(
                        "One code, usable across several purchases until the balance reaches %s.",
                      ),
                      formatMoney(0, currency),
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div
            className={`continuebtn${canContinue ? "" : " fx-disable-button"}`}
            aria-disabled={!canContinue}
            onClick={handleContinue}
          >
            {__("Continue")}
          </div>
        </div>
      </div>
    );
  };

  // Desktop slider: arrows, and autoplay every 5 s while not hovered (same
  // as the Services page).
  const scrollSlider = (direction) => {
    const el = sliderRef.current;
    if (!el) return;
    const itemWidth =
      el.querySelector(".fx-desktop-swipe-item")?.offsetWidth || 0;
    el.scrollBy({
      left: direction === "next" ? itemWidth + 16 : -(itemWidth + 16),
      behavior: "smooth",
    });
  };
  useEffect(() => {
    if (
      view !== "slider" ||
      !isDesktop ||
      sliderHovered ||
      step !== "giftcardstep"
    ) {
      return undefined;
    }
    const interval = setInterval(() => {
      const el = sliderRef.current;
      if (!el) return;
      const itemWidth =
        el.querySelector(".fx-desktop-swipe-item")?.offsetWidth || 0;
      if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 1) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollBy({ left: itemWidth + 16, behavior: "smooth" });
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [view, isDesktop, sliderHovered, step, cards]);

  const ready = status === "ready" && cards.length > 0;
  // The view buttons: hidden when the settings fix the view, and on mobile
  // when the shortcode hides the mobile heading (as on the Services page).
  const showViewButtons =
    ready && !fixedViewType && !(mobileHeading == "false" && !isDesktop);
  // Grid and list are paged; the slider shows every card.
  const paged = view !== "slider";

  const cardImage = (card) => card.image || giftCardArt(card.color);
  const fromPrice = (card) => (
    <p className="price">
      <span className="fx-price-form">{__("from")}</span>
      <span className="fx-price-one">
        {formatCardAmount(card, fromAmount(card))}
      </span>
      <i className="pi pi-chevron-right"></i>
    </p>
  );
  // Same card as the other shortcodes (ServiceCard, card.scss): grid and
  // slider.
  const renderCard = (card) => (
    <ServiceCard
      key={card.id}
      product={{
        service_title: card.name,
        svc_img: cardImage(card),
        category_name: __("Gift Card"),
      }}
      className="fx-servicebox fx-bundle-content"
      description={card.description || defaultDescription}
      onClick={() => selectCard(card)}
    >
      {fromPrice(card)}
    </ServiceCard>
  );
  // Same row as the Services list view (fx-serviceboxlist).
  const renderListCard = (card) => (
    <div
      className="fx-serviceboxlist"
      key={card.id}
      onClick={() => selectCard(card)}
    >
      <div className="fx-servicepicboxlist">
        <div className="fx-list-img-box">
          <img src={cardImage(card)} alt={card.name} />
        </div>
        <span className="fx-servicepiccontentbox">{__("Gift Card")}</span>
      </div>
      <div className="fx-servicecontentboxlist">
        <div className="list-view-text-content">
          <h4>{card.name}</h4>
          <p>{card.description || defaultDescription}</p>
        </div>
        {fromPrice(card)}
      </div>
    </div>
  );

  return (
    <div
      className="fx-leftcontentbox fx-gc-flow"
      style={{ display: step === "giftcardstep" ? "block" : "none" }}
    >
      <header
        className={`fx-gc-header${showViewButtons ? " fx-gc-header-with-views" : ""}`}
      >
        {/* Step 1 title from the shortcode (step_titles / steps_visibility). */}
        {stepsVisibility.step_1_title_visible != "false" && (
          <h1>{stepTitles.step_1_title || __("Give a Gift Card")}</h1>
        )}
        <p>
          {__(
            "Choose a Gift Card and its amount. No service needs to be selected.",
          )}
        </p>
      </header>

      {/* Same view buttons and views as the Services page (#fx-Icontab_nav,
          tab.scss). */}
      <div id="fx-Icontab_nav" className="fx-gc-views">
        <ul style={{ display: showViewButtons ? "block" : "none" }}>
          {[
            ["grid", "pi-th-large", __("Grid view")],
            ["list", "pi-list", __("List view")],
            ["slider", "pi-sliders-h", __("Slider view")],
          ].map(([type, icon, label]) => (
            <li key={type}>
              <a
                href="#"
                className={view === type ? "selected" : ""}
                aria-label={label}
                aria-pressed={view === type}
                onClick={(event) => {
                  event.preventDefault();
                  setView(type);
                }}
              >
                <i className={`pi ${icon}`}></i>
              </a>
            </li>
          ))}
        </ul>

        {/* Loading: same skeleton as the service list (Service.jsx). */}
        <div
          className={`fx-skeleton-row ${status === "loading" ? "show" : "hide"}`}
        >
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <div className="fx-card-skeleton" key={index}>
              <div className="fx-sk-img"></div>
              <div className="fx-sk-tag"></div>
              <div className="fx-sk-title"></div>
              <div className="fx-sk-text"></div>
              <div className="fx-sk-text short"></div>
              <div className="fx-sk-price"></div>
            </div>
          ))}
        </div>

        {status === "error" && (
          <div className="fx-gc-empty" role="alert">
            <p>{__("Gift cards could not be loaded. Please try again.")}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => loadCards()}
            >
              {__("Try again")}
            </button>
          </div>
        )}

        {status === "ready" && cards.length === 0 && (
          <p className="fx-gc-empty" role="status">
            {__("Gift cards are not available yet. Please check back soon.")}
          </p>
        )}

        <div
          className={
            ready && view === "grid"
              ? "fx-tabcontent selected"
              : "fx-tabcontent"
          }
        >
          <div className="fx-servicecontainer fx-gc-cards" ref={cardsRef}>
            {pageCards.map(renderCard)}
          </div>
        </div>

        <div
          className={
            ready && view === "list"
              ? "fx-tabcontent selected"
              : "fx-tabcontent"
          }
        >
          {pageCards.map(renderListCard)}
        </div>

        <div
          className={
            ready && view === "slider"
              ? "fx-tabcontent selected"
              : "fx-tabcontent"
          }
        >
          <div className="slider responsive">
            {!isDesktop ? (
              <div className="fx-mobile-swipe-carousel">
                {cards.map((card) => (
                  <div key={card.id} className="fx-mobile-swipe-item">
                    {renderCard(card)}
                  </div>
                ))}
              </div>
            ) : (
              <div className="fx-desktop-swipe-wrapper">
                <button
                  type="button"
                  className="fx-dswipe-arrow fx-dswipe-prev"
                  aria-label={__("Previous")}
                  onClick={() => scrollSlider("prev")}
                >
                  <i className="pi pi-chevron-left"></i>
                </button>
                <div
                  className={`fx-desktop-swipe-carousel${cards.length < 4 ? " fx-dswipe-few" : ""}`}
                  ref={sliderRef}
                  onMouseEnter={() => setSliderHovered(true)}
                  onMouseLeave={() => setSliderHovered(false)}
                >
                  {cards.map((card) => (
                    <div key={card.id} className="fx-desktop-swipe-item">
                      {renderCard(card)}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="fx-dswipe-arrow fx-dswipe-next"
                  aria-label={__("Next")}
                  onClick={() => scrollSlider("next")}
                >
                  <i className="pi pi-chevron-right"></i>
                </button>
              </div>
            )}
          </div>
        </div>
        {/* Pages of cards. */}
        {ready && paged && pageCount > 1 && (
          <nav className="fx-gc-pagination" aria-label={__("Gift card pages")}>
            <button
              type="button"
              className="fx-gc-page fx-gc-page-arrow"
              aria-label={__("Previous page")}
              disabled={page === 1}
              onClick={() => changePage(page - 1)}
            >
              <i className="pi pi-chevron-left" aria-hidden="true"></i>
            </button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map(
              (number) => (
                <button
                  key={number}
                  type="button"
                  className={`fx-gc-page${number === page ? " is-active" : ""}`}
                  aria-label={sprintf(__("Page %d"), number)}
                  aria-current={number === page ? "page" : undefined}
                  onClick={() => changePage(number)}
                >
                  {number}
                </button>
              ),
            )}
            <button
              type="button"
              className="fx-gc-page fx-gc-page-arrow"
              aria-label={__("Next page")}
              disabled={page === pageCount}
              onClick={() => changePage(page + 1)}
            >
              <i className="pi pi-chevron-right" aria-hidden="true"></i>
            </button>
          </nav>
        )}
      </div>

      {/* Same popup as the service details (Service.jsx). */}
      <Dialog
        visible={dialogOpen && Boolean(selected)}
        onHide={() => setDialogOpen(false)}
        maximizable
        className="fx-booking fx-main-modal-box"
        contentClassName="fx-expand-details-popup"
        focusOnShow={false}
      >
        <div
          className="fx-overlay"
          style={{ opacity: 1, visibility: "visible" }}
        >
          <div className="fx-popup">{renderPopup()}</div>
        </div>
      </Dialog>
    </div>
  );
}
