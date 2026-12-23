import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  date: "",
  receiverInfo: {
    firstName: "",
    lastName: "",
    email: "",
    phoneNumber: "",
    country: "",
    state: "",
    city: "",
    zip: "",
    postcode: "",
    address: "",
  },
  step: "datestep",
  redeemstep: "codestep",
  couponcode: [],
  // Coupons already applied to a booking via /apply-coupon (checkout page):
  // { bookingKey, codes }. The payment step skips these so they aren't
  // applied twice.
  bookingCoupons: { bookingKey: null, codes: [] },
  loading: false,
  category: "",
  gift: false,
  giftCustomization: {
    occasionId: null,
    occasionSlug: "",
    giftType: "New Year",
    template: "happy-new-year",
    templateName: "Happy New Year",
    templateSettings: {},
    message: "",
    font: "Roboto",
    fontFamily: "Roboto, Arial, sans-serif",
    delivery: "recipient",
    schedule: false,
    deliveryDate: "",
    deliveryTime: "",
  },
  all: false,
  voucher: null,
  stripe_key: null,
  topbar: false,
  opendatepurchase: false,
  // Gift card shortcode (#react_sgbm_gift_card): a balance gift card, not a
  // service booking.
  giftcardpurchase: false,
  // Gift card shortcode: the chosen card and amount (step 1) and how it is
  // personalised (step 2). card is the card as listed on step 1. The
  // recipient's name and email are kept in receiverInfo, the same place as
  // for service gifts, which Checkout validates and sends.
  // delivery: "recipient_email" (emailed to the recipient) or
  // "purchaser_email" (a PDF emailed to the buyer), as on the native checkout.
  giftCard: {
    card: null,
    amount: null,
    details: {
      color: "",
      message: "",
      // Message font (gift font key, as on the native checkout).
      font: "dm-sans",
      delivery: "recipient_email",
    },
  },
  // Gift card credit used to pay this checkout (/gift-card-credit), as
  // returned by the server plus bookingKey; null when none was checked yet.
  // Only counts for the booking it was checked for.
  giftCardCredit: null,
  redeemBooking: false,
  redeemUpsell: false,
  // From /settings: null = not loaded (use the automatic view rule).
  // { showGridListButton, defaultViewType } once loaded.
  viewSettings: null,
  // /settings regional_preferences: { country, timezone, currency,
  // default_phone_country }. null until loaded.
  regionalPreferences: null,
};

const step1Slice = createSlice({
  name: "step1",
  initialState,
  reducers: {
    setDate: (state, action) => {
      state.date = action.payload;
    },
    setReceiverInfo: (state, action) => {
      state.receiverInfo = { ...state.receiverInfo, ...action.payload };
    },
    setStep: (state, action) => {
      state.step = action.payload;
    },
    setRedeemStep: (state, action) => {
      state.redeemstep = action.payload;
    },
    setBookingCoupons: (state, action) => {
      state.bookingCoupons = action.payload;
    },
    setCouponlist: (state, action) => {
      state.couponcode = action.payload;
    },
    setLoading: (state, action) => {
      state.loading = action.payload;
    },
    setCategory: (state, action) => {
      state.category = action.payload;
    },
    setGift: (state, action) => {
      state.gift = action.payload;
    },
    setGiftCustomization: (state, action) => {
      state.giftCustomization = {
        ...state.giftCustomization,
        ...action.payload,
      };
    },
    setAll: (state, action) => {
      state.all = action.payload;
    },
    setVoucher: (state, action) => {
      state.voucher = action.payload;
    },
    setStripeKey: (state, action) => {
      state.stripe_key = action.payload;
    },
    setTopbar: (state, action) => {
      state.topbar = action.payload;
    },
    setOpenDatePurchase: (state, action) => {
      state.opendatepurchase = action.payload;
    },
    setGiftCardPurchase: (state, action) => {
      state.giftcardpurchase = action.payload;
    },
    // { card, amount }: a newly chosen card or amount.
    setGiftCardSelection: (state, action) => {
      state.giftCard = { ...state.giftCard, ...action.payload };
    },
    // Personalise fields (colour, recipient, message, delivery...).
    setGiftCardDetails: (state, action) => {
      state.giftCard = {
        ...state.giftCard,
        details: { ...state.giftCard.details, ...action.payload },
      };
    },
    setGiftCardCredit: (state, action) => {
      state.giftCardCredit = action.payload;
    },
    setRedeemBooking: (state, action) => {
      state.redeemBooking = action.payload;
    },
    setRegionalPreferences: (state, action) => {
      state.regionalPreferences = action.payload;
    },
    setViewSettings: (state, action) => {
      state.viewSettings = action.payload;
    },
    setRedeemUpsell: (state, action) => {
      state.redeemUpsell = action.payload;
    },
  },
});

export const {
  setDate,
  setReceiverInfo,
  setStep,
  setRedeemStep,
  setCouponlist,
  setBookingCoupons,
  setLoading,
  setCategory,
  setGift,
  setGiftCustomization,
  setAll,
  setVoucher,
  setStripeKey,
  setTopbar,
  setOpenDatePurchase,
  setGiftCardPurchase,
  setGiftCardSelection,
  setGiftCardDetails,
  setGiftCardCredit,
  setRedeemBooking,
  setRedeemUpsell,
  setViewSettings,
  setRegionalPreferences,
} = step1Slice.actions;
// The gift card shortcode's choice. A session saved before giftCard existed
// rehydrates step1 without it, so fall back to the empty value.
export const selectGiftCard = (state) =>
  state.step1.giftCard || initialState.giftCard;

export default step1Slice.reducer;
