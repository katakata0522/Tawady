import React from 'react';
import { EnemyScreenMarker } from '../game/types';

interface EnemyMarkersOverlayProps {
  markers: EnemyScreenMarker[];
}

/**
 * Isolated 20Hz floating vehicle HP & shield bar layer.
 * Kept separate from TacticalHud so per-frame enemy marker projection
 * never triggers re-renders of buttons, telemetry, or SVG icons.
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
          className="absolute top-0 left-0 will-change-transform"
        >
          <div
            className={`bg-[#0e1217]/90 p-[2px] rounded-xs border border-black/80 ${
              m.isBoss ? 'w-14' : 'w-10'
            }`}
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
                  m.slowed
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
        </div>
      ))}
    </div>
  );
});
