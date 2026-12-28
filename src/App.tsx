import { useCallback, useEffect, useRef, useState } from 'react';
import { CreativeEngine } from './game/CreativeEngine';
import { GameSettings, GameState, HudSnapshot, IslandMode, LoadoutSlot, PieceType } from './game/types';
import { loadSettings, saveSettings } from './game/settings';
import { LobbyOverlay } from './components/LobbyOverlay';
import { LoadingOverlay } from './components/LoadingOverlay';
import { GameHud } from './components/GameHud';
import { SettingsModal } from './components/SettingsModal';
import { MobileControls } from './components/MobileControls';
import { isTouchQueryForced, shouldShowTouchControls } from './game/mobileLogic';

const INITIAL_HUD: HudSnapshot = {
  gameState: 'title',
  selectedPiece: 'wall',
  activeSlot: 'build',
  isEditing: false,
  editingPieceType: null,
  editingSelectedCount: 0,
  editPatternLabel: null,
  editPatternValid: true,
  canEditTarget: false,
  targetIsEdited: false,
  previewStatus: 'valid',
  placedCount: 0,
  pointerLocked: false,
  customModelName: null,
  muted: false,
  toastMessage: null,
  isCrouching: false,
  isSliding: false,
  islandMode: 'creative',
  weaponMode: false,
  isAds: false,
  playerHp: 100,
  playerShield: 50,
  woodMats: 500,
  shieldPotions: 3,
  ammo: 30,
  maxAmmo: 30,
  isReloading: false,
  kills: 0,
  aliveBots: 0,
  totalBots: 0,
  aiBrainLabel: 'AI待機中',
  killFeed: [],
  oneVOnePhase: 'waiting_wall',
  oneVOneRound: 1,
  oneVOnePlayerScore: 0,
  oneVOneBotScore: 0,
  oneVOnePlayerReady: false,
  oneVOneBotReady: false,
  oneVOneBotName: 'ハヤテ',
  isSpectating: false,
  spectateRemaining: 0,
  spectateTargetName: 'ボット',
  spectateTargetHp: 100,
  spectateTargetShield: 50,
};

function degToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function getInitialGameState(): GameState {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

function getInitialSettings(): GameSettings {
  const base = loadSettings();
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    if (mode === '1v1' || mode === 'onevone') {
      return { ...base, islandMode: 'onevone' as IslandMode };
    }
  }
  return base;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CreativeEngine | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const compassDegRef = useRef<HTMLSpanElement | null>(null);
  const compassDirRef = useRef<HTMLSpanElement | null>(null);
  const loadTimerRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => getInitialSettings());
  const [settingsFromLobby, setSettingsFromLobby] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => {
    const initial = getInitialSettings();
    return {
      ...INITIAL_HUD,
      gameState: getInitialGameState(),
      islandMode: initial.islandMode,
    };
  });
  const [loadProgress, setLoadProgress] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [touchDevice, setTouchDevice] = useState(() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    return isTouchQueryForced(window.location.search) || coarse || (navigator.maxTouchPoints ?? 0) > 0;
  });

  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    if (!mq) return;
    const update = () => {
      setTouchDevice(
        isTouchQueryForced(window.location.search) || mq.matches || (navigator.maxTouchPoints ?? 0) > 0,
      );
    };
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  const forcedTouchQuery =
    typeof window !== 'undefined' && isTouchQueryForced(window.location.search);
  const touchControlsActive = shouldShowTouchControls(
    forcedTouchQuery ? 'on' : settings.touchControls,
    touchDevice,
    typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0,
  );

  // Mount Three.js WebGLRenderer once inside isolated sibling div
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialState = getInitialGameState();
    document.body.dataset.state = initialState;

    const engine = new CreativeEngine(
      container,
      {
        onHudChange: (snapshot) => {
          setHud(snapshot);
        },
        onFpsUpdate: (fps) => {
          if (fpsRef.current) {
            fpsRef.current.textContent = String(fps);
          }
        },
        onHeadingUpdate: (headingDeg) => {
          if (compassDegRef.current) {
            compassDegRef.current.textContent = String(Math.round(headingDeg) % 360);
          }
          if (compassDirRef.current) {
            compassDirRef.current.textContent = degToCardinal(headingDeg);
          }
        },
        onContextLost: () => {
          setContextLost(true);
        },
      },
      initialState,
    );
    engine.updateSettings(getInitialSettings());
    engineRef.current = engine;

    return () => {
      if (loadTimerRef.current !== null) {
        window.clearInterval(loadTimerRef.current);
        loadTimerRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handlePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (loadTimerRef.current !== null) {
      window.clearInterval(loadTimerRef.current);
      loadTimerRef.current = null;
    }

    engine.triggerPlaySound();
    engine.setGameState('loading');
    setLoadProgress(0);
    setTipIndex(Math.floor(Math.random() * 4));

    const startTime = performance.now();
    const durationMs = 2000;

    loadTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setLoadProgress(pct);
      if (pct >= 100) {
        if (loadTimerRef.current !== null) {
          window.clearInterval(loadTimerRef.current);
          loadTimerRef.current = null;
        }
        engine.setGameState('playing');
      }
    }, 45);
  }, []);

  // Allow Enter / Space to start from the Lobby screen (ignoring text inputs)
  useEffect(() => {
    if (hud.gameState !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handlePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.gameState, handlePlay]);

  const handleSelectPiece = useCallback((type: PieceType) => {
    engineRef.current?.selectPiece(type);
  }, []);

  const handleSelectLoadoutSlot = useCallback((slot: LoadoutSlot) => {
    engineRef.current?.selectLoadoutSlot(slot);
  }, []);

  const handleOpenSettingsFromGame = useCallback(() => {
    setSettingsFromLobby(false);
    engineRef.current?.setGameState('settings');
  }, []);

  const handleOpenSettingsFromLobby = useCallback(() => {
    setSettingsFromLobby(true);
    engineRef.current?.setGameState('settings');
  }, []);

  const handleCloseSettings = useCallback(() => {
    engineRef.current?.setGameState(settingsFromLobby ? 'title' : 'playing');
  }, [settingsFromLobby]);

  const handleResetIsland = useCallback(() => {
    engineRef.current?.resetIsland();
    if (hud.gameState === 'paused' || hud.gameState === 'settings') {
      engineRef.current?.setGameState(settingsFromLobby ? 'title' : 'playing');
    }
  }, [hud.gameState, settingsFromLobby]);

  const handleReturnLobby = useCallback(() => {
    setSettingsFromLobby(false);
    engineRef.current?.setGameState('title');
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      saveSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleRotateCharacter = useCallback((deltaRad: number) => {
    engineRef.current?.rotateLobbyCharacter(deltaRad);
  }, []);

  const handleTouchMoveChange = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualMove(x, y);
  }, []);
  const handleTouchLookDelta = useCallback((dx: number, dy: number) => {
    engineRef.current?.addTouchLookDelta(dx, dy);
  }, []);
  const handleTouchFireHeld = useCallback((held: boolean) => {
    engineRef.current?.setTouchFireHeld(held);
  }, []);
  const handleTouchJump = useCallback(() => {
    engineRef.current?.triggerTouchJump();
  }, []);
  const handleTouchToggleCrouch = useCallback(() => {
    engineRef.current?.toggleTouchCrouch();
  }, []);
  const handleTouchAdsHeld = useCallback((held: boolean) => {
    engineRef.current?.setTouchAdsHeld(held);
  }, []);
  const handleTouchReload = useCallback(() => {
    engineRef.current?.triggerTouchReload();
  }, []);
  const handleTouchEdit = useCallback(() => {
    engineRef.current?.triggerTouchEdit();
  }, []);
  const handleTouchEditReset = useCallback(() => {
    engineRef.current?.triggerTouchEditReset();
  }, []);
  const handleTouchEditCancel = useCallback(() => {
    engineRef.current?.triggerTouchEditCancel();
  }, []);
  const handleTouchEditTap = useCallback((cx: number, cy: number, isStart: boolean) => {
    engineRef.current?.tapEditPanelAtClient(cx, cy, isStart);
  }, []);
  const handleTouchEditDragEnd = useCallback(() => {
    engineRef.current?.finishTouchEditDrag();
  }, []);

  const handleUploadModel = useCallback(async (file: File) => {
    const engine = engineRef.current;
    if (!engine) return;
    const objectUrl = URL.createObjectURL(file);
    try {
      await engine.loadCustomCharacterModel(objectUrl, file.name);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#1c4e80]">
      {/* Isolated WebGL canvas mount point */}
      <div ref={mountRef} className="fixed inset-0 h-full w-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#061222]/90 p-6 text-center text-white">
          <div className="max-w-sm rounded-sm border border-sky-400/40 bg-[#0c2038] p-6">
            <h2 className="font-display text-2xl font-bold">描画コンテキストが中断されました</h2>
            <p className="mt-2 text-sm text-sky-100">ページを再読み込みして再開してください。</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 cursor-pointer rounded-sm bg-yellow-400 px-6 py-2.5 text-sm font-black text-[#0b1628]"
            >
              再読み込み
            </button>
          </div>
        </div>
      )}

      {hud.gameState === 'title' && (
        <LobbyOverlay
          settings={settings}
          placedCount={hud.placedCount}
          customModelName={hud.customModelName}
          onPlay={handlePlay}
          onOpenSettings={handleOpenSettingsFromLobby}
          onChangeSettings={handleSettingsChange}
          onUploadModel={handleUploadModel}
          onRotateCharacter={handleRotateCharacter}
        />
      )}

      {hud.gameState === 'loading' && (
        <LoadingOverlay progress={loadProgress} tipIndex={tipIndex} />
      )}

      {hud.gameState === 'playing' && (
        <>
          <GameHud
            hud={hud}
            settings={settings}
            fpsRef={fpsRef}
            compassDegRef={compassDegRef}
            compassDirRef={compassDirRef}
            touchControlsActive={touchControlsActive}
            onSelectPiece={handleSelectPiece}
            onSelectLoadoutSlot={handleSelectLoadoutSlot}
            onOpenSettings={handleOpenSettingsFromGame}
            onResetIsland={handleResetIsland}
            onToggleMute={handleToggleMute}
          />
          {touchControlsActive && (
            <MobileControls
              hud={hud}
              onMoveChange={handleTouchMoveChange}
              onLookDelta={handleTouchLookDelta}
              onFireHeld={handleTouchFireHeld}
              onJump={handleTouchJump}
              onToggleCrouch={handleTouchToggleCrouch}
              onAdsHeld={handleTouchAdsHeld}
              onReload={handleTouchReload}
              onEdit={handleTouchEdit}
              onEditReset={handleTouchEditReset}
              onEditCancel={handleTouchEditCancel}
              onEditTap={handleTouchEditTap}
              onEditDragEnd={handleTouchEditDragEnd}
            />
          )}
        </>
      )}

      {(hud.gameState === 'paused' || hud.gameState === 'settings') && (
        <SettingsModal
          settings={settings}
          customModelName={hud.customModelName}
          fromLobby={settingsFromLobby}
          onChangeSettings={handleSettingsChange}
          onResume={handleCloseSettings}
          onResetIsland={handleResetIsland}
          onReturnLobby={handleReturnLobby}
          onUploadModel={handleUploadModel}
        />
      )}
    </div>
  );
}
