import moment from "moment";
import axiosInstance from "./Interceptor";

// Extra time slots (bm-capacity/v1/extras/{type}/{id}/availability).
//
// The chosen start of each timed extra is sent to /addtocart as
// capacity_extra_times: { "{type}:{id}:parent:{parentServiceId}": "HH:mm" }.
// The server reserves the extra at that time and refuses the booking when a
// timed extra has none.

const capacityUrl = (path) =>
  `${String(axiosInstance.defaults.baseURL || "").replace(/\/booking\/v1\/?$/, "/bm-capacity/v1")}${path}`;

export const extraType = (product) =>
  String(product?.extra_type ?? "").trim() || "local";

// The service the extra belongs to: the booked service, or in a bundle the
// component service that offers it.
export const extraParentId = (product, serviceId) =>
  Number(product?.extra_parent_service_id) || Number(serviceId) || 0;

export const extraTimeKey = (product, serviceId) =>
  `${extraType(product)}:${product?.id}:parent:${extraParentId(product, serviceId)}`;

// Add-on services always book one of their own slots. Local/global extras
// need a time only when set to "within stay" or "fixed time".
export const needsExtraTime = (product) =>
  extraType(product) === "service_extra" ||
  ["inherit", "fixed"].includes(String(product?.time_mode || "none"));

const TIME_FORMATS = ["HH:mm", "H:mm", "HH:mm:ss", "h:mm A", "hh:mm A"];

// "HH:mm" start of a slot label ("13:00 - 14:00", "1:00 PM") or slot object.
export const slotStart = (value) => {
  if (!value) return "";
  const raw =
    typeof value === "string"
      ? value
      : value.from || value.slot_label || value.label || value.slot || "";
  const first = String(raw).split(/\s*[-–—]\s*/)[0].trim();
  const parsed = moment(first, TIME_FORMATS, true);
  return parsed.isValid() ? parsed.format("HH:mm") : "";
};

// Start of the parent booking the extra is attached to. Bundles: the start
// picked for the component service that offers the extra.
export const parentStart = (product, cartService, serviceId, slot) => {
  const parent = extraParentId(product, serviceId);
  const components = Array.isArray(cartService?.selected_component_slots)
    ? cartService.selected_component_slots
    : [];
  const component = components.find(
    (item) => Number(item?.service_id) === parent,
  );
  return (
    slotStart(component) ||
    slotStart(slot) ||
    slotStart(cartService?.slot) ||
    ""
  );
};

export const slotLabel = (slot) =>
  [slot?.from, slot?.to].filter(Boolean).join(" - ");

// Whether a slot can take this quantity (add-on services list the
// quantities each appointment allows).
export const slotFits = (slot, quantity) =>
  Boolean(slot?.bookable) &&
  Number(slot?.capacity_left) >= quantity &&
  (!Array.isArray(slot?.allowed_quantities) ||
    slot.allowed_quantities.map(Number).includes(quantity));

/**
 * GET bm-capacity/v1/extras/{type}/{id}/availability for one extra.
 * parentGuests: the main booking's participants (add-on services count them
 * against shared capacity); pass null to leave them out.
 */
export const fetchExtraAvailability = async (
  { product, serviceId, date, start, quantity, lineKey, parentGuests },
  signal,
) => {
  const params = new URLSearchParams({
    service_id: String(extraParentId(product, serviceId)),
    date: moment(date).format("YYYY-MM-DD"),
    start,
    quantity: String(quantity),
    line_key: lineKey || "",
  });
  if (extraType(product) === "service_extra" && parentGuests?.length > 0) {
    params.set("parent_quantity", String(parentGuests.length));
    params.set("parent_guests", JSON.stringify(parentGuests));
  }
  const { data } = await axiosInstance.get(
    capacityUrl(
      `/extras/${extraType(product)}/${product.id}/availability?${params}`,
    ),
    { signal },
  );
  return data || {};
};

/**
 * Chosen time of an extra in a recovered selection (the /addtocart payload):
 * by its own key, or any key for that extra when no parent was sent.
 */
export const findExtraTime = (times, type, id, parent) => {
  if (!times || typeof times !== "object") return "";
  const exact = times[`${type}:${id}:parent:${parent}`];
  if (exact) return String(exact);
  const prefix = `${type}:${id}:parent:`;
  const key = Object.keys(times).find((item) => item.startsWith(prefix));
  return key ? String(times[key] || "") : "";
};
