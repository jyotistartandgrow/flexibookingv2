import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/global.scss";
import App from "./App.jsx";
import { Provider } from "react-redux";
import { createBookingStore, PERSIST_PREFIX } from "./store/store";
import { PersistorContext } from "./store/PersistorContext";
import { PersistGate } from "redux-persist/integration/react";
import {
  setGift,
  setGiftCardPurchase,
  setOpenDatePurchase,
} from "./store/step1Slice";
import { initializeBookingNonce } from "./Utils/Interceptor";
import { __, initI18n, translateDynamic } from "./i18n";
import Swal from "sweetalert2";
import FlexiCartTracker from "./components/FlexiCartTracker";
import {
  pauseCapture,
  readRecoveryToken,
  recoverCart,
  removeRecoveryTokenFromUrl,
  resumeCapture,
  TRACKED_FLOWS,
} from "./Utils/flexicart";
import {
  applyRecoveryToStore,
  loadPriceTemplate,
  recoveryFailure,
  recoveryNotices,
} from "./Utils/flexicartRecovery";
import { escapeHtml } from "./Utils/Functions";
import { applyMomentLocale } from "./i18n/dates";

// Shortcode container id -> initial route. Each one found on the page gets
// its own isolated store, saved as sessionStorage "persist:fx-<id>".
const SHORTCODES = [
  ["react_sgbm_starting_date", "/"],
  ["react_sgbm_starting_gift", "/?type=gift"],
  ["react_sgbm_starting_category", "/startingcategory"],
  ["react_sgbm_starting_service", "/startingservice"],
  ["react_sgbm_redeem_gift", "/redeemgift"],
  ["react_sgbm_open_date_purchase", "/opendatepurchase"],
  ["react_sgbm_checkin", "/checkin"],
  ["react_sgbm_widget", "/widget"],
  ["react_sgbm_single_service_open_calendar", "/ssopencalendar"],
  ["react_sgbm_single_service", "/singleservice"],
  ["react_sgbm_gift_card", "/giftcard"],
];

const FLOW_STORAGE_KEY = "fx-active-flow";
const LEGACY_PERSIST_KEY = "persist:root"; // single shared store (old builds)

// sessionStorage can throw (blocked storage, some private modes).
const storage = {
  get(key) {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* booking still works, it just won't survive a reload */
    }
  },
  remove(key) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* nothing to clear */
    }
  },
  removeBookingData() {
    try {
      Object.keys(sessionStorage)
        .filter(
          (key) =>
            key === LEGACY_PERSIST_KEY ||
            key.startsWith(`persist:${PERSIST_PREFIX}`),
        )
        .forEach((key) => sessionStorage.removeItem(key));
    } catch {
      /* nothing to clear */
    }
  },
};

// A "flow" is the set of shortcodes on the current page. Reloading the same
// page keeps every shortcode's booking; landing on a page with a different
// set of shortcodes starts all of them clean (same rule as before, but it no
// longer resets when two shortcodes share a page).
function ensureCleanSessionForPage(shortcodeIds) {
  const flowId = [...shortcodeIds].sort().join(",");
  const isNewSession = storage.get(FLOW_STORAGE_KEY) !== flowId;
  if (isNewSession) {
    storage.removeBookingData();
  }
  storage.set(FLOW_STORAGE_KEY, flowId);
  return isNewSession;
}

// Parse a JSON data-* attribute without letting one malformed shortcode
// attribute throw and abort mounting of every shortcode on the page.
function parseJsonAttr(value, fallback) {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    console.error("Invalid JSON in booking shortcode attribute:", value);
    return fallback;
  }
}

// IDs from shortcode attributes end up in API query strings: only accept
// positive integers so values like "1&all=true" can't inject parameters.
const toPositiveId = (value, fallback = 0) =>
  /^[1-9][0-9]*$/.test(String(value ?? "").trim())
    ? String(value).trim()
    : fallback;

// A FlexiCart recovery link (?fba_token=) being restored. Set once per page,
// so a second mountAll() (WP can run it twice) waits instead of mounting the
// shortcodes before the recovered booking is in place.
let recoveryRun = null;

async function mountAll() {
  // Start nonce loading once for all API requests made by this frontend.
  initializeBookingNonce().catch((error) => {
    console.error("Unable to initialize the booking API nonce.", error);
  });

  // Load the translation catalog before rendering so text never flashes in
  // English. On WordPress pages it is already inline, so this resolves at
  // once; it never rejects (falls back to English on failure).
  await initI18n();
  applyMomentLocale();

  if (recoveryRun) {
    await recoveryRun;
  }

  const present = SHORTCODES.filter(([id]) => document.getElementById(id));
  if (!present.length) return;

  // Skip shortcodes that are already mounted (WP can run this twice) so a
  // second pass can't wipe their saved bookings.
  const unmounted = present.filter(
    ([id]) => !document.getElementById(id).dataset.mounted,
  );
  if (!unmounted.length) return;

  const isNewSession = ensureCleanSessionForPage(present.map(([id]) => id));

  const token = readRecoveryToken();
  if (token && !recoveryRun) {
    recoveryRun = mountWithRecovery(token, unmounted, isNewSession);
    await recoveryRun;
    return;
  }
  unmounted.forEach(([id, route]) => mountReactApp(id, route, isNewSession));
}

// Recovery link from an abandoned-cart email (docs/v2-cart-recovery.md):
// restore the booking before any shortcode renders, so no default-selection
// effect or cart capture runs on the old/empty state. Only the shortcode the
// cart came from is changed; the others mount as usual.
async function mountWithRecovery(token, unmounted, isNewSession) {
  pauseCapture();
  const tracked = unmounted.filter(([id]) => TRACKED_FLOWS.has(id));
  tracked.forEach(([id]) => {
    document.getElementById(id).innerHTML =
      `<div class="fx-recovery-loading"><div class="fx-seg-loader"></div>` +
      `<p>${escapeHtml(__("Restoring your booking..."))}</p></div>`;
  });

  let result;
  try {
    result = await recoverCart(token);
  } catch (error) {
    console.error("Unable to restore the booking.", error);
    result = { ok: false, status: 0 };
  }
  const recovery = result?.ok ? result.data : null;
  const target = recovery
    ? unmounted.find(([id]) => id === recovery.react_flow)
    : null;

  let restored = false;
  if (target) {
    const [id, route] = target;
    // Start this flow from nothing: no saved booking to rehydrate over it.
    storage.remove(`persist:${PERSIST_PREFIX}${id}`);
    try {
      const priceTemplate = await loadPriceTemplate(recovery);
      await mountReactApp(id, route, isNewSession, (store) =>
        applyRecoveryToStore(store, recovery, priceTemplate),
      );
      restored = true;
    } catch (error) {
      console.error("Unable to show the restored booking.", error);
    }
  }

  tracked.forEach(([id]) => {
    const el = document.getElementById(id);
    if (!el.dataset.mounted) el.innerHTML = "";
  });
  unmounted
    .filter(([id]) => !document.getElementById(id).dataset.mounted)
    .forEach(([id, route]) => mountReactApp(id, route, isNewSession));
  resumeCapture();

  if (restored) {
    removeRecoveryTokenFromUrl();
    const notices = recoveryNotices(recovery);
    if (notices.length > 0) {
      Swal.fire({
        icon: "info",
        title: escapeHtml(__("Welcome back")),
        html: notices.map((notice) => `<p>${escapeHtml(notice)}</p>`).join(""),
        confirmButtonText: escapeHtml(__("OK")),
      });
    }
    return;
  }

  const failure = recovery
    ? {
        text: __(
          "This booking link can't be opened on this page. Please start a new booking.",
        ),
        retry: false,
      }
    : recoveryFailure(result);
  // A link that can still work stays in the URL, so "Try again" (a reload)
  // or a later visit can use it.
  if (!failure.retry) removeRecoveryTokenFromUrl();
  const answer = await Swal.fire({
    icon: failure.retry ? "warning" : "error",
    titleText: failure.text,
    showCancelButton: failure.retry,
    confirmButtonText: failure.retry ? __("Try again") : __("OK"),
    cancelButtonText: __("Start a new booking"),
  });
  if (failure.retry) {
    if (answer.isConfirmed) {
      window.location.reload();
    } else {
      removeRecoveryTokenFromUrl();
    }
  }
}

// Resolves once redux-persist has finished rehydrating the store.
const whenBootstrapped = (persistor) =>
  new Promise((resolve) => {
    if (persistor.getState().bootstrapped) {
      resolve();
      return;
    }
    const unsubscribe = persistor.subscribe(() => {
      if (persistor.getState().bootstrapped) {
        unsubscribe();
        resolve();
      }
    });
  });

// The first shortcode that sets a secondary colour also sets it page-wide, so
// popups rendered outside the shortcode (sidebars, dialogs) use it too.
let pageSecondaryColorSet = false;

// prepare(store): optional; runs after the store has rehydrated and before
// anything renders (used to put a recovered booking in place). With it, the
// call returns a promise that settles once the shortcode is rendered.
function mountReactApp(id, initialRoute, isNewSession, prepare) {
  const el = document.getElementById(id);

  // Prevent double mounting (important in WP).
  if (!el || el.dataset.mounted) return;
  el.dataset.mounted = "true";

  // Stale data was cleared before this point, so the store starts clean
  // unless this is a reload of the same page.
  const hasSavedBooking = Boolean(
    storage.get(`persist:${PERSIST_PREFIX}${id}`),
  );
  // The flow this shortcode is; app/reset returns the store to it.
  const isOpenDatePurchase = id === "react_sgbm_open_date_purchase";
  const flow = {
    gift: id === "react_sgbm_starting_gift" || isOpenDatePurchase,
    opendatepurchase: isOpenDatePurchase,
    giftcardpurchase: id === "react_sgbm_gift_card",
  };
  const { store, persistor } = createBookingStore(id, flow);

  // Only seed the gift flag for a fresh session. On a reload of the same flow
  // the persisted value (e.g. the user switched to the Gift tab) must survive.
  if (isNewSession || !hasSavedBooking) {
    store.dispatch(setGift(flow.gift));
    store.dispatch(setOpenDatePurchase(flow.opendatepurchase));
    store.dispatch(setGiftCardPurchase(flow.giftcardpurchase));
  }

  const props = {
    topbar: el.dataset.topbar || "true",
    rightbar: el.dataset.rightbar || "false",
    bottombar: el.dataset.bottombar || "false",
    mobileHeading: el.dataset.mobileHeading || "false",
    showBookNowButton: el.dataset.showBookNowButton || "false",
    calendarInfoVisibility: el.dataset.calendarInfoVisibility || "true",
    calendarInfo: el.dataset.calendarInfo || "price",
    service_id: toPositiveId(el.dataset.serviceId, 0),
    bundle_id: toPositiveId(el.dataset.bundleId, 0),
    virtual_service_id: toPositiveId(el.dataset.virtualServiceId, 0),
    categoryLabelVisibility: el.dataset.categoryLabelVisibility || "true",
    termsAndConditionLink: el.dataset.termsAndConditionLink || "",
    secondaryColor: el.dataset.secondaryColor,
    // Step titles come from shortcode attributes (PHP defaults are English);
    // translate the ones known to Translation Management, keep custom text.
    stepTitles: Object.fromEntries(
      Object.entries(parseJsonAttr(el.dataset.stepTitles, {})).map(
        ([key, title]) => [key, translateDynamic(title)],
      ),
    ),
    stepsVisibility: parseJsonAttr(el.dataset.stepsVisibility, {
      step_1_title_visible: "true",
      step_2_title_visible: "true",
      step_3_title_visible: "true",
      step_4_title_visible: "true",
      step_5_title_visible: "true",
    }),
    showPriceInDate: el.dataset.showPriceInDate || "true",
    showPrice: el.dataset.showPrice || "true",
    showDescription: el.dataset.showDescription || "true",
    showStepsAfterProceed: el.dataset.showStepsAfterProceed || "true",
    showProceedButton: el.dataset.showProceedButton || "true",
    showGiftButton: el.dataset.showGiftButton || "false",
    // data-hide-slotbar="true": no Morning / Afternoon / All tabs in the
    // service popup; all slots are listed.
    hideSlotbar: el.dataset.hideSlotbar || "false",
    // The shortcode id ("react_sgbm_starting_date", ...): FlexiCart's react_flow.
    flowId: id,
    serviceIds: (el.dataset.serviceIds || "")
      .split(",")
      .map((serviceId) => toPositiveId(serviceId, ""))
      .filter(Boolean),
    // Gift card shortcode: data-gift-card-ids="1,2" lists only these cards
    // (like the native [flexibooking_gift_cards ids="1,2"]).
    giftCardIds: (el.dataset.giftCardIds || "")
      .split(",")
      .map((giftCardId) => toPositiveId(giftCardId, ""))
      .filter(Boolean),
  };

  // Secondary colour applies to this shortcode only (CSS variables inherit).
  if (props.secondaryColor) {
    el.style.setProperty("--fx-secondary-colors", props.secondaryColor);
    if (!pageSecondaryColorSet) {
      document.documentElement.style.setProperty(
        "--fx-secondary-colors",
        props.secondaryColor,
      );
      pageSecondaryColorSet = true;
    }
  }
console.log("Mounting booking shortcode", id, "with props:", props);
  const render = () =>
    createRoot(el).render(
      <StrictMode>
        <Provider store={store}>
          <PersistorContext.Provider value={persistor}>
            <PersistGate loading={null} persistor={persistor}>
              <FlexiCartTracker flowId={id} />
              <App initialRoute={initialRoute} {...props} />
            </PersistGate>
          </PersistorContext.Provider>
        </Provider>
      </StrictMode>,
    );

  if (!prepare) {
    render();
    return undefined;
  }
  return whenBootstrapped(persistor).then(() => {
    prepare(store);
    render();
  });
}

// Keep this at the end of the file: it can run mountAll() immediately, so
// every top-level const/let above must already be initialised.
// Mount when the DOM is ready. If this script is injected after
// DOMContentLoaded already fired (lazy-loaded by WP/optimisers), mount now.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountAll);
} else {
  mountAll();
}
