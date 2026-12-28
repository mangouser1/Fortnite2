import React, { useRef, useState } from 'react';
import { HudSnapshot } from '../game/types';
import { computeJoystickVector } from '../game/mobileLogic';

interface MobileControlsProps {
  hud: HudSnapshot;
  onMoveChange: (x: number, y: number) => void;
  onLookDelta: (dxPx: number, dyPx: number) => void;
  onFireHeld: (held: boolean) => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onAdsHeld: (held: boolean) => void;
  onReload: () => void;
  onEdit: () => void;
  onEditReset: () => void;
  onEditCancel: () => void;
  onEditTap: (clientX: number, clientY: number, isStart: boolean) => void;
  onEditDragEnd: () => void;
}

const STICK_MAX_RADIUS = 38;

export function MobileControls({
  hud,
  onMoveChange,
  onLookDelta,
  onFireHeld,
  onJump,
  onToggleCrouch,
  onAdsHeld,
  onReload,
  onEdit,
  onEditReset,
  onEditCancel,
  onEditTap,
  onEditDragEnd,
}: MobileControlsProps) {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lookLastPos = useRef<{ x: number; y: number } | null>(null);

  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [stickSprint, setStickSprint] = useState(false);
  const [fireActive, setFireActive] = useState(false);
  const [adsActive, setAdsActive] = useState(false);

  const isWeapon = hud.activeSlot === 'ar' || hud.activeSlot === 'shotgun';
  const isBuild = hud.activeSlot === 'build';
  const isSpectating = hud.isSpectating;

  // --- Virtual Analog Joystick ---
  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const vec = computeJoystickVector(clientX - cx, clientY - cy, STICK_MAX_RADIUS, 0.14);
    setKnobOffset({ x: vec.clampedDx, y: vec.clampedDy });
    setStickSprint(vec.magnitude > 0.85 && vec.y > 0.35);
    onMoveChange(vec.x, vec.y);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (stickPointerId.current !== null) return;
    stickPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    setStickSprint(false);
    onMoveChange(0, 0);
  };

  // --- Right-side Multi-touch Look / Edit Drag Pad ---
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    if (hud.isEditing && !isSpectating) {
      onEditTap(e.clientX, e.clientY, true);
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    e.stopPropagation();
    e.preventDefault();
    if (hud.isEditing && !isSpectating) {
      onEditTap(e.clientX, e.clientY, false);
      return;
    }
    const last = lookLastPos.current;
    if (last) {
      onLookDelta(e.clientX - last.x, e.clientY - last.y);
    }
    lookLastPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    e.stopPropagation();
    lookPointerId.current = null;
    lookLastPos.current = null;
    if (hud.isEditing && !isSpectating) {
      onEditDragEnd();
    }
  };

  // --- Primary Hold Button (Fire / Turbo Build / Swing / Shield) ---
  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setFireActive(true);
    onFireHeld(true);
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setFireActive(false);
    onFireHeld(false);
  };

  const handleAdsDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setAdsActive(true);
    onAdsHeld(true);
  };

  const handleAdsUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setAdsActive(false);
    onAdsHeld(false);
  };

  const primaryLabel = hud.isEditing
    ? '確定'
    : isBuild
      ? '建築'
      : hud.activeSlot === 'shield'
        ? '回復'
        : hud.activeSlot === 'pickaxe'
          ? '掘る'
          : '射撃';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[14] select-none"
      data-testid="mobile-controls"
      style={{ touchAction: 'none' }}
    >
      {/* Invisible Touch-Look Drag Pad (full screen while spectating, right half during play) */}
      <div
        className={`pointer-events-auto fixed inset-y-0 right-0 ${isSpectating ? 'left-0' : 'left-[40%]'}`}
        style={{ touchAction: 'none' }}
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        data-testid="mobile-look-pad"
        aria-hidden="true"
      />

      {!isSpectating && (
        <>
          {/* Left Virtual Analog Joystick */}
          <div
            ref={stickRef}
            data-testid="mobile-joystick"
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickUp}
            onPointerCancel={handleStickUp}
            className="pointer-events-auto fixed bottom-4 left-4 flex h-28 w-28 items-center justify-center rounded-full border-2 border-sky-200/45 bg-[#09182c]/58 sm:bottom-6 sm:left-6 sm:h-32 sm:w-32"
            style={{
              touchAction: 'none',
              marginLeft: 'env(safe-area-inset-left, 0px)',
              marginBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
            aria-label="移動ジョイスティック"
          >
            {/* Subtle cardinal ticks */}
            <span className="pointer-events-none absolute top-2 h-1.5 w-1.5 rounded-full bg-sky-200/55" />
            <span className="pointer-events-none absolute bottom-2 h-1.5 w-1.5 rounded-full bg-sky-200/45" />
            <span className="pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full bg-sky-200/45" />
            <span className="pointer-events-none absolute right-2 h-1.5 w-1.5 rounded-full bg-sky-200/45" />

            {/* Thumb Knob */}
            <div
              className={`pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border-2 transition-colors ${
                stickSprint
                  ? 'border-yellow-200 bg-yellow-400/90 text-[#0b1628]'
                  : 'border-white/80 bg-[#38bdf8]/75 text-white'
              }`}
              style={{
                transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              }}
            >
              <span className="text-[10px] font-black">{stickSprint ? 'RUN' : ''}</span>
            </div>
          </div>

          {/* Right Thumb Action Cluster */}
          <div
            className="pointer-events-none fixed bottom-4 right-4 flex flex-col items-end gap-2 sm:bottom-6 sm:right-6"
            style={{
              marginRight: 'env(safe-area-inset-right, 0px)',
              marginBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            {/* Secondary row (Edit / Reset / ADS / Reload) */}
            <div className="pointer-events-auto flex items-center gap-2">
              {hud.isEditing && (
                <>
                  <button
                    type="button"
                    data-action="edit-cancel"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onEditCancel();
                    }}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[#475569]/90 text-[10px] font-black text-white active:scale-95"
                    style={{ touchAction: 'none' }}
                    aria-label="編集キャンセル"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    data-action="edit-reset"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onEditReset();
                    }}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-amber-200/70 bg-[#b45309]/92 text-[10px] font-black text-white active:scale-95"
                    style={{ touchAction: 'none' }}
                    aria-label="編集リセット"
                  >
                    戻す
                  </button>
                </>
              )}

              {!hud.isEditing && isWeapon && (
                <>
                  <button
                    type="button"
                    data-action="reload"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onReload();
                    }}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-sky-200/55 bg-[#09182c]/82 text-[10px] font-black text-sky-100 active:scale-95"
                    style={{ touchAction: 'none' }}
                    aria-label="リロード"
                  >
                    リロ
                  </button>
                  <button
                    type="button"
                    data-action="ads"
                    onPointerDown={handleAdsDown}
                    onPointerUp={handleAdsUp}
                    onPointerCancel={handleAdsUp}
                    className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 text-[10px] font-black active:scale-95 ${
                      adsActive
                        ? 'border-yellow-200 bg-yellow-400 text-[#0b1628]'
                        : 'border-sky-200/60 bg-[#09182c]/84 text-white'
                    }`}
                    style={{ touchAction: 'none' }}
                    aria-label="ADS照準"
                  >
                    照準
                  </button>
                </>
              )}

              {(hud.isEditing || hud.canEditTarget || isBuild) && (
                <button
                  type="button"
                  data-action="edit"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onEdit();
                  }}
                  className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 text-[11px] font-black active:scale-95 ${
                    hud.isEditing
                      ? 'border-emerald-200 bg-emerald-500 text-[#04140d]'
                      : 'border-sky-300/75 bg-[#0369a1]/88 text-white'
                  }`}
                  style={{ touchAction: 'none' }}
                  aria-label={hud.isEditing ? '編集を確定' : '建築を編集'}
                >
                  {hud.isEditing ? '確定' : '編集'}
                </button>
              )}
            </div>

            {/* Main bottom arc (Crouch, Jump, Primary Fire/Build) */}
            <div className="pointer-events-auto flex items-end gap-2.5">
              <button
                type="button"
                data-action="crouch"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onToggleCrouch();
                }}
                className={`flex h-12 w-12 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black active:scale-95 ${
                  hud.isCrouching
                    ? 'border-yellow-200 bg-amber-500 text-[#0b1628]'
                    : 'border-white/50 bg-[#09182c]/82 text-sky-100'
                }`}
                style={{ touchAction: 'none' }}
                aria-label="しゃがみ / スライド"
              >
                <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <path d="M12 5v10M7 12l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="leading-none">屈</span>
              </button>

              <button
                type="button"
                data-action="jump"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onJump();
                }}
                className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-sky-200/75 bg-[#09182c]/84 text-white active:scale-95"
                style={{ touchAction: 'none' }}
                aria-label="ジャンプ"
              >
                <svg viewBox="0 0 24 24" className="h-5.5 w-5.5" fill="none" stroke="currentColor" strokeWidth="2.6">
                  <path d="M12 18V7M7 12l5-5 5 5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="text-[10px] font-black leading-none">跳</span>
              </button>

              <button
                type="button"
                data-action="fire"
                onPointerDown={handleFireDown}
                onPointerUp={handleFireUp}
                onPointerCancel={handleFireUp}
                className={`flex h-18 w-18 cursor-pointer flex-col items-center justify-center rounded-full border-3 text-xs font-black shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-transform ${
                  fireActive ? 'scale-95' : 'scale-100'
                } ${
                  hud.isEditing
                    ? 'border-emerald-200 bg-emerald-500/95 text-[#04140d]'
                    : isBuild
                      ? 'border-cyan-200 bg-[#0ea5e9]/92 text-white'
                      : hud.activeSlot === 'shield'
                        ? 'border-sky-100 bg-[#0284c7]/92 text-white'
                        : 'border-yellow-200 bg-[#f97316]/94 text-white'
                }`}
                style={{ touchAction: 'none' }}
                aria-label={primaryLabel}
              >
                {isBuild ? (
                  <svg viewBox="0 0 24 24" className="h-6.5 w-6.5" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <rect x="4" y="5" width="16" height="14" rx="1" />
                    <path d="M4 12h16M10 5v14M16 5v14" />
                  </svg>
                ) : hud.activeSlot === 'shield' ? (
                  <svg viewBox="0 0 24 24" className="h-6.5 w-6.5" fill="currentColor">
                    <path d="M9 3h6v3l3 4v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9l3-4V3z" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="h-6.5 w-6.5" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <circle cx="12" cy="12" r="6" />
                    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" strokeLinecap="round" />
                  </svg>
                )}
                <span className="mt-0.5 text-[11px] leading-none">{primaryLabel}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
