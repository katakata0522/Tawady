import React from 'react';
import { EnemyScreenMarker, EnemyType } from '../game/types';

interface EnemyMarkersOverlayProps {
  markers: EnemyScreenMarker[];
}

function TraitGlyph({ type }: { type: EnemyType }) {
  if (type === 'buggy') {
    return (
      <span
        title="高速偵察"
        className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] bg-[#1e1b16]/95 border border-[#f59e0b]/70 text-[#fbbf24]"
      >
        <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none">
          <path d="M2.5 3L6 6L2.5 9M6.2 3L9.7 6L6.2 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
        </svg>
      </span>
    );
  }
  if (type === 'tank') {
    return (
      <span
        title="重装甲"
        className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] bg-[#171c22]/95 border border-[#cbd5e1]/75 text-[#e2e8f0]"
      >
        <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none">
          <path d="M6 1.5L10 3.2V6.3C10 8.5 8.2 10 6 10.8C3.8 10 2 8.5 2 6.3V3.2L6 1.5Z" fill="currentColor" />
        </svg>
      </span>
    );
  }
  if (type === 'aegis') {
    return (
      <span
        title="電磁シールド支援"
        className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] bg-[#0f2233]/95 border border-[#38bdf8]/80 text-[#38bdf8]"
      >
        <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none">
          <circle cx="6" cy="6" r="3.6" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="6" cy="6" r="1.4" fill="currentColor" />
        </svg>
      </span>
    );
  }
  return null;
}

/**
 * Isolated 20Hz floating vehicle HP, shield, archetype trait, and status layer.
 */
export const EnemyMarkersOverlay = React.memo(function EnemyMarkersOverlay({
  markers,
}: EnemyMarkersOverlayProps) {
  if (markers.length === 0) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {markers.map((m) => (
        <div
          key={m.id}
          style={{
            transform: `translate3d(${m.screenX}px, ${m.screenY}px, 0) translate(-50%, -100%)`,
          }}
          className="absolute top-0 left-0 will-change-transform flex items-center gap-1"
        >
          <TraitGlyph type={m.type} />
          <div
            className={`bg-[#0e1217]/92 p-[2px] rounded-xs border transition-transform ${
              m.targeted
                ? 'border-[#fde047] ring-1 ring-[#fb923c] scale-110'
                : 'border-black/85'
            } ${m.isBoss ? 'w-14' : 'w-10'}`}
          >
            {m.shieldRatio > 0 && (
              <div className="h-[3px] w-full bg-[#1e293b] mb-[2px]">
                <div
                  className="h-full bg-[#38bdf8]"
                  style={{ width: `${Math.round(m.shieldRatio * 100)}%` }}
                />
              </div>
            )}
            <div className="h-[4px] w-full bg-[#1f242c]">
              <div
                className={`h-full ${
                  m.burning
                    ? 'bg-[#f97316]'
                    : m.slowed
                    ? 'bg-[#60a5fa]'
                    : m.hpRatio > 0.5
                    ? 'bg-[#22c55e]'
                    : m.hpRatio > 0.25
                    ? 'bg-[#eab308]'
                    : 'bg-[#ef4444]'
                }`}
                style={{ width: `${Math.round(m.hpRatio * 100)}%` }}
              />
            </div>
          </div>
          {(m.slowed || m.burning) && (
            <span className="flex items-center gap-0.5">
              {m.slowed && (
                <span className="w-2 h-2 rounded-[1px] bg-[#60a5fa] border border-[#e0f2fe]" />
              )}
              {m.burning && (
                <span className="w-2 h-2 rounded-[1px] bg-[#f97316] border border-[#fed7aa]" />
              )}
            </span>
          )}
        </div>
      ))}
    </div>
  );
});
