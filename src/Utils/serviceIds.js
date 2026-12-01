/**
 * data-service-ids="1,2,3" on a shortcode limits every service-related API
 * call to those services. Returns "1,2,3", or "" when no filter is set.
 * The API rejects anything but positive IDs, so other entries are dropped.
 */
export const getServiceIdsParam = (serviceIds) =>
  (Array.isArray(serviceIds) ? serviceIds : [])
    .map((id) => String(id).trim())
    .filter((id) => /^[1-9][0-9]*$/.test(id))
    .join(",");

/** "&service_id=1,2,3" for a query string, or "" when no filter is set. */
export const serviceIdsQuery = (serviceIds) => {
  const ids = getServiceIdsParam(serviceIds);
  return ids ? `&service_id=${ids}` : "";
};
