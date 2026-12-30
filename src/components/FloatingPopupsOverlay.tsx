import React from 'react';
import { FloatingPopup, PopupKind } from '../game/types';

interface FloatingPopupsOverlayProps {
  popups: FloatingPopup[];
}

function popupClassFor(kind: PopupKind): string {
  switch (kind) {
    case 'mitigated':
      return 'text-[11px] font-semibold text-[#94a3b8]';
    case 'normal':
      return 'text-xs font-bold text-[#fef3c7]';
    case 'pierce':
      return 'text-sm font-black text-[#38bdf8] tracking-tight';
    case 'blast':
      return 'text-sm font-black text-[#fb923c] tracking-tight';
    case 'cryo':
      return 'text-xs font-extrabold text-[#93c5fd]';
    case 'burn':
      return 'text-[11px] font-bold text-[#fdba74]';
    case 'crit':
      return 'text-sm font-black text-[#fde047] tracking-tight';
    case 'credit':
      return 'text-xs font-black text-[#facc15] tracking-wide';
  }
}

/**
 * Isolated 20Hz floating combat telemetry layer (armor-mitigated, pierce, blast, burn, cryo, & +CR popups).
 */
export const FloatingPopupsOverlay = React.memo(function FloatingPopupsOverlay({
  popups,
}: FloatingPopupsOverlayProps) {
  if (popups.length === 0) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {popups.map((p) => {
        const opacity = p.age < 0.7 ? 1 : Math.max(0, 1 - (p.age - 0.7) / 0.3);
        const popScale = p.age < 0.14 ? 0.85 + (p.age / 0.14) * 0.25 : 1.0;
        return (
          <div
            key={p.id}
            style={{
              transform: `translate3d(${p.screenX}px, ${p.screenY}px, 0) translate(-50%, -50%) scale(${popScale.toFixed(2)})`,
              opacity,
              textShadow: '0 1px 3px rgba(0, 0, 0, 0.92), 0 0 6px rgba(0, 0, 0, 0.75)',
            }}
            className={`absolute top-0 left-0 will-change-transform font-tactical-mono whitespace-nowrap ${popupClassFor(
              p.kind
            )}`}
          >
            {p.text}
          </div>
        );
      })}
    </div>
  );
});
