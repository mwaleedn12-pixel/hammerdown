"use client";
import { useEffect, useRef } from "react";
const surfaceSelector="article,.ad-btn,.ad-auction,.ad-team,.ad-player,.ad-tabs button,.ad-menu a,.ad-menu button,.ad-amount,.ad-step,.ad-preset,.ad-banner,.ad-dialog,.hd-cta,.hd-email,.hd-card,.ad-switch button,.ad-rule,.ad-task,.ad-row,.ad-inset,.ad-history,.ad-choices button,.ad-empty,.pitch-center,.hd-catalogue-filters button,.hd-owner-bar,.ad-pick,.room-filters button,.ad-sign,.ad-field,.hd-field>div,.hd-secret,.hd-plate,.hd-crests button,.hd-standing,.hd-reviews article";
export function SurfaceMotion() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia?.("(hover: none), (prefers-reduced-motion: reduce)").matches) return;
    const light = ref.current!,
      root = light.closest<HTMLElement>(".hd")!;
    let frame = 0,
      block: HTMLElement | null = null;
    let previous: Element | null = null;
    let bounds: DOMRect | undefined;
    let measuredAt = 0;
    const invalidate = () => { bounds = undefined; };
    const clear = () => {
      previous = null;
      invalidate();
      cancelAnimationFrame(frame);
      light.hidden = true;
      block?.removeAttribute("data-lit");
      block = null;
    };
    const move = (e: PointerEvent) => {
      if (e.buttons || e.pointerType !== "mouse" || root.dataset.motion !== "on") {
        clear();
        return;
      }
      const target = e.target as Element;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(now => {
        const x = e.clientX,
          y = e.clientY;
        // Reuse geometry across pointer frames. Recheck periodically during hover transitions.
        const next = previous === target ? block : target.closest<HTMLElement>(surfaceSelector);
        previous = target;
        if (next !== block || !bounds || now - measuredAt > 160) {
          bounds = next?.getBoundingClientRect();
          measuredAt = now;
        }
        light.hidden = false;
        light.style.transform = "translate3d(" + x + "px," + y + "px,0)";
        if (block !== next) {
          block?.removeAttribute("data-lit");
          block = next;
          if(block)block.dataset.lit = "";
        }
        if (!block || !bounds) return;
        const r = bounds;
        block.style.setProperty("--px", x - r.left + "px");
        block.style.setProperty("--py", y - r.top + "px");
      });
    };
    root.addEventListener("pointermove", move, { passive: true });
    root.addEventListener("pointerleave", clear);
    window.addEventListener("blur", clear);
    window.addEventListener("resize", invalidate);
    window.addEventListener("scroll", invalidate, { capture: true, passive: true });
    return () => {
      clear();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", clear);
      window.removeEventListener("blur", clear);
      window.removeEventListener("resize", invalidate);
      window.removeEventListener("scroll", invalidate, true);
    };
  }, []);
  return <div className="hd-cursor" hidden aria-hidden ref={ref} />;
}
