import React from 'react';
import { GameSettings, HudSnapshot, LoadoutSlot, PieceType } from '../game/types';
import { CROSSHAIR_COLOR_HEX, ISLAND_MODE_INFO, formatKeyCode } from '../game/settings';

interface GameHudProps {
  hud: HudSnapshot;
  settings: GameSettings;
  fpsRef: React.RefObject<HTMLSpanElement | null>;
  compassDegRef: React.RefObject<HTMLSpanElement | null>;
  compassDirRef: React.RefObject<HTMLSpanElement | null>;
  touchControlsActive?: boolean;
  onSelectPiece: (type: PieceType) => void;
  onSelectLoadoutSlot: (slot: LoadoutSlot) => void;
  onOpenSettings: () => void;
  onResetIsland: () => void;
  onToggleMute: () => void;
}

function PieceIcon({ type }: { type: PieceType }) {
  if (type === 'wall') {
    return (
      <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
        <rect x="4" y="6" width="24" height="20" rx="1.5" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="2.2" />
        <path d="M12 6v20M20 6v20M4 13h24M4 20h24" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (type === 'floor') {
    return (
      <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
        <polygon points="16,7 29,15 16,23 3,15" fill="currentColor" opacity="0.24" stroke="currentColor" strokeWidth="2.2" />
        <path d="M9.5 11L22.5 19M22.5 11L9.5 19" stroke="currentColor" strokeWidth="1.8" />
        <polygon points="3,15 16,23 16,26 3,18" fill="currentColor" opacity="0.5" />
        <polygon points="29,15 16,23 16,26 29,18" fill="currentColor" opacity="0.35" />
      </svg>
    );
  }
  if (type === 'roof') {
    return (
      <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
        <polygon points="16,5 29,22 16,26 3,22" fill="currentColor" opacity="0.26" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M16 5v21" stroke="currentColor" strokeWidth="1.9" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
      <polygon points="4,24 20,8 28,8 28,12 12,28 4,28" fill="currentColor" opacity="0.25" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M8 24h8M12 20h8M16 16h8M20 12h8" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function LoadoutIcon({ slot }: { slot: Exclude<LoadoutSlot, 'build'> }) {
  if (slot === 'ar') {
    return (
      <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
        <path d="M3 18h20l4-2h3v3h-5l-3 2H17l-1 5h-3l1-5H7l-3 3H2v-4l1-2z" fill="currentColor" opacity="0.92" />
        <rect x="9" y="13" width="9" height="4" rx="1" fill="currentColor" opacity="0.7" />
      </svg>
    );
  }
  if (slot === 'shotgun') {
    return (
      <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
        <path d="M3 19l5-4h20v3H16l-2 2H9l-3 4H3v-5z" fill="currentColor" opacity="0.92" />
        <rect x="13" y="13" width="8" height="3" rx="0.8" fill="currentColor" opacity="0.65" />
      </svg>
    );
  }
  if (slot === 'pickaxe') {
    return (
      <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
        <path d="M6 26L21 11" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M13 6c5 0 9 3 13 9l-4 2c-3-4-5-6-9-7V6z" fill="currentColor" opacity="0.95" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true">
      <path d="M13 5h6v4l4 5v11a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V14l4-5V5z" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="2" />
      <rect x="12" y="18" width="8" height="6" rx="1" fill="#0ea5e9" />
    </svg>
  );
}

export function GameHud({
  hud,
  settings,
  fpsRef,
  compassDegRef,
  compassDirRef,
  touchControlsActive = false,
  onSelectPiece,
  onSelectLoadoutSlot,
  onOpenSettings,
  onResetIsland,
  onToggleMute,
}: GameHudProps) {
  const crosshairColor = hud.isEditing
    ? hud.editPatternValid
      ? '#38bdf8'
      : '#f87171'
    : hud.previewStatus === 'unsupported' && hud.activeSlot === 'build'
      ? '#f87171'
      : CROSSHAIR_COLOR_HEX[settings.crosshairColor];

  const adsScale = hud.isAds ? 0.72 : 1;
  const crosshairPx = Math.round(28 * settings.crosshairSize * adsScale);

  const pieces: { type: PieceType; label: string; keyLabel: string }[] = [
    { type: 'wall', label: '壁', keyLabel: formatKeyCode(settings.keybinds.wall) },
    { type: 'floor', label: '床', keyLabel: formatKeyCode(settings.keybinds.floor) },
    { type: 'stairs', label: '階段', keyLabel: formatKeyCode(settings.keybinds.stairs) },
    { type: 'roof', label: '屋根', keyLabel: formatKeyCode(settings.keybinds.roof) },
  ];

  const weapons: { slot: Exclude<LoadoutSlot, 'build'>; keyLabel: string; label: string; badge?: string }[] = [
    { slot: 'ar', keyLabel: formatKeyCode(settings.keybinds.slotAr), label: 'アサルト' },
    { slot: 'shotgun', keyLabel: formatKeyCode(settings.keybinds.slotShotgun), label: 'SG' },
    { slot: 'pickaxe', keyLabel: formatKeyCode(settings.keybinds.slotPickaxe), label: 'ツルハシ' },
    { slot: 'shield', keyLabel: formatKeyCode(settings.keybinds.slotShield), label: 'ミニポ', badge: `×${hud.shieldPotions}` },
  ];

  const modeInfo = ISLAND_MODE_INFO.find((m) => m.id === hud.islandMode) ?? ISLAND_MODE_INFO[0];
  const editKey = formatKeyCode(settings.keybinds.edit);
  const confirmKey = formatKeyCode(settings.keybinds.editConfirm);
  const resetKey = formatKeyCode(settings.keybinds.editReset);
  const sprintKey = formatKeyCode(settings.keybinds.sprint);
  const crouchKey = formatKeyCode(settings.keybinds.crouch);
  const jumpKey = formatKeyCode(settings.keybinds.jump);
  const fireKey = formatKeyCode(settings.keybinds.fire);
  const adsKey = formatKeyCode(settings.keybinds.ads);
  const reloadKey = formatKeyCode(settings.keybinds.reload);
  const muteKey = formatKeyCode(settings.keybinds.mute);
  const moveKeys = `${formatKeyCode(settings.keybinds.moveForward)}${formatKeyCode(settings.keybinds.moveLeft)}${formatKeyCode(settings.keybinds.moveBackward)}${formatKeyCode(settings.keybinds.moveRight)}`;
  const isBrawl = hud.islandMode === 'brawl';
  const isOneVOne = hud.islandMode === 'onevone';
  const isSpectating = hud.isSpectating;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3.5 sm:p-4"
      data-onevone-phase={hud.oneVOnePhase}
      data-spectating={isSpectating ? 'true' : 'false'}
    >
      {/* Top-Center Fortnite-style Compass Strip */}
      <div className="pointer-events-none fixed left-1/2 top-2 z-10 hidden -translate-x-1/2 sm:block">
        <div className="flex items-center gap-3 rounded-xs bg-[#09182c]/72 px-4 py-1 ring-1 ring-white/20 shadow-[0_3px_10px_rgba(0,0,0,0.4)]">
          <span className="font-mono-num text-[11px] font-bold text-sky-200/75">NW</span>
          <div className="h-2.5 w-px bg-white/25" />
          <span
            ref={compassDirRef}
            className="font-display text-sm tracking-wider text-sky-200 text-stroke-dark min-w-[24px] text-center"
          >
            N
          </span>
          <span
            ref={compassDegRef}
            className="font-mono-num rounded-xs bg-white/15 px-2 py-0.5 text-sm font-black leading-none text-white text-stroke-dark min-w-[40px] text-center tabular-nums"
          >
            0
          </span>
          <div className="h-2.5 w-px bg-white/25" />
          <span className="font-mono-num text-[11px] font-bold text-sky-200/75">NE</span>
        </div>
      </div>

      {/* Top Row */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left: Mode & Build Count (+ compact HP/Shield when touch controls are active) */}
        <div className="flex flex-col items-start gap-1.5">
        <div className="fn-skew-panel rounded-sm bg-[#09182c]/86 px-2.5 py-1 ring-2 ring-sky-300/35 shadow-[0_4px_12px_rgba(0,0,0,0.45)] sm:px-3.5 sm:py-1.5">
          <div className="flex flex-col items-start gap-0.5">
            <div className="font-display max-w-[155px] truncate text-xs tracking-wide text-white text-stroke-dark sm:max-w-none sm:text-base">
              {modeInfo.title}
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-[10px] font-bold tabular-nums sm:gap-3 sm:text-[11px]">
              {isOneVOne ? (
                <>
                  <span className="text-sky-300 text-stroke-dark">
                    R{hud.oneVOneRound}
                  </span>
                  <span className="text-yellow-300 text-stroke-dark">
                    {hud.oneVOnePlayerScore} - {hud.oneVOneBotScore} {hud.oneVOneBotName}
                  </span>
                  <span className="hidden text-amber-200/90 text-stroke-dark sm:inline">建築数 {hud.placedCount}</span>
                </>
              ) : (
                <>
                  <span className="text-yellow-300 text-stroke-dark">建築数 {hud.placedCount}</span>
                  {isBrawl && (
                    <>
                      <span className="text-sky-300 text-stroke-dark">
                        生存 {hud.aliveBots}/{hud.totalBots}
                      </span>
                      <span className="text-emerald-300 text-stroke-dark">撃破 {hud.kills}</span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        {touchControlsActive && !isSpectating && (isBrawl || isOneVOne || hud.playerShield !== 50 || hud.playerHp < 100) && (
          <div className="w-36 rounded-xs bg-[#09182c]/78 p-1.5 ring-1 ring-white/15 sm:w-44">
            <div className="flex items-center gap-1.5">
              <div className="relative h-2 flex-1 overflow-hidden rounded-[2px] bg-black/55">
                <div
                  className="h-full bg-gradient-to-r from-[#0284c7] to-[#38bdf8]"
                  style={{ width: `${Math.max(0, Math.min(100, hud.playerShield))}%` }}
                />
              </div>
              <span className="font-mono-num min-w-[20px] text-right text-[10px] font-black text-sky-300 tabular-nums">
                {hud.playerShield}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <div className="relative h-2.5 flex-1 overflow-hidden rounded-[2px] bg-black/55">
                <div
                  className={`h-full ${hud.playerHp > 35 ? 'bg-gradient-to-r from-[#16a34a] to-[#4ade80]' : 'bg-gradient-to-r from-[#dc2626] to-[#f87171]'}`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.playerHp))}%` }}
                />
              </div>
              <span className="font-mono-num min-w-[20px] text-right text-[10px] font-black text-white tabular-nums">
                {hud.playerHp}
              </span>
            </div>
          </div>
        )}
        </div>

        {/* Top-Right: FPS, AI Brain Badge, Utility Icons & Kill Feed */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {isBrawl && (
              <div className="rounded-sm bg-[#09182c]/86 px-2.5 py-1.5 text-[11px] font-black text-sky-200 ring-1 ring-sky-300/40 whitespace-nowrap">
                {hud.aiBrainLabel}
              </div>
            )}

            {settings.showFps && (
              <div
                className="fn-skew-panel flex items-baseline gap-1.5 rounded-sm bg-[#09182c]/86 px-3.5 py-1.5 ring-2 ring-sky-300/35"
                data-testid="fps-counter"
              >
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-xs tracking-wider text-sky-200 text-stroke-dark">FPS</span>
                  <span
                    ref={fpsRef}
                    className="font-mono-num text-xl font-bold leading-none text-yellow-400 text-stroke-dark"
                  >
                    60
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm bg-[#09182c]/86 text-white ring-1 ring-white/25 hover:bg-[#132f54]"
              aria-label={hud.muted ? 'サウンドをオン' : 'サウンドをミュート'}
              title={`ミュート [${muteKey}]`}
            >
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" opacity="0.25" />
                {hud.muted ? (
                  <path d="M23 9l-6 6M17 9l6 6" />
                ) : (
                  <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
                )}
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onResetIsland();
              }}
              className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm bg-[#09182c]/86 text-white ring-1 ring-white/25 hover:bg-[#132f54]"
              aria-label="島をリセット"
              title="島をリセット"
            >
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="settings-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm bg-[#09182c]/86 text-yellow-300 ring-1 ring-yellow-300/45 hover:bg-[#132f54]"
              aria-label="設定メニュー"
              title="設定 [Esc]"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>

          {/* Kill Feed (Brawl mode) */}
          {isBrawl && hud.killFeed.length > 0 && (
            <div className="flex flex-col items-end gap-1">
              {hud.killFeed.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-xs px-2.5 py-0.5 text-[11px] font-bold shadow-sm ${
                    entry.isPlayerInvolved
                      ? 'bg-amber-600/88 text-white ring-1 ring-yellow-300/60'
                      : 'bg-[#09182c]/78 text-sky-100 ring-1 ring-white/15'
                  }`}
                >
                  {entry.text}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 1v1 Wall-Touch Readiness Banner (Top-Center, keeps center view clear) */}
      {isOneVOne && !isSpectating && hud.oneVOnePhase === 'waiting_wall' && (
        <div
          className={`pointer-events-none fixed left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 ${
            touchControlsActive ? 'top-[118px] sm:top-[44px]' : 'top-[50px]'
          }`}
          data-testid="onevone-ready-banner"
        >
          <div className="flex items-center gap-1.5 rounded-sm bg-[#09182c]/90 px-3 py-1 ring-2 ring-cyan-300/75 shadow-[0_6px_18px_rgba(7,17,31,0.55)] sm:gap-2 sm:px-4 sm:py-1.5">
            <span
              className={`rounded-xs px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap sm:px-2 sm:text-[11px] ${
                hud.oneVOnePlayerReady
                  ? 'bg-emerald-500 text-[#04140d]'
                  : 'bg-[#173558] text-sky-100'
              }`}
            >
              {settings.playerName}: {hud.oneVOnePlayerReady ? '壁OK' : '壁へ移動'}
            </span>
            <span className="font-display text-[10px] tracking-wider text-cyan-200 sm:text-xs">VS</span>
            <span
              className={`rounded-xs px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap sm:px-2 sm:text-[11px] ${
                hud.oneVOneBotReady
                  ? 'bg-emerald-500 text-[#04140d]'
                  : 'bg-[#173558] text-amber-200'
              }`}
            >
              {hud.oneVOneBotName}: {hud.oneVOneBotReady ? '壁OK' : '移動中'}
            </span>
          </div>
          {!touchControlsActive && (
            <div className="rounded-xs bg-[#09182c]/82 px-3 py-0.5 text-[11px] font-black text-cyan-100 ring-1 ring-cyan-300/40 whitespace-nowrap text-stroke-dark">
              両方が壁に張り付くと壁が消えて登りスタート！
            </div>
          )}
        </div>
      )}

      {/* 1v1 Phase Banners (Climb Start / Round Win) */}
      {isOneVOne && !isSpectating && hud.oneVOnePhase === 'climbing_start' && (
        <div
          className={`pointer-events-none fixed left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[#059669]/92 px-4 py-1 font-display text-sm font-bold tracking-wider text-white ring-2 ring-emerald-200 shadow-[0_6px_18px_rgba(4,20,13,0.55)] text-stroke-dark sm:px-6 sm:py-1.5 sm:text-lg ${
            touchControlsActive ? 'top-[118px] sm:top-14' : 'top-14'
          }`}
          data-testid="onevone-start-banner"
        >
          START! 登ってバトル開始！
        </div>
      )}

      {isOneVOne && !isSpectating && hud.oneVOnePhase === 'round_win' && (
        <div
          className={`pointer-events-none fixed left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[#d97706]/94 px-4 py-1.5 font-display text-base font-bold tracking-wider text-white ring-2 ring-yellow-200 shadow-[0_6px_18px_rgba(0,0,0,0.55)] text-stroke-dark sm:px-6 sm:py-2 sm:text-xl ${
            touchControlsActive ? 'top-[118px] sm:top-14' : 'top-14'
          }`}
          data-testid="onevone-win-banner"
        >
          ROUND {hud.oneVOneRound} 勝利！ 次のラウンドへ…
        </div>
      )}

      {/* 10-Second Death Spectate Banner (Top-Center) */}
      {isSpectating && (
        <div
          className="pointer-events-none fixed left-1/2 top-12 z-20 flex -translate-x-1/2 flex-col items-center gap-1"
          data-testid="spectate-banner"
        >
          <div className="flex items-center gap-3 rounded-sm bg-[#7f1d1d]/92 px-5 py-1.5 ring-2 ring-red-300/80 shadow-[0_6px_20px_rgba(0,0,0,0.6)]">
            <span className="font-display text-sm tracking-wider text-white text-stroke-dark">
              観戦中 · {isOneVOne ? `次のラウンド` : `リスポーン`}まで
            </span>
            <span
              data-testid="spectate-countdown"
              className="font-mono-num rounded-xs bg-black/45 px-2.5 py-0.5 text-xl font-black leading-none text-yellow-300 tabular-nums"
            >
              {hud.spectateRemaining} 秒
            </span>
          </div>
          <div className="rounded-xs bg-[#09182c]/82 px-3 py-0.5 text-[11px] font-bold text-sky-100 ring-1 ring-white/20 whitespace-nowrap">
            {hud.spectateTargetName} を観戦中 · A/D・マウスで視点回転
          </div>
        </div>
      )}

      {/* Contextual Edit Mode Banner */}
      {!isSpectating && hud.isEditing && (
        <div
          className={`pointer-events-none fixed left-1/2 top-12 -translate-x-1/2 whitespace-nowrap rounded-sm px-4 py-1.5 text-xs font-black tracking-wide text-white ring-2 shadow-[0_6px_18px_rgba(7,17,31,0.5)] text-stroke-dark ${
            hud.editPatternValid
              ? 'bg-[#0369a1]/95 ring-sky-200/80'
              : 'bg-[#b91c1c]/95 ring-red-200/80'
          }`}
        >
          {hud.editingPieceType === 'roof' ? '屋根編集中（角上げ ' : '編集中（選択 '}
          {hud.editingSelectedCount}）·{' '}
          {hud.editPatternValid
            ? `${hud.editPatternLabel ?? '有効'} · ${settings.confirmEditOnRelease ? '離して確定' : `${confirmKey} 確定`}`
            : '無効パターン（確定でキャンセル）'}
          {' · '}
          {resetKey}/{adsKey} リセット
        </div>
      )}

      {/* Transient Toast Banner */}
      {!isSpectating &&
        hud.toastMessage &&
        !hud.isEditing &&
        !(isOneVOne && (hud.oneVOnePhase === 'waiting_wall' || hud.oneVOnePhase === 'climbing_start' || hud.oneVOnePhase === 'round_win')) && (
        <div className="pointer-events-none fixed left-1/2 top-14 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[#7c2d12]/92 px-4 py-1.5 font-fn-ui text-xs font-bold tracking-wide text-yellow-200 ring-1 ring-yellow-400/50 text-stroke-dark">
          {hud.toastMessage}
        </div>
      )}

      {/* Exact Center Crosshair & World Hints */}
      {!isSpectating && (
      <div
        className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        aria-hidden="true"
      >
        <svg
          width={crosshairPx}
          height={crosshairPx}
          viewBox="0 0 28 28"
          className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
        >
          {(settings.crosshairStyle === 'classic' || settings.crosshairStyle === 'dot') && (
            <circle
              cx="14"
              cy="14"
              r={settings.crosshairStyle === 'dot' ? 2.8 : 2.1}
              fill={crosshairColor}
            />
          )}
          {(settings.crosshairStyle === 'classic' || settings.crosshairStyle === 'cross') && (
            <>
              <line x1="14" y1="3" x2="14" y2="9" stroke={crosshairColor} strokeWidth="2.2" strokeLinecap="round" />
              <line x1="14" y1="19" x2="14" y2="25" stroke={crosshairColor} strokeWidth="2.2" strokeLinecap="round" />
              <line x1="3" y1="14" x2="9" y2="14" stroke={crosshairColor} strokeWidth="2.2" strokeLinecap="round" />
              <line x1="19" y1="14" x2="25" y2="14" stroke={crosshairColor} strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
          {settings.crosshairStyle === 'plus' && (
            <>
              <line x1="14" y1="5" x2="14" y2="23" stroke={crosshairColor} strokeWidth="2.2" strokeLinecap="round" />
              <line x1="5" y1="14" x2="23" y2="14" stroke={crosshairColor} strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
        </svg>

        {!hud.isEditing && hud.activeSlot === 'build' && settings.showBuildWarnings && hud.previewStatus === 'unsupported' && (
          <div className="absolute left-1/2 -top-7 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[#7f1d1d]/88 px-2.5 py-0.5 text-[11px] font-black text-red-100 ring-1 ring-red-300/60 text-stroke-dark">
            設置不可（接地なし）
          </div>
        )}

        {!touchControlsActive && !hud.isEditing && hud.canEditTarget && hud.activeSlot === 'build' && (
          <div className="absolute left-1/2 top-8 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[#09182c]/84 px-2.5 py-0.5 text-[11px] font-black text-white ring-1 ring-white/25 text-stroke-dark">
            [{editKey}] 編集{hud.targetIsEdited ? ` · [${resetKey}] リセット` : ''}
          </div>
        )}
      </div>
      )}

      {/* Bottom Row: Spectate Target Card OR Normal Gameplay HUD */}
      {isSpectating ? (
        <div className="flex w-full items-end justify-center pb-2">
          <div
            className="w-72 sm:w-80 rounded-sm bg-[#09182c]/88 p-3 ring-2 ring-sky-300/50 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
            data-testid="spectate-target-card"
          >
            <div className="flex items-baseline justify-between">
              <span className="text-[10px] font-black tracking-widest text-yellow-300">
                観戦対象
              </span>
              <span className="font-display text-sm tracking-wide text-white text-stroke-dark">
                {hud.spectateTargetName}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="relative h-3 flex-1 overflow-hidden rounded-[2px] bg-black/55">
                <div
                  className="h-full bg-gradient-to-r from-[#0284c7] to-[#38bdf8] transition-[width] duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, hud.spectateTargetShield))}%` }}
                />
              </div>
              <span className="font-mono-num min-w-[28px] text-right text-xs font-black text-sky-300 tabular-nums">
                {hud.spectateTargetShield}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="relative h-3.5 flex-1 overflow-hidden rounded-[2px] bg-black/55">
                <div
                  className={`h-full transition-[width] duration-150 ${
                    hud.spectateTargetHp > 35
                      ? 'bg-gradient-to-r from-[#16a34a] to-[#4ade80]'
                      : 'bg-gradient-to-r from-[#dc2626] to-[#f87171]'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.spectateTargetHp))}%` }}
                />
              </div>
              <span className="font-mono-num min-w-[28px] text-right text-sm font-black text-white tabular-nums">
                {hud.spectateTargetHp}
              </span>
            </div>
          </div>
        </div>
      ) : touchControlsActive ? (
        /* Compact Mobile Slot Strip: bottom-center on landscape (>=640px), raised above thumb row on portrait (<640px) */
        <div
          className="pointer-events-auto relative z-[16] mx-auto mb-[136px] flex flex-col items-center gap-1 pb-0.5 sm:mb-0"
          data-testid="mobile-slot-bar"
          style={{ marginBottom: undefined }}
        >
          <div className="flex items-center gap-1.5">
            {hud.weaponMode && (
              <div className="rounded-xs bg-[#09182c]/86 px-2 py-0.5 font-mono-num text-[10px] font-black text-white ring-1 ring-white/20 tabular-nums">
                {hud.isReloading ? (
                  <span className="text-yellow-300">リロード...</span>
                ) : (
                  <>
                    <span className="text-yellow-300">{hud.ammo}</span>
                    <span className="text-sky-200/80">/{hud.maxAmmo}</span>
                  </>
                )}
              </div>
            )}
            <div className="flex items-center gap-1 rounded-xs bg-[#09182c]/82 px-2 py-0.5 ring-1 ring-amber-400/35">
              <span className="inline-block h-2 w-3 rounded-[1px] bg-amber-600 ring-1 ring-amber-300/70" />
              <span className="font-mono-num text-[10px] font-black text-amber-200 tabular-nums">
                {hud.woodMats}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {pieces.map(({ type, label }) => {
              const active = hud.activeSlot === 'build' && hud.selectedPiece === type && !hud.isEditing;
              return (
                <button
                  key={type}
                  type="button"
                  data-piece={type}
                  data-active={active ? 'true' : 'false'}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onSelectPiece(type);
                  }}
                  className={`flex h-11 w-11 cursor-pointer flex-col items-center justify-center rounded-sm ${
                    active
                      ? 'bg-[#0ea5e9] text-white ring-2 ring-yellow-300'
                      : 'bg-[#09182c]/84 text-sky-100 ring-1 ring-white/25'
                  }`}
                  style={{ touchAction: 'none' }}
                  aria-label={`${label}を選択`}
                >
                  <div className="flex h-5 w-5 items-center justify-center overflow-hidden [&>svg]:h-4.5 [&>svg]:w-4.5">
                    <PieceIcon type={type} />
                  </div>
                  <span className="mt-0.5 text-[9px] font-black leading-none">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {weapons.map(({ slot, label, badge }) => {
              const active = hud.activeSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  data-loadout={slot}
                  data-active={active ? 'true' : 'false'}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onSelectLoadoutSlot(slot);
                  }}
                  className={`relative flex h-11 w-11 cursor-pointer flex-col items-center justify-center rounded-sm ${
                    active
                      ? 'bg-amber-500 text-[#0b1628] ring-2 ring-white'
                      : 'bg-[#09182c]/86 text-sky-100 ring-1 ring-white/25'
                  }`}
                  style={{ touchAction: 'none' }}
                  aria-label={`${label}を選択`}
                >
                  {badge && (
                    <span className="absolute right-0.5 top-0 font-mono-num text-[7px] font-black text-sky-200">{badge}</span>
                  )}
                  <div className="flex h-5 w-5 items-center justify-center overflow-hidden [&>svg]:h-4.5 [&>svg]:w-4.5">
                    <LoadoutIcon slot={slot} />
                  </div>
                  <span className="mt-0.5 text-[8px] font-black leading-none">{label === 'アサルト' ? 'AR' : label === 'ツルハシ' ? '斧' : label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Authentic Fortnite Shield & Health Bars + Hint */}
        <div className="flex flex-col items-start gap-2">
          {(isBrawl || isOneVOne || hud.playerShield !== 50 || hud.playerHp < 100) && (
            <div className="w-60 sm:w-72 rounded-xs bg-[#09182c]/72 p-2 ring-1 ring-white/15 shadow-[0_4px_12px_rgba(0,0,0,0.4)]">
              {/* Shield Bar */}
              <div className="flex items-center gap-2">
                <div className="relative h-3.5 flex-1 overflow-hidden rounded-[2px] bg-black/55">
                  <div
                    className="h-full bg-gradient-to-r from-[#0284c7] to-[#38bdf8] transition-[width] duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, hud.playerShield))}%` }}
                  />
                </div>
                <span className="font-mono-num min-w-[28px] text-right text-xs font-black text-sky-300 text-stroke-dark tabular-nums">
                  {hud.playerShield}
                </span>
              </div>
              {/* HP Bar */}
              <div className="mt-1.5 flex items-center gap-2">
                <div className="relative h-4 flex-1 overflow-hidden rounded-[2px] bg-black/55">
                  <div
                    className={`h-full transition-[width] duration-150 ${
                      hud.playerHp > 35
                        ? 'bg-gradient-to-r from-[#16a34a] to-[#4ade80]'
                        : 'bg-gradient-to-r from-[#dc2626] to-[#f87171]'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.playerHp))}%` }}
                  />
                </div>
                <span className="font-mono-num min-w-[28px] text-right text-sm font-black text-white text-stroke-dark tabular-nums">
                  {hud.playerHp}
                </span>
              </div>
            </div>
          )}

          {settings.showControlHints && (
            <div className="hidden rounded-sm bg-[#09182c]/80 px-3 py-1 text-[11px] font-bold text-sky-50 ring-1 ring-white/15 sm:block whitespace-nowrap">
              {hud.weaponMode
                ? `${fireKey} 射撃 · ${adsKey}長押し ADS照準 · ${reloadKey} リロード`
                : hud.pointerLocked
                  ? `Esc 設定 / カーソル解除 · ${fireKey}長押し ターボ建築`
                  : `画面クリックで視点ロック（${formatKeyCode(settings.keybinds.slotAr)}-${formatKeyCode(settings.keybinds.slotShield)}: 武器/道具）`}
            </div>
          )}
        </div>

        {/* Bottom-Right: Materials, Ammo, Build Pieces & Weapon Loadout */}
        <div className="ml-auto flex flex-col items-end gap-1.5">
          {/* Wood Mats + Ammo Row */}
          <div className="flex items-center gap-2.5">
            {hud.weaponMode && (
              <div className="rounded-sm bg-[#09182c]/86 px-3 py-1 font-mono-num text-sm font-black text-white ring-1 ring-white/20 tabular-nums">
                {hud.isReloading ? (
                  <span className="text-yellow-300">リロード中...</span>
                ) : (
                  <>
                    <span className="text-lg text-yellow-300 text-stroke-dark">{hud.ammo}</span>
                    <span className="text-sky-200/80"> / {hud.maxAmmo}</span>
                  </>
                )}
              </div>
            )}
            <div className="flex items-center gap-1.5 rounded-sm bg-[#09182c]/84 px-2.5 py-1 ring-1 ring-amber-400/35">
              <span className="inline-block h-3 w-4 rounded-[1px] bg-amber-600 ring-1 ring-amber-300/70" />
              <span className="font-mono-num text-xs font-black text-amber-200 text-stroke-dark tabular-nums">
                {hud.woodMats}
              </span>
            </div>
          </div>

          {/* 4 Blueprint Build Slots */}
          <div className="pointer-events-auto flex items-end gap-1.5">
            {pieces.map(({ type, label, keyLabel }) => {
              const active = hud.activeSlot === 'build' && hud.selectedPiece === type && !hud.isEditing;
              return (
                <button
                  key={type}
                  type="button"
                  tabIndex={-1}
                  data-piece={type}
                  data-active={active ? 'true' : 'false'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectPiece(type);
                  }}
                  className={`flex h-14 w-13 cursor-pointer flex-col items-center justify-between rounded-sm px-1 py-1 transition-transform duration-100 sm:h-15 sm:w-15 ${
                    active
                      ? '-translate-y-1 bg-[#0ea5e9] text-white ring-2 ring-yellow-300 shadow-[0_6px_14px_rgba(7,17,31,0.55)]'
                      : 'bg-[#09182c]/82 text-sky-100 ring-1 ring-white/25 hover:bg-[#122a49]'
                  }`}
                  aria-label={`${label}を選択 [${keyLabel}]`}
                  aria-pressed={active}
                >
                  <span
                    className={`font-mono-num self-start rounded-xs bg-black/45 px-1 text-[9px] font-bold leading-tight ${
                      active ? 'text-yellow-300' : 'text-sky-200'
                    }`}
                  >
                    {keyLabel}
                  </span>
                  <PieceIcon type={type} />
                  <span className="font-display text-[10px] leading-none text-stroke-dark">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 4 Combat / Utility Loadout Slots (Matching Fortnite Bottom-Right Bar) */}
          <div className="pointer-events-auto flex items-end gap-1.5">
            {weapons.map(({ slot, keyLabel, label, badge }) => {
              const active = hud.activeSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  tabIndex={-1}
                  data-loadout={slot}
                  data-active={active ? 'true' : 'false'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectLoadoutSlot(slot);
                  }}
                  className={`relative flex h-14 w-15 cursor-pointer flex-col items-center justify-between rounded-sm px-1 py-1 transition-transform duration-100 sm:h-16 sm:w-16 ${
                    active
                      ? '-translate-y-1 bg-amber-500/90 text-[#0b1628] ring-2 ring-white shadow-[0_6px_14px_rgba(7,17,31,0.55)]'
                      : 'bg-[#09182c]/86 text-sky-100 ring-1 ring-white/25 hover:bg-[#122a49]'
                  }`}
                  aria-label={`${label}を選択 [${keyLabel}]`}
                  aria-pressed={active}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`font-mono-num rounded-xs px-1 text-[9px] font-bold leading-tight ${
                        active ? 'bg-[#0b1628]/80 text-yellow-300' : 'bg-black/45 text-sky-200'
                      }`}
                    >
                      {keyLabel}
                    </span>
                    {badge && (
                      <span className="font-mono-num text-[9px] font-black text-sky-200">{badge}</span>
                    )}
                  </div>
                  <LoadoutIcon slot={slot} />
                  <span className="font-display text-[10px] leading-none">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {settings.showControlHints && (
            <div className="rounded-sm bg-[#09182c]/82 px-3 py-0.5 text-[10px] font-bold tracking-wide text-sky-50 ring-1 ring-white/15 whitespace-nowrap">
              {moveKeys} 移動 · {jumpKey} 跳 · {sprintKey} 走 · {crouchKey} 屈 · {editKey} 編集 · {resetKey}/{adsKey} 戻
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
