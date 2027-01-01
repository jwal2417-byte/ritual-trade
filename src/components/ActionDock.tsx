import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../utils/cn";

/**
 * A pinned action bar that sits above the mobile tab bar.
 *
 * The bar is fixed to the viewport, so it would normally float over the content it belongs to
 * and hide the last rows of a list. Two things prevent that:
 *   - the bar publishes its measured height as `--action-dock-h` on the document root, and the
 *     page reserves that much bottom padding, so the last item can always be scrolled clear
 *     of the bar instead of being trapped underneath it;
 *   - the bar paints an opaque backdrop, so anything scrolling behind it is never half-visible.
 */
export function ActionDock({
  children,
  className,
  barClassName,
}: {
  children: ReactNode;
  /** Extra classes for the reserved spacer. */
  className?: string;
  /** Extra classes for the bar itself. */
  barClassName?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);

  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setH(e.contentRect.height));
    ro.observe(el);
    setH(el.getBoundingClientRect().height);
    return () => ro.disconnect();
  }, []);

  // Publish the height so the page can pad itself and never hide content behind the bar.
  useLayoutEffect(() => {
    if (!h) return;
    const root = document.documentElement;
    root.style.setProperty("--action-dock-h", `${h}px`);
    return () => {
      root.style.removeProperty("--action-dock-h");
    };
  }, [h]);

  return (
    <div
      ref={bar}
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.15rem)] z-30 lg:hidden",
        barClassName,
      )}
    >
      <div className={cn("mx-auto w-full max-w-3xl px-4", className)}>
        <div className="pointer-events-auto rounded-[24px] bg-solid/95 p-1 shadow-[0_-10px_30px_-12px_rgb(20_0_40/0.5)] backdrop-blur-xl">
          {children}
        </div>
      </div>
    </div>
  );
}
