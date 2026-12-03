import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { __, sprintf } from "../i18n";

const scrollMode = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";

/**
 * Horizontal slider for the gift template cards. Scrolling is native, so
 * touch, trackpad and keyboard focus work without extra handling; the arrows
 * and dots move one page of cards at a time.
 */
export default function TemplateCarousel({ label, selectedId, children }) {
  const trackRef = useRef(null);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  // One page is the visible width plus the gap to the next card.
  const getPageWidth = useCallback(() => {
    const track = trackRef.current;
    if (!track) return 0;
    const style = window.getComputedStyle(track);
    return (
      track.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight) +
      (parseFloat(style.columnGap) || 0)
    );
  }, []);

  const measure = useCallback(() => {
    const track = trackRef.current;
    const pageWidth = getPageWidth();
    if (!track || pageWidth <= 0) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    const pages = maxScroll > 2 ? Math.ceil((maxScroll - 2) / pageWidth) + 1 : 1;
    setPageCount(pages);
    setAtStart(track.scrollLeft <= 2);
    setAtEnd(track.scrollLeft >= maxScroll - 2);
    setPage(
      track.scrollLeft >= maxScroll - 2
        ? pages - 1
        : Math.min(pages - 1, Math.round(track.scrollLeft / pageWidth)),
    );
  }, [getPageWidth]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    measure();
    track.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => {
      track.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [measure]);

  // The number of cards changes with the occasion.
  const count = children?.length ?? 0;
  useEffect(() => {
    measure();
  }, [count, measure]);

  // Bring the selected card into view without scrolling the whole page.
  useEffect(() => {
    const track = trackRef.current;
    const card = track?.querySelector('[aria-checked="true"]');
    if (!card) return;
    const trackBox = track.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    const inset = parseFloat(window.getComputedStyle(track).paddingLeft) || 0;
    if (cardBox.left < trackBox.left) {
      track.scrollBy({
        left: cardBox.left - trackBox.left - inset,
        behavior: scrollMode(),
      });
    } else if (cardBox.right > trackBox.right) {
      track.scrollBy({
        left: cardBox.right - trackBox.right + inset,
        behavior: scrollMode(),
      });
    }
  }, [selectedId, count]);

  // Relative to what is showing now, so no card is skipped when the slider
  // rests between two pages.
  const move = (direction) =>
    trackRef.current?.scrollBy({
      left: direction * getPageWidth(),
      behavior: scrollMode(),
    });

  const goTo = (target) =>
    trackRef.current?.scrollTo({
      left: target * getPageWidth(),
      behavior: scrollMode(),
    });

  return (
    <div className="fx-template-carousel">
      <div className="fx-template-stage">
        <div
          ref={trackRef}
          className="fx-template-track"
          role="radiogroup"
          aria-label={label}
        >
          {children}
        </div>
        {pageCount > 1 && (
          <>
            <button
              type="button"
              className="fx-template-arrow fx-prev"
              onClick={() => move(-1)}
              disabled={atStart}
              aria-label={__("Previous templates")}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="fx-template-arrow fx-next"
              onClick={() => move(1)}
              disabled={atEnd}
              aria-label={__("Next templates")}
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>
      {pageCount > 1 && (
        <div className="fx-template-dots">
          {Array.from({ length: pageCount }, (_, index) => (
            <button
              key={index}
              type="button"
              className={`fx-template-dot ${index === page ? "fx-active" : ""}`}
              onClick={() => goTo(index)}
              aria-label={sprintf(__("Go to templates page %s"), index + 1)}
              aria-current={index === page ? "true" : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
