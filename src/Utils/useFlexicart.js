import { useSyncExternalStore } from "react";
import { getFlexicartSnapshot, subscribeFlexicart } from "./flexicart";

/** Page-wide FlexiCart state: { loaded, enabled, showGdprNotice, gdprText }. */
export const useFlexicart = () =>
  useSyncExternalStore(subscribeFlexicart, getFlexicartSnapshot);
