import React from 'react';
import { BastionEmblemSvg } from './TacticalIcons';

interface TitleScreenProps {
  bestScore: number;
  onStart: () => void;
}

export const TitleScreen = React.memo(function TitleScreen({
  bestScore,
  onStart,
}: TitleScreenProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(95deg, rgba(12, 16, 20, 0.88) 0%, rgba(12, 16, 20, 0.56) 36%, rgba(12, 16, 20, 0.08) 68%, rgba(12, 16, 20, 0.0) 100%)',
      }}
    >
      {/* Left-third negative-space title lockup over live 3D canyon tour */}
      <div className="flex-1 flex items-center px-6 sm:px-12 lg:px-16">
        <div className="max-w-lg pointer-events-auto">
          <div className="flex items-center gap-4 mb-5">
            <BastionEmblemSvg className="w-16 h-16 shrink-0 drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]" />
            <div>
              <div className="font-display text-xs sm:text-sm tracking-[0.26em] font-bold text-[#e5a93c]">
                IRON BASTION · ROGUELITE 3D TD
              </div>
              <h1
                className="text-4xl sm:text-5xl font-black tracking-tight text-white leading-tight drop-shadow-[0_3px_14px_rgba(0,0,0,0.65)]"
                style={{ textWrap: 'balance' }}
              >
                鉄壁防衛戦
              </h1>
            </div>
          </div>

          <div className="w-20 h-[2px] bg-[#d6a447]/80 mb-4" aria-hidden="true" />

          <p
            className="text-sm sm:text-base text-[#dbe4ed] leading-relaxed mb-7 max-w-md drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]"
            style={{ textWrap: 'balance' }}
          >
            砲塔配備・3択強化・戦術支援を組み合わせ、
            <br />
            10波の敵機甲部隊から渓谷司令部を守り抜け。
          </p>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="px-8 py-3.5 rounded-sm font-bold text-base tracking-wider bg-[#d6a447] text-[#11151a] border border-[#f2cc7e]/75 hover:bg-[#e7b95f] active:scale-[0.99] transition-all shadow-[0_12px_30px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.4)] cursor-pointer whitespace-nowrap"
            >
              出撃開始
            </button>

            {bestScore > 0 && (
              <div className="text-xs text-[#cbd5e1] font-tactical-mono">
                <span className="text-[#9aa5b1] mr-1.5">最高記録</span>
                <span className="text-base font-bold text-[#e5a93c]">{bestScore}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Single flat borderless inline control hint over subtle bottom contrast scrim */}
      <div
        className="px-6 sm:px-12 pt-8 pb-5 text-xs text-[#e2e8f0] tracking-wide"
        style={{
          background:
            'linear-gradient(to top, rgba(10, 13, 17, 0.78) 0%, rgba(10, 13, 17, 0.35) 58%, rgba(10, 13, 17, 0) 100%)',
          textShadow: '0 1px 4px rgba(0, 0, 0, 0.9)',
        }}
      >
        パッドをクリック 砲塔配備・強化（Z–V 即配備） · 1–3 戦術支援 · Space 出撃 · Alt 全射程 · P ポーズ · R 視点リセット · F 倍速
      </div>
    </div>
  );
});
