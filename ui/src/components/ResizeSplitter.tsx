import { useEffect, useState } from "react";

const LAYOUT_PREFIX = "openfpga_layout_";
const RESET_EVENT = "openfpga-reset-layout";

export function resetAllPersistedLayouts(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LAYOUT_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(RESET_EVENT));
}

export function usePersistedSize(
  key: string,
  defaultValue: number,
  min: number,
  max: number
): [number, (updater: (prev: number) => number) => void] {
  const fullKey = `${LAYOUT_PREFIX}${key}`;
  const [size, setSize] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(fullKey);
      if (raw !== null) {
        const parsed = Number.parseFloat(raw);
        if (!Number.isNaN(parsed)) return Math.min(max, Math.max(min, parsed));
      }
    } catch {
      // ignore
    }
    return defaultValue;
  });

  useEffect(() => {
    const onReset = () => {
      setSize(defaultValue);
    };
    window.addEventListener(RESET_EVENT, onReset);
    return () => window.removeEventListener(RESET_EVENT, onReset);
  }, [defaultValue]);

  const update = (updater: (prev: number) => number) => {
    setSize((prev) => {
      const next = Math.min(max, Math.max(min, Math.round(updater(prev))));
      try {
        localStorage.setItem(fullKey, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return [size, update];
}

interface ResizeSplitterProps {
  /** "col" for horizontal resizing between side-by-side panes; "row" for vertical resizing between stacked panes. */
  orientation: "col" | "row";
  onDelta: (delta: number) => void;
  title?: string;
}

export function ResizeSplitter({ orientation, onDelta, title }: ResizeSplitterProps) {
  const [dragging, setDragging] = useState(false);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
    let lastPos = orientation === "col" ? e.clientX : e.clientY;

    const onMove = (moveEvt: MouseEvent) => {
      const curPos = orientation === "col" ? moveEvt.clientX : moveEvt.clientY;
      const delta = curPos - lastPos;
      if (delta !== 0) {
        lastPos = curPos;
        onDelta(delta);
      }
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const isCol = orientation === "col";

  return (
    <div
      role="separator"
      aria-orientation={isCol ? "vertical" : "horizontal"}
      title={title ?? "Drag to resize"}
      onMouseDown={handleMouseDown}
      className={`shrink-0 transition-colors select-none ${
        isCol ? "w-[4px] cursor-col-resize" : "h-[4px] cursor-row-resize"
      } ${dragging ? "bg-[#3B73D9]" : "bg-[#C8CDD2] hover:bg-[#3B73D9]"}`}
    />
  );
}
