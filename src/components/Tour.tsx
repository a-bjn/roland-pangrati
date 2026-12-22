"use client";

import { useEffect, useRef } from "react";
import { Museum, type Visit } from "@/lib/museum";
import { works } from "@/lib/works";

const clampMs = (x: number) => Math.min(100, Math.max(0, x));
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Turns scrolling into a walk. Every `[data-stop]` section is one work: while
 * its panel is pinned the visitor stands still and the work is painted; the
 * screen of scrolling between two panels is the walk to the next one.
 */
export function Tour({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    if (!html.classList.contains("tour")) return; // reduced motion: a plain gallery

    let museum: Museum;
    try {
      museum = new Museum(canvas.current!, works);
    } catch {
      html.classList.remove("tour"); // no WebGL: a plain gallery
      return;
    }

    const stops = [...root.current!.querySelectorAll<HTMLElement>("[data-stop]")];
    const closing = root.current!.querySelector<HTMLElement>("[data-closing]")!;
    const visit: Visit = { walk: 0, paint: works.map(() => 0), along: works.map(() => 0), dim: 0 };
    // Where every stop is on the page. Measured once, not on every frame; in heights of the
    // screen with its address bar showing, which do not change when the bar slides away.
    let vh = 1;
    let places: { top: number; height: number }[] = [];
    let end = 0;
    const measure = () => {
      vh = html.clientHeight;
      const place = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return { top: r.top + scrollY, height: r.height };
      };
      places = stops.map(place);
      end = place(closing).top;
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(root.current!);
    watch.observe(html);

    let opening = 0; // the first work paints itself, without waiting for a scroll
    let before = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = clampMs(now - before) / 1000;
      before = now;
      const y = scrollY;

      visit.walk = 0;
      stops.forEach((el, i) => {
        const top = places[i].top - y;
        const { height } = places[i];
        const arrive = i === 0 ? 1 : clamp(1 - top / vh);
        const stay = clamp(-top / Math.max(1, height - vh));
        if (i > 0) visit.walk += arrive;
        visit.along[i] = stay;
        // Painting starts on the last steps towards a work and ends before leaving it; a scroll sooner, to leave time for reading.
        visit.paint[i] = clamp(clamp((arrive - 0.6) / 0.4) * 0.14 + (stay / (works[i].scroll ? 0.62 : 0.84)) * 0.86);
        el.classList.toggle("here", arrive > 0.93 && top + height > vh * 0.97);
      });
      if (museum.isReady(0)) opening = Math.min(1, opening + dt / 9);
      const o = opening * opening * (3 - 2 * opening);
      visit.paint[0] = Math.max(o, visit.paint[0] > 0.14 ? visit.paint[0] : 0);

      visit.dim = clamp(1 - (end - y) / (vh * 0.7));
      closing.classList.toggle("here", visit.dim > 0.95);

      museum.tick(dt, visit);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      museum.dispose();
    };
  }, []);

  return (
    <div ref={root}>
      <canvas ref={canvas} className="room" aria-hidden="true" />
      {children}
    </div>
  );
}
