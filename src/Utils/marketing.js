/**
 * Marketing & Analytics purchase tracking for the V2 thank-you pages.
 *
 * WordPress owns everything else: when tracking is enabled it prints the GTM
 * container (managed installation) and enqueues `booking-management-marketing.js`,
 * which handles consent mode, Test Mode (`flexibooking_test_purchase`),
 * enhanced conversions and duplicate suppression. React only hands over the
 * purchase bridge returned by `/thankyou` (`{ context, confirmationToken }`).
 *
 * `window.bmMarketingQueue` works in both load orders: before the plugin script
 * runs it is a plain array that the script drains; afterwards the script
 * replaces it with `{ push: trackPurchase }`.
 */
export const trackMarketingPurchase = (bridge) => {
  if (typeof window === "undefined") return;
  if (!bridge || bridge.context !== "purchase" || !bridge.confirmationToken) {
    return;
  }

  try {
    if (window.FlexiBookingMarketing?.trackPurchase) {
      window.FlexiBookingMarketing.trackPurchase(bridge);
      return;
    }
    window.bmMarketingQueue = window.bmMarketingQueue || [];
    window.bmMarketingQueue.push(bridge);
  } catch {
    // Tracking must never break the confirmation page.
  }
};
