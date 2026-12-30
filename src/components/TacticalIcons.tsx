import React from 'react';
import { TowerType } from '../game/types';

export function BastionEmblemSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Dark metallic outer shield silhouette */}
      <path
        d="M32 3L56 12V31C56 45.5 45.6 56.2 32 61C18.4 56.2 8 45.5 8 31V12L32 3Z"
        fill="#14181e"
        stroke="#d6a447"
        strokeWidth="2.5"
      />
      {/* Inner armored chevron plate */}
      <path
        d="M32 9L50 15.8V30.5C50 41.8 42.1 50.4 32 54.4C21.9 50.4 14 41.8 14 30.5V15.8L32 9Z"
        fill="#222933"
        stroke="#8e98a4"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      {/* Fortified turret silhouette */}
      <path
        d="M21 41H43L40 33H24L21 41Z"
        fill="#525c47"
        stroke="#e7c67e"
        strokeWidth="1.4"
      />
      <rect x="26" y="23" width="12" height="10" rx="1.5" fill="#d6a447" />
      <rect x="30" y="13" width="4" height="12" fill="#eef2f5" />
      {/* Tactical sighting ticks */}
      <path d="M18 28H23M41 28H46" stroke="#d6a447" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

export function TowerSilhouetteIcon({
  type,
  className = 'w-7 h-7',
}: {
  type: TowerType;
  className?: string;
}) {
  if (type === 'vulcan') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M5 20L7 15H17L19 20H5Z" fill="#2c323a" stroke="#0c0f12" strokeWidth="1.4" />
        <rect x="7" y="9" width="10" height="6" rx="1" fill="#6d7a5e" stroke="#0c0f12" strokeWidth="1.4" />
        <rect x="4" y="10.5" width="3" height="4" fill="#d6a447" stroke="#0c0f12" strokeWidth="1.1" />
        <rect x="17" y="10.5" width="3" height="4" fill="#d6a447" stroke="#0c0f12" strokeWidth="1.1" />
        <path d="M10 3V9M12 2.5V9M14 3V9" stroke="#e5e7eb" strokeWidth="1.7" strokeLinecap="square" />
        <rect x="9" y="5" width="6" height="1.8" fill="#e59f3c" />
      </svg>
    );
  }
  if (type === 'howitzer') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M4 20L6.5 15H17.5L20 20H4Z" fill="#2c323a" stroke="#0c0f12" strokeWidth="1.4" />
        <path d="M6 15L8 9.5H16L18 15H6Z" fill="#9b896a" stroke="#0c0f12" strokeWidth="1.4" />
        <path d="M12 10L17.5 3.5" stroke="#d95d39" strokeWidth="3.2" strokeLinecap="square" />
        <path d="M16.2 2.5L19.5 5.2" stroke="#eef2f5" strokeWidth="2.2" strokeLinecap="square" />
        <circle cx="11" cy="12.5" r="1.6" fill="#d6a447" />
      </svg>
    );
  }
  if (type === 'railgun') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M5 20L7.5 15H16.5L19 20H5Z" fill="#2c323a" stroke="#0c0f12" strokeWidth="1.4" />
        <rect x="7.5" y="10" width="9" height="5" fill="#475569" stroke="#0c0f12" strokeWidth="1.3" />
        <path d="M9.5 2.5V10M14.5 2.5V10" stroke="#cbd5e1" strokeWidth="2" />
        <path d="M12 3V10" stroke="#38bdf8" strokeWidth="1.8" />
        <path d="M8.5 5.5H15.5M8.5 8H15.5" stroke="#c27744" strokeWidth="1.3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6 20L8 15H16L18 20H6Z" fill="#2c323a" stroke="#0c0f12" strokeWidth="1.4" />
      <rect x="8.5" y="10" width="7" height="5" fill="#4b5c6e" stroke="#0c0f12" strokeWidth="1.3" />
      <polygon points="12,2.5 16,6.5 12,10.5 8,6.5" fill="#60a5fa" stroke="#e0f2fe" strokeWidth="1.2" />
      <path d="M5 8.5L8 10M19 8.5L16 10" stroke="#93c5fd" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function BaseShieldIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5L20 5.8V12.2C20 16.8 16.6 20.3 12 21.8C7.4 20.3 4 16.8 4 12.2V5.8L12 2.5Z"
        fill="#24303c"
        stroke="#38bdf8"
        strokeWidth="1.7"
      />
      <path d="M12 6.5V16.5M7.5 11.5H16.5" stroke="#e0f2fe" strokeWidth="1.8" />
    </svg>
  );
}

export function CreditChipIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <polygon
        points="12,2.5 20.5,7.2 20.5,16.8 12,21.5 3.5,16.8 3.5,7.2"
        fill="#2c2416"
        stroke="#e5a93c"
        strokeWidth="1.7"
      />
      <circle cx="12" cy="12" r="4.2" fill="#e5a93c" />
    </svg>
  );
}

export function RadarWaveIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="#231c18" stroke="#d97742" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="5" stroke="#d97742" strokeOpacity="0.6" strokeWidth="1.2" />
      <path d="M12 12L17.5 6.5" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.6" fill="#fbbf24" />
    </svg>
  );
}
