import { Suspense, lazy } from "react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { __ } from "./i18n";

// Declared at module scope: lazy() inside the component body creates new
// component types on every render, which remounts the whole booking tree.
const Layout = lazy(() => import("./components/Layout"));
const Component = lazy(() => import("./pages/Component"));
const SgbmDateGift = lazy(() => import("./pages/SgbmDateGift"));
const Thankyou = lazy(() => import("./pages/Thankyou"));
const SgbmService = lazy(() => import("./pages/SgbmService"));
const SgbmCategory = lazy(() => import("./pages/SgbmCategory"));
const RedeemGift = lazy(() => import("./pages/RedeemGift"));
const RedeemThankyou = lazy(() => import("./pages/RedeemThankyou"));
const SgbmOpenDatePurchase = lazy(() => import("./pages/SgbmOpenDatePurchase"));
const OpenDateThankyou = lazy(() => import("./pages/OpenDateThankyou"));
const SgbmCheckin = lazy(() => import("./pages/SgbmCheckin"));
const CheckinThankyou = lazy(() => import("./pages/CheckinThankyou"));
const SgbmWidget = lazy(() => import("./pages/SgbmWidget"));
const SgbmssOpenCalendar = lazy(() => import("./pages/SgbmssOpenCalendar"));
const SgbmSingleService = lazy(() => import("./pages/SgbmSingleService"));
const SgbmGiftCard = lazy(() => import("./pages/SgbmGiftCard"));

export default function App({ initialRoute = "/", ...props }) {
  return (
    <MemoryRouter initialEntries={[initialRoute]}>
      <Suspense
        fallback={<div className="p-8 text-center">{__("Loading...")}</div>}
      >
        <Routes>
          <Route path="/" element={<Layout {...props} />}>
            <Route index element={<SgbmDateGift {...props} />} />
            <Route
              path="startingservice"
              element={<SgbmService {...props} />}
            />
            <Route
              path="startingcategory"
              element={<SgbmCategory {...props} />}
            />
            <Route
              path="opendatepurchase"
              element={<SgbmOpenDatePurchase {...props} />}
            />
            <Route
              path="ssopencalendar"
              element={<SgbmssOpenCalendar {...props} />}
            />
            <Route
              path="singleservice"
              element={<SgbmSingleService {...props} />}
            />
            <Route path="giftcard" element={<SgbmGiftCard {...props} />} />
            <Route path="*" element={<h1>{__("Page Not Found")}</h1>} />
          </Route>
          <Route path="redeemgift" element={<RedeemGift {...props} />} />
          <Route path="thankyou" element={<Thankyou />} />
          <Route path="redeem-thankyou" element={<RedeemThankyou />} />
          <Route path="opendate-thankyou" element={<OpenDateThankyou />} />
          <Route path="checkin" element={<SgbmCheckin {...props} />} />
          <Route path="checkin-thankyou" element={<CheckinThankyou />} />
          <Route path="widget" element={<SgbmWidget {...props} />} />
        </Routes>
      </Suspense>
    </MemoryRouter>
  );
}
