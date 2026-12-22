// FlexiCart (abandoned-cart tracking) for the React booking flows.
//
// Contract: docs/booking-settings-api.md, docs/checkout-rest-api.md and
// docs/v2-cart-recovery.md. In short:
//  - /booking/v1/settings carries data.flexicart (missing = disabled);
//  - capture / opt-out / recover are absolute REST URLs from those settings,
//    called with fetch (same-origin cookies) and X-WP-Nonce = rest_nonce;
//  - after an opt-out nothing more is captured on this page.
//
// The state here is page-wide (one browser, one opt-out cookie), shared by
// every shortcode on the page.

import axiosInstance, {
  cachedGet,
  getRestNonce,
  initializeBookingNonce,
  SESSION_TTL,
} from "./Interceptor";

// Shortcodes whose bookings are tracked. The backend also accepts the widget;
// it is deliberately not tracked here.
export const TRACKED_FLOWS = new Set([
  "react_sgbm_starting_date",
  "react_sgbm_starting_gift",
  "react_sgbm_starting_category",
  "react_sgbm_starting_service",
  "react_sgbm_open_date_purchase",
  "react_sgbm_single_service",
  "react_sgbm_single_service_open_calendar",
]);

export const RECOVERY_TOKEN_PARAM = "fba_token";

// ---------------------------------------------------------------------------
// Settings + page-wide state (readable from React with useFlexicart())
// ---------------------------------------------------------------------------

let config = null; // data.flexicart, or null (missing / not loaded)
let optedOut = false; // "No thanks" clicked on this page
let capturePaused = false; // while a recovery link is being restored
let settingsRequest = null;

const listeners = new Set();
let snapshot = {
  loaded: false,
  enabled: false,
  showGdprNotice: false,
  gdprText: "",
};

const emit = () => {
  snapshot = {
    loaded: Boolean(settingsRequest),
    enabled: isCaptureEnabled(),
    showGdprNotice: Boolean(config?.show_gdpr_notice) && !optedOut,
    gdprText: String(config?.fba_gdpr_text || ""),
  };
  listeners.forEach((listener) => listener());
};

export const subscribeFlexicart = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getFlexicartSnapshot = () => snapshot;

const isCaptureEnabled = () =>
  Boolean(config?.enabled && config?.capture_url) && !optedOut;

/**
 * /settings as the logged-in WordPress user, so data.flexicart reflects the
 * role exclusion (tracking_restricted) that capture applies. Without
 * X-WP-Nonce WordPress answers as a guest. This request is kept apart from
 * the shared cached /settings, so the rest of the app is unchanged. With no
 * rest nonce, the shared guest answer is used.
 */
const fetchUserSettings = async () => {
  const restNonce = await getRestNonce();
  if (!restNonce) {
    return cachedGet("/settings", { ttl: SESSION_TTL });
  }
  const get = (nonce) =>
    axiosInstance.get("/settings", { headers: { "X-WP-Nonce": nonce } });
  try {
    return await get(restNonce);
  } catch (error) {
    // Stale nonce (e.g. logged in or out in another tab): retry once.
    if (error?.status === 403 && INVALID_NONCE_CODES.has(error?.data?.code)) {
      const freshNonce = await getRestNonce(true);
      if (freshNonce) {
        return get(freshNonce);
      }
    }
    throw error;
  }
};

/**
 * Loads data.flexicart once per page (see fetchUserSettings). Never rejects:
 * a failure means disabled.
 */
export const loadFlexicartSettings = () => {
  if (!settingsRequest) {
    settingsRequest = fetchUserSettings()
      .then((response) => {
        const value = response?.data?.data?.flexicart;
        config = value && typeof value === "object" ? value : null;
      })
      .catch((error) => {
        console.error("Unable to load the cart tracking settings.", error);
        config = null;
      })
      .finally(emit);
  }
  return settingsRequest;
};

// ---------------------------------------------------------------------------
// REST requests
// ---------------------------------------------------------------------------

const INVALID_NONCE_CODES = new Set([
  "flexicart_invalid_nonce",
  "rest_cookie_invalid_nonce",
]);

// Dev server with the /wp-json proxy (vite.config.js): the API base is a
// relative path, so the absolute FlexiCart URLs from /settings are sent through
// the proxy (same origin, cookies kept). Production uses them unchanged.
const toSameOrigin = (url) => {
  const apiBase = String(import.meta.env.VITE_API_URL || "");
  if (!import.meta.env.DEV || !apiBase.startsWith("/")) {
    return url;
  }
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.origin === window.location.origin
      ? url
      : `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
};

const sendJson = async (url, body, { signal, refreshNonce = false } = {}) => {
  const restNonce = await getRestNonce(refreshNonce);
  const headers = { "Content-Type": "application/json" };
  if (restNonce) {
    headers["X-WP-Nonce"] = restNonce;
  } else {
    // Guest fallback the API also accepts when /nonce has no rest_nonce.
    headers["X-Booking-Nonce"] = await initializeBookingNonce();
  }
  const response = await fetch(toSameOrigin(url), {
    method: "POST",
    credentials: "same-origin",
    headers,
    body: JSON.stringify(body ?? {}),
    signal,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return {
    ok: response.ok,
    status: response.status,
    code: json?.code || "",
    message: json?.message || "",
    data: json?.data ?? null,
  };
};

/**
 * POSTs JSON to a FlexiCart endpoint. Resolves (never rejects, except on
 * abort) with { ok, status, code, message, data }; status 0 = network error.
 * An invalid nonce gets one retry with a fresh nonce.
 */
export const flexicartPost = async (url, body, { signal } = {}) => {
  try {
    let result = await sendJson(url, body, { signal });
    if (result.status === 403 && INVALID_NONCE_CODES.has(result.code)) {
      result = await sendJson(url, body, { signal, refreshNonce: true });
    }
    return result;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return {
      ok: false,
      status: 0,
      code: "network_error",
      message: "",
      data: null,
    };
  }
};

// ---------------------------------------------------------------------------
// Cart capture
// ---------------------------------------------------------------------------

const CUSTOMER_FIELDS = [
  "email",
  "first_name",
  "last_name",
  "phone",
  "country",
  "address",
  "city",
  "postcode",
];

let pending = null; // { payload, timer } — the next capture, merged
let sendChain = Promise.resolve();
let inFlight = null; // AbortController of the request being sent
// Booking keys the server refused (409: no matching cart in this session or
// the cart is closed). Not retried: the doc says never retry these blindly.
const refusedKeys = new Set();

/** The page URL without query string or fragment (the server strips them too). */
export const currentPageUrl = () =>
  `${window.location.origin}${window.location.pathname}`;

// Gift checkout drafts (docs/checkout-rest-api.md): flat objects of strings.
// Unlike customer fields, "" is sent: it clears that saved gift field.
const GIFT_GROUPS = ["gift_details", "gift_customization", "gift_delivery"];
const byteLength = (text) => new TextEncoder().encode(text).length;

const cleanGiftGroup = (group) => {
  if (!group || typeof group !== "object" || Array.isArray(group)) return null;
  const clean = {};
  Object.entries(group).forEach(([key, value]) => {
    if (value === null || value === undefined || typeof value === "object") {
      return;
    }
    const text =
      key === "personal_message" ? String(value) : String(value).trim();
    // Over the server's limit: leave it out (the saved value stays) rather
    // than have the whole update refused with 400.
    if (byteLength(text) > (key === "personal_message" ? 10000 : 1024)) return;
    clean[key] = text;
  });
  return Object.keys(clean).length > 0 ? clean : null;
};

const cleanPayload = (payload) => {
  const clean = {};
  Object.entries(payload).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    if (GIFT_GROUPS.includes(key)) {
      const group = cleanGiftGroup(value);
      if (group) clean[key] = group;
      return;
    }
    const text = String(value).trim();
    // Empty customer fields are left out: the server keeps the saved value.
    if (text !== "")
      clean[key] = text.slice(0, key === "checkout_page_url" ? 2048 : 512);
  });
  return clean;
};

const sendCapture = async (payload) => {
  if (!isCaptureEnabled() || capturePaused) return;
  if (refusedKeys.has(payload.booking_key)) return;
  const controller = new AbortController();
  inFlight = controller;
  try {
    const result = await flexicartPost(config.capture_url, payload, {
      signal: controller.signal,
    });
    if (result.status === 409) {
      refusedKeys.add(payload.booking_key);
    } else if (!result.ok) {
      console.warn("Cart tracking update failed.", result.status, result.code);
    }
  } catch {
    /* aborted (opt-out or recovery): nothing to do */
  } finally {
    if (inFlight === controller) inFlight = null;
  }
};

const flushPending = () => {
  if (!pending) return;
  const { payload } = pending;
  pending = null;
  sendChain = sendChain.then(() => sendCapture(payload));
};

/**
 * Queues a capture for a booking. Calls within `delay` ms are merged into one
 * request (later values win), so typing in the checkout form sends one update
 * once the visitor pauses. Only booking_key is required; empty customer fields
 * are not sent (gift group fields are: "" clears them). Does nothing while
 * tracking is disabled.
 */
export const queueCapture = (fields, { delay = 0 } = {}) => {
  const payload = cleanPayload(fields || {});
  if (!payload.booking_key) return;
  if (!TRACKED_FLOWS.has(payload.react_flow)) return;
  loadFlexicartSettings().then(() => {
    if (!isCaptureEnabled() || capturePaused) return;
    if (pending && pending.payload.booking_key !== payload.booking_key) {
      // A new booking replaces the old one: send what was waiting first.
      clearTimeout(pending.timer);
      flushPending();
    }
    const previous = pending?.payload || {};
    const merged = { ...previous, ...payload };
    // Gift groups are merged field by field: the tracker and Checkout each
    // send part of gift_details.
    GIFT_GROUPS.forEach((group) => {
      if (previous[group] && payload[group]) {
        merged[group] = { ...previous[group], ...payload[group] };
      }
    });
    if (pending) clearTimeout(pending.timer);
    pending = { payload: merged, timer: setTimeout(flushPending, delay) };
  });
};

/** Drops queued captures and aborts the one being sent. */
export const cancelCaptures = () => {
  if (pending) clearTimeout(pending.timer);
  pending = null;
  inFlight?.abort();
};

/** Billing form (sgbm_field_N) -> capture customer fields. State is dropped. */
export const customerFromBilling = (billdata, { emailValid, phone }) => {
  const customer = {
    first_name: billdata.sgbm_field_1,
    last_name: billdata.sgbm_field_2,
    // A half-typed email is not sent (the server would refuse it).
    email: emailValid ? billdata.sgbm_field_3 : "",
    phone,
    address: billdata.sgbm_field_5,
    city: billdata.sgbm_field_6,
    country: billdata.sgbm_field_8,
    postcode: billdata.sgbm_field_9,
  };
  return Object.fromEntries(
    CUSTOMER_FIELDS.map((key) => [key, customer[key] ?? ""]),
  );
};

// ---------------------------------------------------------------------------
// GDPR opt-out ("No thanks")
// ---------------------------------------------------------------------------

/**
 * Stops capture on this page at once, then asks the server to delete the
 * tracked cart and set the opt-out cookie. Resolves true when the server
 * confirmed. On a failure the cookie is usually still set; capture stays off.
 */
export const optOutOfTracking = async () => {
  optedOut = true;
  cancelCaptures();
  emit();
  await loadFlexicartSettings();
  const url = config?.gdpr_opt_out_url;
  if (!url) return false;
  const result = await flexicartPost(url, {});
  if (result.ok) {
    config = {
      ...config,
      enabled: false,
      tracking_opted_out: true,
      show_gdpr_notice: false,
    };
    emit();
    return true;
  }
  console.error("Cart tracking opt-out failed.", result.status, result.code);
  return false;
};

// ---------------------------------------------------------------------------
// Recovery (email link ?fba_token=...)
// ---------------------------------------------------------------------------

/** The recovery token in the page URL, or "" when there is none. */
export const readRecoveryToken = () => {
  try {
    return (
      new URLSearchParams(window.location.search).get(RECOVERY_TOKEN_PARAM) ||
      ""
    );
  } catch {
    return "";
  }
};

/** Removes the token from the address bar, keeping every other parameter. */
export const removeRecoveryTokenFromUrl = () => {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(RECOVERY_TOKEN_PARAM)) return;
    url.searchParams.delete(RECOVERY_TOKEN_PARAM);
    window.history.replaceState(window.history.state, "", url.toString());
  } catch {
    /* old browser: leave the URL as it is */
  }
};

export const pauseCapture = () => {
  capturePaused = true;
  cancelCaptures();
};

export const resumeCapture = () => {
  capturePaused = false;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calls the recovery endpoint for a token. Not gated on capture "enabled":
 * the endpoint checks its own eligibility. "Busy" (another recovery request
 * for the same cart is running) is retried a few times.
 * Resolves with flexicartPost's result; result.data is the recovery on success.
 */
export const recoverCart = async (token) => {
  await loadFlexicartSettings();
  const url = config?.recover_url;
  if (!url) {
    return {
      ok: false,
      status: 503,
      code: "flexicart_recovery_unavailable",
      data: null,
    };
  }
  let result;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await wait(1000 * attempt);
    result = await flexicartPost(url, { token });
    if (!(result.status === 409 && result.code === "flexicart_recovery_busy"))
      break;
  }
  return result;
};
