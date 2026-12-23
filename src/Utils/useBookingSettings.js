import { useEffect } from "react";
import { useDispatch } from "react-redux";
import {
  setRegionalPreferences,
  setStripeKey,
  setViewSettings,
} from "../store/step1Slice";
import { cachedGet, SESSION_TTL } from "./Interceptor";
import { darkenHex } from "./Functions";

// Loads /settings once per mount: brand colours, the Stripe key (Payment
// step), regional preferences and the service view type. Used by every step
// bar (Steps.jsx, GiftCardSteps.jsx).
export default function useBookingSettings() {
  const dispatch = useDispatch();

  useEffect(() => {
    const getSettings = async () => {
      try {
        const response = await cachedGet("/settings", { ttl: SESSION_TTL });
        const settings = response.data;

        // Set CSS custom property
        if (settings.data.primary_color) {
          document.documentElement.style.setProperty(
            "--primary-color",
            settings.data.primary_color,
          );

          document.documentElement.style.setProperty(
            "--darkblue-color",
            darkenHex(settings.data.primary_color, 56),
          );
        }
        if (settings.data.stripe_public_key) {
          dispatch(setStripeKey(settings.data.stripe_public_key));
        }
        // Country / phone country / timezone / currency used across the forms.
        dispatch(
          setRegionalPreferences(settings.data.regional_preferences || null),
        );
        // Service / extra page view: when show_grid_list_button is false, the
        // pages always use default_view_type and hide the view buttons.
        const viewType = String(settings.data.default_view_type || "")
          .trim()
          .toLowerCase();
        dispatch(
          setViewSettings({
            showGridListButton: ![false, 0, "0", "false"].includes(
              settings.data.show_grid_list_button,
            ),
            defaultViewType: ["grid", "list", "slider"].includes(viewType)
              ? viewType
              : "grid",
          }),
        );
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    getSettings();
  }, [dispatch]);
}
