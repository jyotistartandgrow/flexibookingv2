import { useEffect, useState, useRef } from "react";
import logo from "../assets/logo.webp";
import { useDispatch, useSelector } from "react-redux";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import axiosInstance from "../Utils/Interceptor";
import { trackMarketingPurchase } from "../Utils/marketing";
import moment from "moment";
import { decodeHtml } from "../Utils/Functions";
import { useReactToPrint } from "react-to-print";
import { setLoading } from "../store/step1Slice";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import Swal from "sweetalert2";
import { __, sprintf, withElement, getLanguageClass } from "../i18n";
import GiftCardSheet from "./GiftCardSheet";
import { downloadGiftCardPdf } from "../Utils/giftCardPdf";

export default function Thankyou() {
  const dispatch = useDispatch();
  const componentRef = useRef();
  const giftCardRef = useRef();
  const [giftCardBusy, setGiftCardBusy] = useState(false);
  const reduxBookingKey = useSelector((state) => state.step3.bookingkey);
  // Keep this receipt's key after app/reset clears the checkout state.
  const [bookingkey] = useState(() => reduxBookingKey);
  const loading = useSelector((state) => state.step1.loading);
  const reduxPaymentMethod = useSelector(
    (state) => state.step4.selectedPaymentMethod,
  );
  const [selectedPaymentMethod] = useState(() => reduxPaymentMethod);
  const [bookingData, setBookingData] = useState(null);
  const [email, setEmail] = useState("");
  const qrCodeImage = bookingData?.qrcode
    ? `data:image/png;base64,${bookingData.qrcode}`
    : "https://placehold.co/200x200?text=QR+Code";
  const paymentMethodLabel =
    {
      online: __("Online"),
      cash_on_delivery: __("Pay at Service / Cash on Delivery"),
    }[selectedPaymentMethod] ||
    selectedPaymentMethod?.replaceAll("_", " ") ||
    __("Card");
  const receiptProducts = bookingData?.product_details?.products || [];
  const bundleProducts = receiptProducts.filter(
    (product) =>
      product?.item_type === "bundle" &&
      Array.isArray(product?.bundle_components),
  );

  const formatReceiptAmount = (amount) => {
    if (amount === null || amount === undefined || amount === "") return "-";

    const decodedAmount = decodeHtml(String(amount));
    if (/[^\d.,\s-]/.test(decodedAmount)) return decodedAmount;

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount)) return decodedAmount;

    const priceTemplate = decodeHtml(
      String(bookingData?.products?.[0]?.price || ""),
    );
    const firstDigit = priceTemplate.search(/\d/);
    const lastDigit = Math.max(
      ...Array.from({ length: 10 }, (_, digit) =>
        priceTemplate.lastIndexOf(String(digit)),
      ),
    );
    const usesCommaDecimal =
      priceTemplate.lastIndexOf(",") > priceTemplate.lastIndexOf(".");
    const formattedNumber = new Intl.NumberFormat(
      usesCommaDecimal ? "de-DE" : "en-US",
      {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      },
    ).format(numericAmount);

    if (firstDigit < 0 || lastDigit < 0) return formattedNumber;
    return `${priceTemplate.slice(0, firstDigit)}${formattedNumber}${priceTemplate.slice(lastDigit + 1)}`;
  };

  const getBundlePricing = (bundleProduct) => {
    const selectedBundle = bookingData?.product_details?.selected_bundle;
    const productBundleId =
      bundleProduct?.bundle_id ??
      bundleProduct?.bundle_components?.[0]?.bundle_id;
    if (
      selectedBundle &&
      (!productBundleId ||
        Number(selectedBundle?.bundle_id) === Number(productBundleId))
    ) {
      return selectedBundle;
    }
    return bundleProduct?.pricing || {};
  };

  const getBundleComponentSlot = (bundleProduct, component) => {
    const selectedSlots = [
      ...(Array.isArray(bundleProduct?.selected_component_slots)
        ? bundleProduct.selected_component_slots
        : []),
      ...(Array.isArray(
        bookingData?.product_details?.selected_bundle?.selected_component_slots,
      )
        ? bookingData.product_details.selected_bundle.selected_component_slots
        : []),
    ];
    const selectedSlot = selectedSlots.find(
      (slotItem) =>
        Number(slotItem?.bundle_item_id) ===
          Number(component?.bundle_item_id) ||
        Number(slotItem?.position ?? slotItem?.component_position) ===
          Number(component?.component_position),
    );
    if (selectedSlot?.slot || selectedSlot?.slot_label) {
      return selectedSlot.slot || selectedSlot.slot_label;
    }
    if (component?.slot_label) return component.slot_label;
    if (component?.from && component?.to) {
      return `${component.from} - ${component.to}`;
    }
    return "-";
  };

  const bookingdetail = async () => {
    dispatch(setLoading(true));
    const { data } = await axiosInstance.post(`/thankyou`, {
      booking_key: bookingkey,
      marketing: true,
    });
    if (data && data.status == 200) {
      setBookingData(data?.data);
      dispatch(setLoading(false));
      trackMarketingPurchase(data?.data?.marketing);
    }
  };

  // Gift card purchase: the card it issued (null for other orders).
  const issuedGiftCard = bookingData?.issued_gift_card?.issued
    ? bookingData.issued_gift_card
    : null;

  const copyGiftCardCode = () => {
    navigator.clipboard?.writeText(issuedGiftCard?.code || "").then(() => {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 2000,
        icon: "success",
        title: __("Gift card code copied!"),
      });
    });
  };

  const handlePrint = useReactToPrint({
    contentRef: componentRef,
    documentTitle: __("Print"),
    pageStyle: `
      @page { margin: 20mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, sans-serif; font-size: 14px; color: #222; background: #fff; }
      .fx-confirm-innerrightbox { background: #fff; padding: 20px 40px; }
      .fx-order-title { font-size: 16px; color: #444; line-height: 1.5; margin-bottom: 20px; }
      .fx-order-row { display: flex; justify-content: space-between; color: #444; font-size: 13px; font-weight: 500; margin-bottom: 10px; line-height: 1.5; }
      .fx-order-row span { color: #777; font-weight: 300; }
      .fx-order-table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
      .fx-order-table th { font-weight: 600; padding: 10px 4px; text-align: left; border-bottom: 2px solid #ddd; }
      .fx-order-table td { color: #777; font-weight: 300; padding: 10px 4px; text-align: left; border-bottom: 1px solid #eee; }
      .fx-order-table th:last-child, .fx-order-table td:last-child { text-align: right; }
      .fx-bundle-package { border-top: 1px solid #ddd; padding: 12px 0; }
      .fx-bundle-package-summary { display: flex; justify-content: space-between; gap: 16px; font-size: 13px; }
      .fx-bundle-package-summary strong, .fx-bundle-package-summary span { display: block; }
      .fx-bundle-package-note { color: #777; font-weight: 300; margin-top: 3px; }
      .fx-bundle-component-wrap { margin: 10px 0 12px; overflow: hidden; border: 1px solid #ddd; border-radius: 7px; }
      .fx-bundle-component-table { width: 100%; border-collapse: collapse; font-size: 11px; }
      .fx-bundle-component-table th { background: #f7f9fc; padding: 9px; text-align: left; }
      .fx-bundle-component-table td { padding: 9px; color: #555; border-top: 1px solid #eee; }
      .fx-bundle-component-table th:last-child, .fx-bundle-component-table td:last-child { text-align: right; }
      .fx-bundle-component-table small { display: block; margin-top: 3px; color: #777; }
      .fx-summary { border-top: 2px solid #ddd; padding-top: 15px; font-weight: 500; margin-top: 4px; }
      .fx-summary div { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
      .fx-address-block { border-top: 1px solid #ddd; margin-top: 15px; display: flex; justify-content: space-between; gap: 20px; }
      .fx-address-block h4 { margin-bottom: 8px; margin-top: 15px; font-size: 13px; font-weight: 600; }
      .fx-address-block p { font-size: 13px; color: #777; margin-top: 0; line-height: 1.5; font-weight: 300; word-break: break-word; }
      .fx-billing-shipping-notification { background: #fff7f7; width: 100%; padding: 12px; text-align: left; border-radius: 8px; border: 1px solid #ffb7b7; font-size: 14px; margin-top: 16px; border-collapse: collapse; }
      .fx-billing-shipping-notification th { padding-bottom: 6px; font-weight: 600; }
      .fx-coupon-des { color: #385f6a; }
      .fx-coupon-des .postive_price_module_discount { font-weight: bold; color: #1b9b2a; }
      .fx-qr-block { margin-top: 20px; padding-top: 20px; border-top: 1px solid #ddd; display: flex; align-items: center; justify-content: space-between; gap: 20px; }
      .fx-qr-block-text { flex: 1; }
      .fx-qr-block-text h4 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: #333; }
      .fx-qr-block-text p { margin: 0; font-size: 13px; color: #777; font-weight: 300; line-height: 1.5; }
      .fx-qr-image-wrapper { flex-shrink: 0; width: 100px; height: 100px; border: 1px solid #ddd; border-radius: 6px; padding: 6px; background: #fff; display: flex; align-items: center; justify-content: center; }
      .fx-qr-image { width: 100%; height: 100%; object-fit: contain; display: block; }
    `,
  });

  const downloadAsPDF = async () => {
    const element = componentRef.current;
    const canvas = await html2canvas(element, {
      useCORS: true,
      allowTaint: false,
      scale: 2,
      backgroundColor: "#ffffff",
    });
    const imgData = canvas.toDataURL("image/png");

    const pdf = new jsPDF("p", "mm", "a4");

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

    pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
    pdf.save("download.pdf");
  };

  const downloadGiftCard = async () => {
    if (giftCardBusy) return;
    setGiftCardBusy(true);
    try {
      const code = bookingData?.gift_card?.voucher_code || "";
      await downloadGiftCardPdf(
        giftCardRef.current,
        code ? `gift-card-${code}.pdf` : "gift-card.pdf",
      );
    } catch (error) {
      console.error("Unable to create the gift card", error);
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        title: __("Unable to download the gift card"),
      });
    } finally {
      setGiftCardBusy(false);
    }
  };

  const sendEmail = async () => {
    if (!email) {
      Swal.fire({
        toast: true,
        position: "top-end", // or 'bottom-end', 'top-start', etc.
        showConfirmButton: false,
        timer: 3000, // auto-close after 3 seconds
        icon: "error", // 'success', 'error', 'warning', 'info', 'question'
        title: __("Please provide email"),
      });
    }
    const { data } = await axiosInstance.post(`/send-email`, {
      booking_key: bookingkey,
      email,
    });
    if (data && data.status == 200) {
      if (data.data.status) {
        setEmail("");
        Swal.fire({
          toast: true,
          position: "top-end", // or 'bottom-end', 'top-start', etc.
          showConfirmButton: false,
          timer: 3000, // auto-close after 3 seconds
          icon: "success", // 'success', 'error', 'warning', 'info', 'question'
          title: __("Mail Sent successfully"),
        });
      }
    }
  };

  useEffect(() => {
    dispatch({ type: "app/reset" });
    bookingdetail();
  }, []);
  return (
    <>
      <div className={`fx-fullscreen-loader ${loading ? "show" : "hide"}`}>
        <div className="fx-seg-loader"></div>
      </div>
      <div className={`fx-booking fx-container ${getLanguageClass()}`}>
        <div className="fx-confirmation-wrapper">
          
          <div className="fx-confirm-left">
            <div className="fx-voucher-icon">
              <img
            src={logo}
            className="fx-thanku-logo"
            onClick={() => (window.location.href = "/")}
          />
              {/* <i className="pi pi-file-pdf"></i> */}
              {/* <span>{__("Voucher")}</span> */}
            </div>

            <h1>
              {sprintf(
                __("Hey %1$s %2$s!"),
                bookingData?.customer_billing?.billing_first_name ?? "",
                bookingData?.customer_billing?.billing_last_name ?? "",
              )}
            </h1>
            <h2>{__("Thanks for Your Order.")}</h2>

            <p className="fx-info-text">
              {__(
                "You will receive an email with your ticket. Please show it upon arrival to access your booked service.",
              )}
            </p>

            <div className="fx-email-box">
              <input
                type="text"
                placeholder={__("Send via mail")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button className="fx-btn-send" onClick={sendEmail}>
                {__("Send")}
              </button>
            </div>

            <div className="fx-button-row">
              <button className="fx-btn-light" onClick={handlePrint}>
                {" "}
                <span className="fx-thankubuttontext">{__("Print")}</span>{" "}
                <i className="pi pi-print"></i>
              </button>
              <button className="fx-btn-light" onClick={downloadAsPDF}>
                {" "}
                <span className="fx-thankubuttontext">{__("Download")}</span>{" "}
                <i className="pi pi-download"></i>
              </button>
              {bookingData?.gift_card && (
                <button
                  className="fx-btn-light"
                  onClick={downloadGiftCard}
                  disabled={giftCardBusy}
                >
                  {" "}
                  <span className="fx-thankubuttontext">
                    {__("Gift card")}
                  </span>{" "}
                  <i
                    className={`pi ${giftCardBusy ? "pi-spin pi-spinner" : "pi-download"}`}
                  ></i>
                </button>
              )}
              {/* Gift card purchase: the issued card's PDF. */}
              {issuedGiftCard?.pdf_url && (
                <a
                  className="fx-btn-light"
                  href={issuedGiftCard.pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {" "}
                  <span className="fx-thankubuttontext">
                    {__("Gift Card")}
                  </span>{" "}
                  <i className="pi pi-download"></i>
                </a>
              )}
            </div>
          </div>
          <GiftCardSheet ref={giftCardRef} card={bookingData?.gift_card} />
          <div
            className="fx-confirm-right notranslate"
            ref={componentRef}
            translate="no"
          >
            <div className="fx-confirm-innerrightbox">
              <h3 className="fx-order-title">
                {__(
                  "Your order is Confirmed. You will receive a confirmation mail.",
                )}
              </h3>

              <div className="fx-order-row">
                {bookingData?.service_date &&
                  moment(bookingData?.service_date).isValid() && (
                    <div>
                      {__("Service Date:")}
                      <br />{" "}
                      <span>
                        {moment(bookingData?.service_date).format(
                          "MMMM Do, YYYY",
                        )}
                      </span>
                    </div>
                  )}
                <div>
                  {__("Payment via:")} <br />
                  <span>{paymentMethodLabel}</span>
                </div>
              </div>

              <div className="fx-order-row">
                <div>
                  {__("Order Ref:")}
                  <br />
                  <span>{bookingData?.payment_ref_id}</span>
                </div>
              </div>

              {issuedGiftCard?.code && (
                <div className="fx-order-row">
                  <div>
                    {__("Gift card code:")}
                    <br />
                    <span className="fx-issued-gc-code">
                      {issuedGiftCard.code}
                      <button
                        type="button"
                        className="fx-copy-btn"
                        aria-label={__("Copy gift card code")}
                        title={__("Copy gift card code")}
                        onClick={copyGiftCardCode}
                      >
                        <i className="pi pi-copy"></i>
                      </button>
                    </span>
                  </div>
                </div>
              )}

              <table className="fx-order-table">
                <thead>
                  <tr>
                    {/* <th>#</th> */}
                    <th>
                      {bookingData?.products?.[0]?.product_heading || __("Product")}
                    </th>
                    <th>{__("Price")}</th>
                    <th>{__("Qty")}</th>
                    <th>{__("Total")}</th>
                  </tr>
                </thead>

                <tbody>
                  {bookingData?.products?.map((product, pkey) => (
                    <tr key={"product-" + pkey}>
                      {/* <td>{product.product_heading}</td> */}
                      <td>{product.name}</td>
                      <td>{decodeHtml(product.price)}</td>
                      <td>{product.quantity}</td>
                      <td>{decodeHtml(product.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {bundleProducts.map((bundleProduct, bundleIndex) => {
                const bundlePricing = getBundlePricing(bundleProduct);
                const originalTotal =
                  bundlePricing?.original_total ??
                  bundlePricing?.subtotal ??
                  bundleProduct?.base_price;
                const discountAmount =
                  bundlePricing?.discount_applied ??
                  bundlePricing?.discount_amount ??
                  0;
                const packageTotal =
                  bundlePricing?.bundle_price ??
                  bundlePricing?.final_price ??
                  bundleProduct?.total;
                const showSlotColumn = bundleProduct.bundle_components.some(
                  (component) => Boolean(component?.slot_label),
                );

                return (
                  <section
                    className="fx-bundle-package"
                    key={
                      bundleProduct?.bundle_id ||
                      `bundle-package-${bundleIndex}`
                    }
                  >
                    <div className="fx-bundle-package-summary">
                      <div>
                        <strong>{__("Package")}</strong>
                        <span>{bundleProduct?.name}</span>
                        <span className="fx-bundle-package-note">
                          {sprintf(
                            __("Original %1$s - Discount %2$s"),
                            formatReceiptAmount(originalTotal),
                            formatReceiptAmount(discountAmount),
                          )}
                        </span>
                      </div>
                      <strong>{formatReceiptAmount(packageTotal)}</strong>
                    </div>

                    <div className="fx-bundle-component-wrap">
                      <table className="fx-bundle-component-table">
                        <thead>
                          <tr>
                            <th>{__("Component")}</th>
                            <th>{__("Quantity")}</th>
                            <th>{__("Date")}</th>
                            {showSlotColumn && <th>{__("Slot")}</th>}
                            <th>{__("Line total")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bundleProduct.bundle_components.map(
                            (component, componentIndex) => (
                              <tr
                                key={
                                  component?.bundle_item_id || componentIndex
                                }
                              >
                                <td>
                                  <strong>{component?.service_name}</strong>
                                  <small>
                                    {sprintf(
                                      __("Component %s"),
                                      component?.component_position ||
                                        componentIndex + 1,
                                    )}
                                  </small>
                                </td>
                                <td>
                                  {component?.quantity_consumed ??
                                    component?.quantity ??
                                    "-"}
                                </td>
                                <td>{component?.selected_date || "-"}</td>
                                {showSlotColumn && (
                                  <td>
                                    {getBundleComponentSlot(
                                      bundleProduct,
                                      component,
                                    )}
                                  </td>
                                )}
                                <td>
                                  {formatReceiptAmount(component?.line_total)}
                                </td>
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}

              <div className="fx-summary">
                {Number(bookingData?.product_details?.discount) > 0 && (
                  <>
                    <div>
                      {__("Subtotal")}{" "}
                      <span>
                        {decodeHtml(bookingData?.product_details?.subtotal)}
                      </span>
                    </div>
                    <div>
                      {__("Discount")}
                      <span>
                        -
                        {formatReceiptAmount(
                          bundleProducts.length > 0
                            ? (getBundlePricing(bundleProducts[0])
                                ?.discount_applied ??
                                bookingData?.product_details?.discount)
                            : bookingData?.coupon_discount,
                        )}
                      </span>
                    </div>
                  </>
                )}
                <div>
                  {__("Total")}
                  <span>{decodeHtml(bookingData?.product_details?.total)}</span>
                </div>
                {/* Paid partly or fully with a gift card. */}
                {bookingData?.gift_card_credit && (
                  <>
                    <div>
                      {__("Gift card")}
                      <span>
                        -
                        {decodeHtml(
                          String(bookingData.gift_card_credit.amount_formatted),
                        )}
                      </span>
                    </div>
                    <div>
                      {__("Paid online")}
                      <span>
                        {decodeHtml(
                          String(
                            bookingData.gift_card_credit.paid_online_formatted,
                          ),
                        )}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="fx-address-block">
                <div>
                  <h4>{__("Customer Details")}</h4>
                  <p>
                    {bookingData?.customer_billing?.billing_first_name}{" "}
                    {bookingData?.customer_billing?.billing_last_name} <br />
                    {bookingData?.customer_billing?.billing_email} <br />
                    {bookingData?.customer_billing?.billing_contact}
                  </p>
                </div>
              </div>

              {bookingData?.coupon != "N/A" && (
                <table className="fx-billing-shipping-notification noborder">
                  <tbody>
                    <tr>
                      <th>
                        <i
                          className="fa fa-exclamation-triangle"
                          aria-hidden="true"
                        ></i>
                        {__("This order has")}
                      </th>
                    </tr>
                    <tr>
                      <td className="fx-coupon-des">
                        <i className="pi pi-angle-double-right"></i>
                        {withElement(
                          __("coupon/s %1$s with total discount of %2$s"),
                          <strong>{bookingData?.coupon}</strong>,
                          <span className="postive_price_module_discount">
                            {decodeHtml(bookingData?.coupon_discount)}
                          </span>,
                        )}{" "}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}


              {/* Gift card used for this order, shown like the coupon note. */}
              {bookingData?.gift_card_credit && (
                <table className="fx-billing-shipping-notification noborder">
                  <tbody>
                    <tr>
                      <th>
                        <i
                          className="fa fa-exclamation-triangle"
                          aria-hidden="true"
                        ></i>
                        {__("This order has")}
                      </th>
                    </tr>
                    <tr>
                      <td className="fx-coupon-des">
                        <i className="pi pi-angle-double-right"></i>
                        {withElement(
                          __("gift card %1$s with a credit of %2$s"),
                          <strong>
                            {`•••• ${bookingData.gift_card_credit.code_suffix || ""}`}
                          </strong>,
                          <span className="postive_price_module_discount">
                            {decodeHtml(
                              String(
                                bookingData.gift_card_credit.amount_formatted,
                              ),
                            )}
                          </span>,
                        )}{" "}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}

              {!bookingData?.voucher && qrCodeImage && (
                <div className="fx-qr-block">
                  <div className="fx-qr-block-text">
                    <h4>{__("Booking Verification QR Code")}</h4>
                    <p>{__("Present this QR code at the time of service")}</p>
                  </div>
                  <div className="fx-qr-image-wrapper">
                    <img
                      src={qrCodeImage}
                      alt={__("Booking verification QR code")}
                      className="fx-qr-image"
                      crossOrigin="anonymous"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
