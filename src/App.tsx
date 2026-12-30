/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DraftModal } from './components/DraftModal';
import { EnemyMarkersOverlay } from './components/EnemyMarkersOverlay';
import { FloatingPopupsOverlay } from './components/FloatingPopupsOverlay';
import { StatusModal } from './components/StatusModal';
import { TacticalHud } from './components/TacticalHud';
import { TitleScreen } from './components/TitleScreen';
import { WorldAnchorsOverlay } from './components/WorldAnchorsOverlay';
import { MAX_BASE_HP, STARTING_CREDITS, WAVES } from './game/config';
import { TowerDefenseEngine } from './game/engine';
import { cycleTargetPriority } from './game/rules';
import { loadRecords } from './game/storage';
import {
  HudSnapshot,
  TacticalSkillId,
  TargetPriority,
  TowerType,
  UpgradeId,
  WorldOverlayState,
} from './game/types';
import { TACTICAL_SKILLS, TACTICAL_SKILL_ORDER, getXpRequiredForLevel } from './game/upgrades';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  credits: STARTING_CREDITS,
  baseHp: MAX_BASE_HP,
  maxBaseHp: MAX_BASE_HP,
  score: 0,
  bestScore: 0,
  wave: 0,
  totalWaves: WAVES.length,
  waveActive: false,
  nextWaveCountdown: 0,
  enemiesRemaining: 0,
  kills: 0,
  damageTaken: 0,
  elapsedSeconds: 0,
  speedMultiplier: 1,
  tacticalSlowMo: false,
  selectedBuildType: 'vulcan',
  selectedTower: null,
  hoveredPadId: null,
  radialOpen: false,
  radialPadId: null,
  showAllRanges: false,
  cameraPreset: 'tactical',
  muted: false,
  announcement: null,
  waveTitle: '防衛網構築フェーズ',
  breachFlashTimer: 0,
  commanderLevel: 1,
  xp: 0,
  xpToNext: getXpRequiredForLevel(1),
  overdriveTimer: 0,
  orbitalCooldown: 0,
  orbitalMaxCooldown: 0,
  skills: TACTICAL_SKILL_ORDER.map((id) => ({
    id,
    cooldownRemaining: 0,
    maxCooldown: TACTICAL_SKILLS[id].baseCooldown,
  })),
  armedSkillId: null,
  upgrades: {},
  towerCounts: { vulcan: 0, howitzer: 0, railgun: 0, cryo: 0 },
  pendingDraftCount: 0,
  freeRerollsRemaining: 1,
  draft: null,
  mvpTower: null,
};

const EMPTY_OVERLAY: WorldOverlayState = {
  markers: [],
  popups: [],
  spawnGate: { visible: false, screenX: 0, screenY: 0 },
  citadel: { visible: false, screenX: 0, screenY: 0 },
  radial: null,
  towerBadges: [],
  hoveredEmptyPad: null,
  skillAim: null,
};

const RADIAL_KEY_TOWER: Record<string, TowerType> = {
  KeyZ: 'vulcan',
  KeyX: 'howitzer',
  KeyC: 'railgun',
  KeyV: 'cryo',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TowerDefenseEngine | null>(null);
  const hudRef = useRef<HudSnapshot>(INITIAL_HUD);
  const intelOpenRef = useRef(false);
  const draftPeekingRef = useRef(false);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    bestScore: typeof window !== 'undefined' ? loadRecords().bestScore : 0,
  }));
  const [overlay, setOverlay] = useState<WorldOverlayState>(EMPTY_OVERLAY);
  const [intelOpen, setIntelOpen] = useState(false);
  const [draftPeeking, setDraftPeeking] = useState(false);

  hudRef.current = hud;
  intelOpenRef.current = intelOpen;
  draftPeekingRef.current = draftPeeking;

  // Reset peek state whenever leaving draft phase
  useEffect(() => {
    if (hud.phase !== 'draft' && draftPeeking) {
      setDraftPeeking(false);
    }
  }, [hud.phase, draftPeeking]);

  // Mount Three.js WebGLRenderer once in an isolated sibling container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const params = new URLSearchParams(window.location.search);
    const autoStart = params.get('autostart') === '1';

    const engine = new TowerDefenseEngine(
      mount,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onOverlayUpdate: (nextOverlay) => setOverlay(nextOverlay),
      },
      autoStart
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIntelOpen(false);
    setDraftPeeking(false);
    engineRef.current?.startNewGame();
  }, []);

  const handleTitle = useCallback(() => {
    setIntelOpen(false);
    setDraftPeeking(false);
    engineRef.current?.returnToTitle();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleSelectSkill = useCallback((skillId: TacticalSkillId) => {
    engineRef.current?.selectSkill(skillId);
  }, []);

  const handleCancelSkill = useCallback(() => {
    engineRef.current?.cancelSkill();
  }, []);

  const handleCallNextWave = useCallback(() => {
    engineRef.current?.callNextWave();
  }, []);

  const handlePreviewRadialTower = useCallback((type: TowerType | null) => {
    engineRef.current?.previewRadialTower(type);
  }, []);

  const handleBuildFromRadial = useCallback((padId: string, type: TowerType) => {
    engineRef.current?.buildFromRadial(padId, type);
  }, []);

  const handleCloseRadial = useCallback(() => {
    engineRef.current?.closeRadial();
  }, []);

  const handleUpgrade = useCallback(() => {
    engineRef.current?.upgradeSelectedTower();
  }, []);

  const handleSell = useCallback(() => {
    engineRef.current?.sellSelectedTower();
  }, []);

  const handleChangePriority = useCallback((priority: TargetPriority) => {
    engineRef.current?.setSelectedTowerPriority(priority);
  }, []);

  const handleSetDraftPeeking = useCallback((peeking: boolean) => {
    setDraftPeeking(peeking);
    engineRef.current?.setDraftPeeking(peeking);
  }, []);

  const handlePickUpgrade = useCallback((upgradeId: UpgradeId) => {
    setDraftPeeking(false);
    engineRef.current?.setDraftPeeking(false);
    engineRef.current?.pickUpgrade(upgradeId);
  }, []);

  const handleRerollDraft = useCallback(() => {
    engineRef.current?.rerollDraft();
  }, []);

  const handleSkipDraft = useCallback(() => {
    setDraftPeeking(false);
    engineRef.current?.setDraftPeeking(false);
    engineRef.current?.skipDraft();
  }, []);

  const handleToggleSpeed = useCallback(() => {
    engineRef.current?.toggleSpeed();
  }, []);

  const handleToggleAllRanges = useCallback(() => {
    engineRef.current?.toggleAllRanges();
  }, []);

  const handleResetCamera = useCallback(() => {
    engineRef.current?.resetCameraView();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleToggleIntel = useCallback(() => {
    setIntelOpen((prev) => !prev);
  }, []);

  // Global keyboard shortcuts (Radial [Z-V], Skills [1-3], Turret [U]/[T], Draft [1-3]/Peek [Esc], Camera Reset [R], Intel [I])
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const phase = document.body.dataset.state;
      if (phase === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      // Draft phase shortcuts: Esc exits Peek mode; 1-3 picks upgrade when modal is visible
      if (phase === 'draft') {
        if (draftPeekingRef.current) {
          if (e.code === 'Escape') {
            e.preventDefault();
            handleSetDraftPeeking(false);
          } else if (e.code === 'KeyR') {
            engineRef.current?.resetCameraView();
          }
          return;
        }
        if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          const idx = Number(e.code.slice(5)) - 1;
          const choice = hudRef.current.draft?.choices[idx];
          if (choice) {
            e.preventDefault();
            engineRef.current?.pickUpgrade(choice.id);
          }
        }
        return;
      }

      if (phase !== 'playing' && phase !== 'paused') return;

      if (e.code === 'Escape') {
        e.preventDefault();
        if (hudRef.current.armedSkillId) {
          engineRef.current?.cancelSkill();
        } else if (intelOpenRef.current) {
          setIntelOpen(false);
        } else if (hudRef.current.radialOpen || hudRef.current.selectedTower) {
          engineRef.current?.closeRadial();
        } else {
          engineRef.current?.togglePause();
        }
        return;
      }

      if (e.code === 'KeyP') {
        e.preventDefault();
        engineRef.current?.togglePause();
        return;
      }

      // Dedicated Z/X/C/V quick-build when empty-pad Radial is open (zero conflict with 1-3 Tactical Skills)
      const radialTowerChoice = RADIAL_KEY_TOWER[e.code];
      if (
        radialTowerChoice &&
        hudRef.current.radialOpen &&
        !hudRef.current.selectedTower &&
        hudRef.current.radialPadId
      ) {
        e.preventDefault();
        engineRef.current?.buildFromRadial(hudRef.current.radialPadId, radialTowerChoice);
        return;
      }

      if (e.code === 'Digit1') {
        engineRef.current?.selectSkill('airstrike');
        return;
      }
      if (e.code === 'Digit2') {
        engineRef.current?.selectSkill('emp');
        return;
      }
      if (e.code === 'Digit3') {
        engineRef.current?.selectSkill('overdrive');
        return;
      }

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          engineRef.current?.callNextWave();
          break;
        case 'KeyF':
          engineRef.current?.toggleSpeed();
          break;
        case 'KeyB':
          engineRef.current?.cycleCameraPreset();
          break;
        case 'KeyR':
          engineRef.current?.resetCameraView();
          break;
        case 'KeyI':
          setIntelOpen((prev) => !prev);
          break;
        case 'KeyM':
          engineRef.current?.toggleMute();
          break;
        case 'KeyU':
          engineRef.current?.upgradeSelectedTower();
          break;
        case 'KeyT':
          if (hudRef.current.selectedTower) {
            engineRef.current?.setSelectedTowerPriority(
              cycleTargetPriority(hudRef.current.selectedTower.priority)
            );
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStart, handleSetDraftPeeking]);

  const showTacticalUi =
    hud.phase === 'playing' || hud.phase === 'paused' || (hud.phase === 'draft' && draftPeeking);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#121518]">
      {/* Isolated WebGL Canvas Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas"
        className="fixed inset-0 w-full h-full"
      />

      {/* Title Screen Overlay */}
      {hud.phase === 'title' && (
        <TitleScreen bestScore={hud.bestScore} onStart={handleStart} />
      )}

      {/* Playing, Tactical-Pause & Draft-Peek Live Battlefield Overlays + Subtractive HUD */}
      {showTacticalUi && (
        <>
          <EnemyMarkersOverlay markers={overlay.markers} />
          <FloatingPopupsOverlay popups={overlay.popups} />
          <WorldAnchorsOverlay
            spawnGate={overlay.spawnGate}
            citadel={overlay.citadel}
            radial={overlay.radial}
            towerBadges={overlay.towerBadges}
            hoveredEmptyPad={overlay.hoveredEmptyPad}
            skillAim={overlay.skillAim}
            baseHp={hud.baseHp}
            maxBaseHp={hud.maxBaseHp}
            credits={hud.credits}
            wave={hud.wave}
            waveActive={hud.waveActive}
            nextWaveCountdown={hud.nextWaveCountdown}
            selectedTower={hud.selectedTower}
            upgrades={hud.upgrades}
            overdriveActive={hud.overdriveTimer > 0}
            onCallNextWave={handleCallNextWave}
            onPreviewRadialTower={handlePreviewRadialTower}
            onBuildFromRadial={handleBuildFromRadial}
            onUpgradeTower={handleUpgrade}
            onSellTower={handleSell}
            onChangePriority={handleChangePriority}
            onCloseRadial={handleCloseRadial}
          />
          <TacticalHud
            hud={hud}
            citadelVisible={overlay.citadel.visible}
            intelOpen={intelOpen}
            peeking={hud.phase === 'draft' && draftPeeking}
            onToggleIntel={handleToggleIntel}
            onToggleAllRanges={handleToggleAllRanges}
            onSelectSkill={handleSelectSkill}
            onCancelSkill={handleCancelSkill}
            onCallNextWave={handleCallNextWave}
            onToggleSpeed={handleToggleSpeed}
            onResetCamera={handleResetCamera}
            onToggleMute={handleToggleMute}
            onTogglePause={handleTogglePause}
            onRestart={handleStart}
            onTitle={handleTitle}
          />
        </>
      )}

      {/* Vampire Survivors-Style 3-Choice Level-Up / Wave Upgrade Modal */}
      {hud.phase === 'draft' && hud.draft && (
        <DraftModal
          draft={hud.draft}
          credits={hud.credits}
          freeRerollsRemaining={hud.freeRerollsRemaining}
          currentWave={hud.wave}
          towerCounts={hud.towerCounts}
          upgrades={hud.upgrades}
          pendingDraftCount={hud.pendingDraftCount}
          peeking={draftPeeking}
          onSetPeeking={handleSetDraftPeeking}
          onPickUpgrade={handlePickUpgrade}
          onReroll={handleRerollDraft}
          onSkip={handleSkipDraft}
        />
      )}

      {/* Victory / Defeat Status Modal */}
      <StatusModal hud={hud} onRestart={handleStart} onTitle={handleTitle} />
    </main>
  );
}
