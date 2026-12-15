import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  checkoutkey: null,
  paymentstring: null,
  selectedPaymentMethod: null,
  session_expired: false,
  billingDetails: {},
  // Customer details from a FlexiCart recovery link (email, first_name, ...).
  // Checkout copies them into its billing form once, then clears them.
  recoveredCustomer: null,
};

const step4Slice = createSlice({
  name: "step4",
  initialState,
  reducers: {
    setCheckoutkey: (state, action) => {
      state.checkoutkey = action.payload;
    },
    setPaymentstring: (state, action) => {
      state.paymentstring = action.payload;
    },
    setSelectedPaymentMethod: (state, action) => {
      state.selectedPaymentMethod = action.payload;
    },
    setSessionExpired: (state, action) => {
      state.session_expired = action.payload;
    },
    setBillingDetails: (state, action) => {
      state.billingDetails = action.payload;
    },
    setRecoveredCustomer: (state, action) => {
      state.recoveredCustomer = action.payload;
    },
    sessionClear: (state) => {
      state.checkoutkey = null;
      state.paymentstring = null;
      state.selectedPaymentMethod = null;
      state.session_expired = false;
      state.billingDetails = {};
      state.bookingkey = null;
    },
  },
});

export const {
  setCheckoutkey,
  setPaymentstring,
  setSelectedPaymentMethod,
  setSessionExpired,
  setBillingDetails,
  setRecoveredCustomer,
  sessionClear,
} = step4Slice.actions;
export default step4Slice.reducer;
