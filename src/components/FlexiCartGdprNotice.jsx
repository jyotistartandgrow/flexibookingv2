import { useState } from "react";
import { sanitizeHtml } from "../Utils/Functions";
import { optOutOfTracking } from "../Utils/flexicart";
import { useFlexicart } from "../Utils/useFlexicart";
import { __ } from "../i18n";

/**
 * GDPR notice above the checkout billing form, with the "No thanks" opt-out.
 * Shown only when FlexiCart says so (tracking active + notice enabled). The
 * merchant's text may hold simple HTML (e.g. a privacy link): sanitized.
 */
export default function FlexiCartGdprNotice() {
  const { showGdprNotice, gdprText } = useFlexicart();
  const [busy, setBusy] = useState(false);

  if (!showGdprNotice || !gdprText.trim()) return null;

  const decline = async () => {
    setBusy(true);
    // Tracking stops and the notice hides at once; the request runs after.
    await optOutOfTracking();
    setBusy(false);
  };

  return (
    <div className="fx-gdpr-notice" role="note">
      <span
        className="fx-gdpr-notice__text"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(gdprText) }}
      />{" "}
      <button
        type="button"
        className="fx-gdpr-notice__decline"
        onClick={decline}
        disabled={busy}
      >
        {__("No thanks")}
      </button>
    </div>
  );
}
