import html2canvas from "html2canvas";
import jsPDF from "jspdf";

// A5 portrait gift card, see src/pages/GiftCardSheet.jsx for the layout.
export const CARD_WIDTH_MM = 148;
export const CARD_HEIGHT_MM = 210;
// Message box font sizes: the largest that fits wins.
export const MESSAGE_SIZES_PT = [16, 13, 11];
// 148 mm at 300 dpi = 1748 px; the sheet is 148 mm = ~559 CSS px wide.
const RENDER_SCALE = 1748 / ((CARD_WIDTH_MM / 25.4) * 96);

/** Pick the largest message size (16, 13 or 11 pt) that fits its box. */
const fitMessage = (sheet) => {
  const message = sheet.querySelector("[data-gift-message]");
  const box = message?.parentElement;
  if (!message || !box) return;
  for (const size of MESSAGE_SIZES_PT) {
    message.style.fontSize = `${size}pt`;
    if (message.scrollHeight <= box.clientHeight) return;
  }
};

/** Render the sheet to an A5 portrait PDF and download it. */
export const downloadGiftCardPdf = async (sheet, fileName) => {
  if (!sheet) return;
  if (document.fonts?.ready) await document.fonts.ready;
  fitMessage(sheet);

  const canvas = await html2canvas(sheet, {
    scale: RENDER_SCALE,
    useCORS: true,
    backgroundColor: "#F6F3EE",
    scrollX: 0,
    scrollY: 0,
    // The sheet sits off screen; bring the copy html2canvas draws into view.
    onclone: (_doc, clone) => {
      clone.style.left = "0";
      clone.style.top = "0";
    },
  });

  const pdf = new jsPDF("p", "mm", "a5");
  pdf.addImage(
    canvas.toDataURL("image/jpeg", 0.95),
    "JPEG",
    0,
    0,
    CARD_WIDTH_MM,
    CARD_HEIGHT_MM,
  );
  pdf.save(fileName);
};

