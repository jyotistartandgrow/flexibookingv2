import axios from "axios";
import { initI18n } from "../i18n";

// Absolute even when VITE_API_URL is a path (the dev server's /wp-json proxy,
// vite.config.js): helpers derive sibling REST URLs from this base (e.g.
// bm-capacity/v1), and axios would prefix a relative one with the base again.
const apiBaseUrl = (() => {
  const url = import.meta.env.VITE_API_URL;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
})();

const axiosInstance = axios.create({
  baseURL: apiBaseUrl,
});

// Keep nonce bootstrapping outside the main instance so requesting `/nonce`
// does not recursively run the authenticated request interceptor.
const nonceClient = axios.create({
  baseURL: apiBaseUrl,
});

let cachedNonce = null;
// WordPress REST nonce ("wp_rest") from the same /nonce answer. Only the
// FlexiCart endpoints send it (X-WP-Nonce); booking calls keep X-Booking-Nonce.
let cachedRestNonce = null;
let nonceRequest = null;

const readNonce = (response) =>
  response?.data?.data?.nonce ?? response?.data?.nonce;

const readRestNonce = (response) =>
  response?.data?.data?.rest_nonce ?? response?.data?.rest_nonce;

const fetchNonce = async () => {
  const response = await nonceClient.get("/nonce");
  const nonce = readNonce(response);

  if (!nonce) {
    throw new Error("The booking API did not return a nonce.");
  }

  cachedNonce = nonce;
  cachedRestNonce = readRestNonce(response) || null;
  return nonce;
};

const getNonce = (forceRefresh = false) => {
  if (forceRefresh) {
    cachedNonce = null;
  }

  if (cachedNonce) {
    return Promise.resolve(cachedNonce);
  }

  if (!nonceRequest) {
    nonceRequest = fetchNonce().finally(() => {
      nonceRequest = null;
    });
  }

  return nonceRequest;
};

const refreshNonce = (failedNonce) => {
  // Another failed request may already have refreshed the shared nonce.
  if (cachedNonce && cachedNonce !== failedNonce) {
    return Promise.resolve(cachedNonce);
  }

  return getNonce(true);
};

const setHeader = (config, name, value) => {
  if (typeof config.headers?.set === "function") {
    config.headers.set(name, value);
  } else {
    config.headers = {
      ...(config.headers || {}),
      [name]: value,
    };
  }
};

const setNonceHeader = (config, nonce) => {
  setHeader(config, "X-Booking-Nonce", nonce);
  config._bookingNonceValue = nonce;
};

const getErrorCode = (response) =>
  response?.data?.code ?? response?.data?.data?.code;

export const initializeBookingNonce = () => getNonce();

// The REST nonce for X-WP-Nonce. forceRefresh fetches a new /nonce (after a
// 403 invalid nonce); null when the API doesn't send one.
export const getRestNonce = async (forceRefresh = false) => {
  await getNonce(forceRefresh);
  return cachedRestNonce;
};

axiosInstance.interceptors.request.use(
  async (config) => {
    const [nonce, locale] = await Promise.all([getNonce(), initI18n()]);

    setNonceHeader(config, nonce);
    // Run the API in the language the UI was rendered in, so messages,
    // service data and the language saved on the booking match the page.
    setHeader(config, "X-Booking-Locale", locale);
    // Native voucher REST handlers also validate the AJAX nonce in the body.
    // Form bodies arrive as URLSearchParams, or as an encoded string when a request is retried.
    const isFormString =
      typeof config.data === "string" && !config.data.trim().startsWith("{");
    if (
      config.bookingNonceBody &&
      (config.data instanceof URLSearchParams || isFormString)
    ) {
      const form = new URLSearchParams(config.data);
      form.set("nonce", nonce);
      config.data = form;
    } else if (config.bookingNonceBody) {
      const body =
        typeof config.data === "string" ? JSON.parse(config.data) : config.data;
      config.data = { ...body, nonce };
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

axiosInstance.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    const response = error.response;
    const originalRequest = error.config;
    const isInvalidNonce =
      response?.status === 403 &&
      getErrorCode(response) === "bm_rest_invalid_nonce";

    if (
      isInvalidNonce &&
      originalRequest &&
      !originalRequest._bookingNonceRetried
    ) {
      originalRequest._bookingNonceRetried = true;

      try {
        const nonce = await refreshNonce(originalRequest._bookingNonceValue);
        setNonceHeader(originalRequest, nonce);
        return axiosInstance(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError.response || refreshError);
      }
    }

    return Promise.reject(response || error);
  },
);

// ---------------------------------------------------------------------------
// GET response cache
//
// Same URL within the TTL → the stored response, without a request. Calls for
// a URL already in flight share that request. Availability data (services,
// service details, extras, slot calendars) is cached for AVAILABILITY_TTL; the
// booking itself is always validated by /addtocart and /checkout on the server.
// ---------------------------------------------------------------------------
export const AVAILABILITY_TTL = 60 * 1000;
export const SESSION_TTL = Infinity;

const responseCache = new Map(); // url -> { expires, promise, settled }

export const cachedGet = (url, { ttl = AVAILABILITY_TTL, ...config } = {}) => {
  const now = Date.now();
  const entry = responseCache.get(url);
  if (entry && entry.expires > now) {
    return entry.promise;
  }

  const promise = axiosInstance.get(url, config).then(
    (response) => {
      const current = responseCache.get(url);
      if (current?.promise === promise) {
        // A failed status in the body (status != 200) is not worth keeping.
        const status = response?.data?.status;
        if (status !== undefined && Number(status) !== 200) {
          responseCache.delete(url);
        } else {
          current.settled = true;
        }
      }
      return response;
    },
    (error) => {
      if (responseCache.get(url)?.promise === promise) {
        responseCache.delete(url);
      }
      throw error;
    },
  );
  responseCache.set(url, { expires: now + ttl, promise, settled: false });
  return promise;
};

// True when cachedGet(url) would answer at once from a stored response (not
// one still in flight). Lets pages skip the loader for data they already have.
export const isCached = (url) => {
  const entry = responseCache.get(url);
  return Boolean(entry && entry.settled && entry.expires > Date.now());
};

// Drop cached availability (everything with a finite TTL). Session data such
// as /service-categories stays.
export const clearAvailabilityCache = () => {
  responseCache.forEach((entry, url) => {
    if (entry.expires !== Infinity) responseCache.delete(url);
  });
};

// A refused /addtocart (e.g. capacity taken meanwhile) or a placed order
// means the cached availability is out of date.
axiosInstance.interceptors.response.use(
  (response) => {
    const url = String(response?.config?.url || "");
    const method = String(response?.config?.method || "").toLowerCase();
    if (method === "post") {
      // /addtocart answers status 200 even when it refuses the booking; only
      // an accepted booking comes back with a booking_string.
      const refused =
        (response?.data?.status !== undefined &&
          Number(response.data.status) !== 200) ||
        !response?.data?.data?.booking_string;
      if (
        // /checkout only, not /checkout-fields.
        /\/checkout(?![\w-])/.test(url) ||
        (/\/addtocart\b/.test(url) && refused)
      ) {
        clearAvailabilityCache();
      }
    }
    return response;
  },
  (error) => {
    const url = String(error?.config?.url || "");
    if (/\/(addtocart|checkout)\b/.test(url)) clearAvailabilityCache();
    return Promise.reject(error);
  },
);

export default axiosInstance;
