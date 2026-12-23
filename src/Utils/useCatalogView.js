import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import useDeviceType from "./useDeviceType";

// Grid / list / slider view of a list of cards, with the same default rule
// as the Services page (Service.jsx):
// - /settings show_grid_list_button false: always default_view_type, and the
//   view buttons are hidden (fixedViewType). On mobile a "grid" default is
//   shown as list.
// - otherwise by the number of items:
//   desktop: 1 → list, 2–8 → grid, 9–12 → slider, more → list
//   mobile:  1–2 → grid, more → slider
// The visitor can still switch views with the buttons.
export default function useCatalogView(itemCount) {
  const isDesktop = useDeviceType();
  const [view, setView] = useState("grid");
  const viewSettings = useSelector((state) => state.step1.viewSettings);
  const settingsViewType =
    viewSettings && viewSettings.showGridListButton === false
      ? viewSettings.defaultViewType
      : null;
  const fixedViewType =
    settingsViewType === "grid" && !isDesktop ? "list" : settingsViewType;

  useEffect(() => {
    if (fixedViewType) {
      setView(fixedViewType);
      return;
    }
    if (itemCount === 0) return;
    if (isDesktop) {
      if (itemCount === 1) setView("list");
      else if (itemCount <= 8) setView("grid");
      else if (itemCount <= 12) setView("slider");
      else setView("list");
    } else if (itemCount <= 2) {
      setView("grid");
    } else {
      setView("slider");
    }
  }, [itemCount, isDesktop, fixedViewType]);

  return { view, setView, fixedViewType, isDesktop };
}
