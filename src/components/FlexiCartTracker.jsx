import { useEffect } from "react";
import { useSelector } from "react-redux";
import {
  currentPageUrl,
  loadFlexicartSettings,
  queueCapture,
  TRACKED_FLOWS,
} from "../Utils/flexicart";
import { useFlexicart } from "../Utils/useFlexicart";

/**
 * Tells FlexiCart about each booking of this shortcode: when /addtocart gives
 * a booking key (any step of any tracked flow), the base cart the parent just
 * created is tagged with this flow and page. Customer details are sent by
 * Checkout. Renders nothing.
 */
export default function FlexiCartTracker({ flowId }) {
  const bookingkey = useSelector((state) => state.step3.bookingkey);
  const { enabled } = useFlexicart();
  const tracked = TRACKED_FLOWS.has(flowId);

  useEffect(() => {
    if (tracked) loadFlexicartSettings();
  }, [tracked]);

  useEffect(() => {
    if (!tracked || !enabled || !bookingkey) return;
    queueCapture({
      booking_key: bookingkey,
      react_flow: flowId,
      checkout_page_url: currentPageUrl(),
    });
  }, [tracked, enabled, bookingkey, flowId]);

  return null;
}
