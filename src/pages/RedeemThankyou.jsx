import { useCallback, useEffect, useState, useRef } from "react";
import logo from "../assets/logo.png";
import { useDispatch, useSelector } from "react-redux";
import "primereact/resources/themes/saga-blue/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";
import axiosInstance from "../Utils/Interceptor";
import moment from "moment";
import { decodeHtml } from "../Utils/Functions";
import { useReactToPrint } from "react-to-print";
import { setLoading } from "../store/step1Slice";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import Swal from "sweetalert2";
import { callVoucherApi, formatLikePrice } from "../Utils/redeemUpsells";
import { __, sprintf, withElement, getLanguageClass } from "../i18n";

export default function Thankyou() {
  const dispatch = useDispatch();
  const componentRef = useRef();
  const reduxVoucher = useSelector((state) => state.step1.voucher);
  const reduxRedeemBooking = useSelector((state) => state.step1.redeemBooking);
  const reduxBookingKey = useSelector((state) => state.step3.bookingkey);
  // Keep this receipt's details if the checkout state is cleared.
  const [voucher] = useState(() => reduxVoucher);
  const [redeemBooking] = useState(() => reduxRedeemBooking);
  const [bookingkey] = useState(() => reduxBookingKey);
  const reduxUpsellQuote = useSelector(
    (state) => state.step3.redeemUpsellQuote,
  );
  const reduxRedeemUpsell = useSelector((state) => state.step1.redeemUpsell);
  // Paid additions only exist when this redemption went through the Service + Payment steps.
  const [upsellOrderKey] = useState(() =>
    reduxRedeemUpsell ? reduxUpsellQuote?.order_key || "" : "",
  );
  const [additionsData, setAdditionsData] = useState(null);
  const loading = useSelector((state) => state.step1.loading);
  const [bookingData, setBookingData] = useState(null);
  const [serviceBookingData, setServiceBookingData] = useState(null);
  const [email, setEmail] = useState("");
  const serviceQrCodeImage = serviceBookingData?.qrcode
    ? `data:image/png;base64,${serviceBookingData.qrcode}`
    : null;
  const detailedRedeemProducts = bookingData?.product_details?.products;
  const redeemProductDetails =
    Array.isArray(detailedRedeemProducts) && detailedRedeemProducts.length > 0
      ? detailedRedeemProducts
      : bookingData?.products || [];
  const detectedRedeemBundleProducts = redeemProductDetails.filter(
    (product) =>
      product?.item_type === "bundle" &&
      Array.isArray(product?.bundle_components),
  );
  const selectedRedeemBundle = bookingData?.product_details?.selected_bundle;
  const redeemBundleProducts =
    detectedRedeemBundleProducts.length > 0
      ? detectedRedeemBundleProducts
      : Array.isArray(selectedRedeemBundle?.components)
        ? [
            {
              ...selectedRedeemBundle,
              name: selectedRedeemBundle.bundle_name,
              bundle_components: selectedRedeemBundle.components,
            },
          ]
        : [];

  const getRedeemBundleComponentSlot = (bundleProduct, component) => {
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

    return (
      selectedSlot?.slot ||
      selectedSlot?.slot_label ||
      component?.slot_label ||
      (component?.from && component?.to
        ? `${component.from} - ${component.to}`
        : "-")
    );
  };

  const bookingdetail = useCallback(async () => {
    dispatch(setLoading(true));
    try {
      const [redeemResponse, serviceResponse, additionsResponse] =
        await Promise.all([
          axiosInstance.post(`/redeem-thankyou`, {
            redeem_code: voucher,
          }),
          redeemBooking && bookingkey
            ? axiosInstance.post(`/thankyou`, {
                booking_key: bookingkey,
              })
            : Promise.resolve(null),
          upsellOrderKey
            ? callVoucherApi("/upsells/status", "redemption_upsell_status", {
                order_key: upsellOrderKey,
              }).catch(() => null)
            : Promise.resolve(null),
        ]);

      if (redeemResponse?.data?.status == 200) {
        setBookingData(redeemResponse.data?.data);
      }
      if (serviceResponse?.data?.status == 200) {
        setServiceBookingData(serviceResponse.data?.data);
      }
      if (additionsResponse?.items?.length > 0) {
        setAdditionsData(additionsResponse);
      }
    } catch (error) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        title:
          error?.response?.data?.message ||
          __("Unable to load confirmation details"),
      });
    } finally {
      dispatch(setLoading(false));
    }
  }, [bookingkey, dispatch, redeemBooking, upsellOrderKey, voucher]);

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
      .fx-bundle-package-summary strong, .fx-bundle-package-summary span { display: block; }
      .fx-bundle-component-wrap { margin: 10px 0 12px; overflow: hidden; border: 1px solid #ddd; border-radius: 7px; }
      .fx-bundle-component-table { width: 100%; border-collapse: collapse; font-size: 11px; }
      .fx-bundle-component-table th { background: #f7f9fc; padding: 9px; text-align: left; }
      .fx-bundle-component-table td { padding: 9px; color: #555; border-top: 1px solid #eee; text-align: left; }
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

  const sendEmail = async () => {
    if (!email) {
      Swal.fire({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        icon: "error",
        title: __("Please provide email"),
      });
      return;
    }

    const { data } = await axiosInstance.post(`/send-email`, {
      redeem_code: voucher,
      email,
    });

    if (data && data.status == 200) {
      if (data.data.status) {
        setEmail("");
        Swal.fire({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          icon: "success",
          title: __("Mail Sent successfully"),
        });
      }
    }
  };

  useEffect(() => {
    dispatch(setLoading(false));
    bookingdetail();
  }, [bookingdetail, dispatch]);

  return (
    <>
      <div className={`fx-fullscreen-loader ${loading ? "show" : "hide"}`}>
        <div className="fx-seg-loader"></div>
      </div>
      <div className={`fx-booking fx-container ${getLanguageClass()}`}>
        <div className="fx-confirmation-wrapper">
          
          <div className="fx-confirm-left">
            <img
            src={logo}
            className="fx-thanku-logo"
            onClick={() => (window.location.href = "/")}
          />
            <div className="fx-voucher-icon">
              <i className="pi pi-file-pdf"></i>
              <span>{__("Voucher")}</span>
            </div>

            <h1>
              {sprintf(
                __("Hey %1$s %2$s!"),
                bookingData?.customer_billing?.billing_first_name ?? "",
                bookingData?.customer_billing?.billing_last_name ?? "",
              )}
            </h1>
            <h2>{__("Thanks for Redeeming.")}</h2>

            <p className="fx-info-text">
              {__(
                "Thank you for redeeming your voucher. You can print or download your voucher for future reference. You will also receive a confirmation email with the details of your booking.",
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
                <span className="fx-thankubuttontext">{__("Print")}</span>
                <i className="pi pi-print"></i>
              </button>
              <button className="fx-btn-light" onClick={downloadAsPDF}>
                <span className="fx-thankubuttontext">{__("Download")}</span>
                <i className="pi pi-download"></i>
              </button>
            </div>
          </div>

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

              {additionsData && (
                <h3 className="fx-order-title fx-redeem-details-title">
                  {__("Redemption Details")}
                </h3>
              )}

              <div className="fx-order-row">
                {bookingData?.service_date &&
                  moment(bookingData?.service_date).isValid() && (
                    <div>
                      {__("Service Date:")}
                      <br />
                      <span>
                        {moment(bookingData?.service_date).format(
                          "MMMM Do, YYYY",
                        )}
                      </span>
                    </div>
                  )}
                <div>
                  {__("Payment via:")} <br />
                  <span>{__("Voucher")}</span>
                </div>
              </div>

              <div className="fx-order-row">
                <div>
                  {__("Order Ref:")}
                  <br />
                  <span>
                    {bookingData?.payment_ref_id ||
                      bookingData?.order_ref ||
                      voucher}
                  </span>
                </div>
              </div>

              <table className="fx-order-table">
                <thead>
                  <tr>
                    <th>{__("Product")}</th>
                    <th>{__("Qty")}</th>
                  </tr>
                </thead>

                <tbody>
                  {bookingData?.products?.map((product, pkey) => (
                    <tr key={"product-" + pkey}>
                      <td>{product.name}</td>
                      <td>{product.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {redeemBundleProducts.map((bundleProduct, bundleIndex) => {
                const showSlotColumn = bundleProduct.bundle_components.some(
                  (component) => Boolean(component?.slot_label),
                );

                return (
                  <section
                    className="fx-bundle-package fx-redeem-bundle-package"
                    key={
                      bundleProduct?.bundle_id || `redeem-bundle-${bundleIndex}`
                    }
                  >
                    <div className="fx-bundle-package-summary">
                      <div>
                        <strong>{__("Package")}</strong>
                        <span>{bundleProduct?.name}</span>
                      </div>
                    </div>

                    <div className="fx-bundle-component-wrap">
                      <table className="fx-bundle-component-table fx-redeem-bundle-component-table">
                        <thead>
                          <tr>
                            <th>{__("Component")}</th>
                            <th>{__("Quantity")}</th>
                            <th>{__("Date")}</th>
                            {showSlotColumn && <th>{__("Slot")}</th>}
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
                                    {getRedeemBundleComponentSlot(
                                      bundleProduct,
                                      component,
                                    )}
                                  </td>
                                )}
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}

              {bookingData?.coupon != "N/A" && bookingData?.coupon && (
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
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}

              {additionsData &&
                (() => {
                  const money = (value) =>
                    formatLikePrice(additionsData.formatted_total, value);
                  const discount =
                    Number(additionsData.rule_discount || 0) +
                    Number(additionsData.coupon_discount || 0);
                  const confirmed = [
                    "finalized",
                    "paid",
                    "finalizing",
                  ].includes(additionsData.status);
                  return (
                    <section className="fx-combined-booking-confirmation fx-redeem-paid-additions">
                      <h3 className="fx-order-title">{__("Paid Additions")}</h3>

                      <div className="fx-order-row">
                        <div>
                          {__("Payment via:")} <br />
                          <span>{__("Card")}</span>
                        </div>
                        {additionsData.payment_reference && (
                          <div>
                            {__("Payment Ref:")}
                            <br />
                            <span>{additionsData.payment_reference}</span>
                          </div>
                        )}
                      </div>

                      {!confirmed && (
                        <p className="fx-order-row">
                          <span>
                            {__(
                              "Your additions payment is still being confirmed. You will receive an email once it is complete.",
                            )}
                          </span>
                        </p>
                      )}

                      <table className="fx-order-table">
                        <thead>
                          <tr>
                            <th>{__("Product")}</th>
                            <th>{__("Date & Time")}</th>
                            <th>{__("Qty")}</th>
                            <th>{__("Total")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {additionsData.items.map((item, index) => (
                            <tr
                              key={`addition-${item.product_type}-${item.product_id}-${index}`}
                            >
                              <td>{item.name}</td>
                              <td>
                                {item.booking_date &&
                                moment(item.booking_date).isValid()
                                  ? moment(item.booking_date).format(
                                      "MMM DD, YYYY",
                                    )
                                  : ""}
                                {item.slot_from
                                  ? ` ${[item.slot_from, item.slot_to].filter(Boolean).join(" - ")}`
                                  : ""}
                              </td>
                              <td>{item.quantity}</td>
                              <td>{money(item.line_total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <div className="fx-summary">
                        {discount > 0 && (
                          <>
                            <div>
                              {__("Subtotal")}
                              <span>{money(additionsData.subtotal)}</span>
                            </div>
                            <div>
                              {__("Discount")}
                              <span>-{money(discount)}</span>
                            </div>
                          </>
                        )}
                        <div>
                          {__("Total Paid")}
                          <span>
                            {additionsData.formatted_total ||
                              money(additionsData.total)}
                          </span>
                        </div>
                      </div>
                    </section>
                  );
                })()}

              {redeemBooking && serviceBookingData && (
                <section className="fx-combined-booking-confirmation">
                  <h3 className="fx-order-title">{__("New Service Booking")}</h3>

                  <div className="fx-order-row">
                    {serviceBookingData?.service_date &&
                      moment(serviceBookingData.service_date).isValid() && (
                        <div>
                          {__("Service Date:")}
                          <br />
                          <span>
                            {moment(serviceBookingData.service_date).format(
                              "MMMM Do, YYYY",
                            )}
                          </span>
                        </div>
                      )}
                    <div>
                      {__("Payment via:")} <br />
                      <span>{__("Card")}</span>
                    </div>
                  </div>

                  <div className="fx-order-row">
                    <div>
                      {__("Order Ref:")}
                      <br />
                      <span>{serviceBookingData?.payment_ref_id}</span>
                    </div>
                  </div>

                  <table className="fx-order-table">
                    <thead>
                      <tr>
                        <th>{__("Product")}</th>
                        <th>{__("Price")}</th>
                        <th>{__("Qty")}</th>
                        <th>{__("Total")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {serviceBookingData?.products?.map((product, pkey) => (
                        <tr key={`service-product-${pkey}`}>
                          <td>{product.name}</td>
                          <td>{decodeHtml(product.price)}</td>
                          <td>{product.quantity}</td>
                          <td>{decodeHtml(product.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="fx-summary">
                    {serviceBookingData?.product_details?.discount > 0 && (
                      <>
                        <div>
                          {__("Subtotal")}
                          <span>
                            {decodeHtml(
                              serviceBookingData?.product_details?.subtotal,
                            )}
                          </span>
                        </div>
                        <div>
                          {__("Discount")}
                          <span>
                            {decodeHtml(serviceBookingData?.coupon_discount)}
                          </span>
                        </div>
                      </>
                    )}
                    <div>
                      {__("Total")}
                      <span>
                        {decodeHtml(serviceBookingData?.product_details?.total)}
                      </span>
                    </div>
                  </div>

                  {serviceBookingData?.coupon != "N/A" &&
                    serviceBookingData?.coupon && (
                      <table className="fx-billing-shipping-notification noborder">
                        <tbody>
                          <tr>
                            <th>{__("This order has")}</th>
                          </tr>
                          <tr>
                            <td className="fx-coupon-des">
                              {withElement(
                                __("coupon/s %1$s with total discount of %2$s"),
                                <strong>{serviceBookingData.coupon}</strong>,
                                <span className="postive_price_module_discount">
                                  {decodeHtml(
                                    serviceBookingData?.coupon_discount,
                                  )}
                                </span>,
                              )}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    )}
                </section>
              )}

              <div className="fx-address-block">
                <div>
                  <h4>{__("Customer Details")}</h4>
                  <p>
                    {bookingData?.recipient?.recipient_first_name}{" "}
                    {bookingData?.recipient?.recipient_last_name} <br />
                    {bookingData?.recipient?.recipient_email} <br />
                    {bookingData?.recipient?.recipient_contact}
                  </p>
                </div>
              </div>

              {redeemBooking &&
                serviceBookingData &&
                !serviceBookingData?.voucher &&
                serviceQrCodeImage && (
                  <div className="fx-qr-block">
                    <div className="fx-qr-block-text">
                      <h4>{__("Booking Verification QR Code")}</h4>
                      <p>{__("Present this QR code at the time of service")}</p>
                    </div>
                    <div className="fx-qr-image-wrapper">
                      <img
                        src={serviceQrCodeImage}
                        alt={__("Booking verification QR code")}
                        className="fx-qr-image"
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
