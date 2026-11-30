import { useEffect, useRef, useState } from "react";

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  checked?: boolean;
  dividerBefore?: boolean;
  onClick?: () => void;
  children?: ContextMenuItem[];
}

interface VivadoContextMenuProps {
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function VivadoContextMenu({
  x,
  y,
  title,
  items,
  onClose,
}: VivadoContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [openSubId, setOpenSubId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [onClose]);

  const clampedX = Math.min(x, window.innerWidth - 230);
  const clampedY = Math.min(y, window.innerHeight - (items.length * 28 + 44));

  return (
    <div
      ref={menuRef}
      style={{ left: Math.max(4, clampedX), top: Math.max(4, clampedY) }}
      className="fixed z-50 w-56 rounded border border-[#9AA2AA] bg-white py-1 shadow-lg select-none"
    >
      {title && (
        <div className="border-b border-[#E6E8EB] bg-[#F5F6F7] px-3 py-1 font-mono text-[10px] font-semibold text-[#5A626A] truncate">
          {title}
        </div>
      )}
      {items.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        return (
          <div
            key={item.id}
            className="relative"
            onMouseEnter={() => setOpenSubId(hasChildren ? item.id : null)}
          >
            {item.dividerBefore && (
              <div className="my-1 border-t border-[#E6E8EB]" />
            )}
            <button
              type="button"
              disabled={item.disabled}
              onClick={() => {
                if (hasChildren) {
                  setOpenSubId((cur) => (cur === item.id ? null : item.id));
                  return;
                }
                onClose();
                item.onClick?.();
              }}
              className={`flex w-full items-center justify-between px-3 py-1 text-left text-[11px] disabled:cursor-not-allowed disabled:opacity-45 ${
                item.danger
                  ? "text-[#C42B1C] hover:bg-[#FDECEA]"
                  : "text-[#1E1E1E] hover:bg-[#DCEBF7] hover:text-[#0066B8]"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span className="w-3 text-center text-[10px] font-bold">
                  {item.checked ? "✓" : ""}
                </span>
                <span>{item.label}</span>
              </span>
              {hasChildren ? (
                <span className="font-mono text-[10px] text-[#5A626A]">▸</span>
              ) : (
                item.shortcut && (
                  <span className="font-mono text-[10px] text-[#5A626A]">
                    {item.shortcut}
                  </span>
                )
              )}
            </button>

            {hasChildren && openSubId === item.id && (
              <div className="absolute left-full top-0 z-50 -mt-1 max-h-64 w-48 overflow-y-auto rounded border border-[#9AA2AA] bg-white py-1 shadow-lg">
                {item.children!.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    disabled={sub.disabled}
                    onClick={() => {
                      onClose();
                      sub.onClick?.();
                    }}
                    className="flex w-full items-center justify-between px-3 py-1 text-left text-[11px] text-[#1E1E1E] hover:bg-[#DCEBF7] hover:text-[#0066B8] disabled:opacity-45"
                  >
                    <span className="flex items-center gap-1.5 font-mono">
                      <span className="w-3 text-center text-[10px] font-bold">
                        {sub.checked ? "✓" : ""}
                      </span>
                      <span>{sub.label}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
