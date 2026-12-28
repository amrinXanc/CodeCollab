import { useLayoutEffect, useRef } from "react";
import "./resize.css";

type Props = {
  name: string;
  label: string;
  edge: "left" | "right" | "top" | "bottom";
  target?: string;
  onResize?: () => void;
};

// Keep pointer movement local to the layout. Monaco observes its container.
export function ResizeHandle({ name, label, edge, target, onResize }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: number; size: number } | null>(null);
  const vertical = edge === "left" || edge === "right";
  const sign = edge === "left" || edge === "top" ? -1 : 1;
  const key = "codecollab.panel." + name;
  const prop = "--size-" + name;
  const panel = (el: HTMLElement) =>
    target ? el.parentElement!.querySelector(target)! : el.parentElement!;
  const size = (el: HTMLElement) =>
    Math.round(
      panel(el).getBoundingClientRect()[vertical ? "width" : "height"],
    );
  const coordinate = (e: React.PointerEvent) =>
    vertical ? e.clientX : e.clientY;

  useLayoutEffect(() => {
    const el = ref.current!;
    const container = el.parentElement!;
    const saved = Number(localStorage.getItem(key));
    if (Number.isFinite(saved) && saved > 0)
      container.style.setProperty(prop, saved + "px");
    const observer = new ResizeObserver(() => {
      const value = size(el);
      el.setAttribute("aria-valuenow", String(value));
      el.setAttribute(
        "aria-valuemax",
        String(vertical ? innerWidth : innerHeight),
      );
      el.setAttribute("aria-valuetext", value + " pixels");
    });
    observer.observe(panel(el));
    return () => {
      observer.disconnect();
      container.style.removeProperty(prop);
    };
  }, [key, prop, target, vertical]);

  function resize(value: number) {
    onResize?.();
    ref.current!.parentElement!.style.setProperty(
      prop,
      Math.max(1, value) + "px",
    );
  }
  function save() {
    const px = size(ref.current!);
    if (px) {
      ref.current!.parentElement!.style.setProperty(prop, px + "px");
      localStorage.setItem(key, String(px));
    }
  }
  function reset() {
    onResize?.();
    ref.current!.parentElement!.style.removeProperty(prop);
    localStorage.removeItem(key);
  }
  return (
    <div
      ref={ref}
      className={"resizeHandle grip-" + name}
      role="separator"
      tabIndex={0}
      aria-label={"Resize " + label}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      title={"Drag to resize " + label + ". Double-click to reset."}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        drag.current = {
          id: e.pointerId,
          start: coordinate(e),
          size: size(el),
        };
        el.classList.add("dragging");
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (start?.id === e.pointerId)
          resize(start.size + sign * (coordinate(e) - start.start));
      }}
      onLostPointerCapture={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        drag.current = null;
        e.currentTarget.classList.remove("dragging");
        save();
      }}
      onDoubleClick={reset}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "Home") {
          e.preventDefault();
          reset();
          return;
        }
        const [negative, positive] = vertical
          ? ["ArrowLeft", "ArrowRight"]
          : ["ArrowUp", "ArrowDown"];
        if (e.key !== negative && e.key !== positive) return;
        e.preventDefault();
        resize(
          size(e.currentTarget) +
            sign * (e.key === positive ? 1 : -1) * (e.shiftKey ? 40 : 10),
        );
        save();
      }}
    />
  );
}
