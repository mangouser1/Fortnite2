import { useRef, useState } from 'react';
import { GameSettings, IslandMode, TimeOfDay } from '../game/types';
import { ISLAND_MODE_INFO, OUTFIT_PRESETS, formatKeyCode } from '../game/settings';

type LobbyTab = 'play' | 'locker' | 'islands';

interface LobbyOverlayProps {
  settings: GameSettings;
  placedCount: number;
  customModelName: string | null;
  onPlay: () => void;
  onOpenSettings: () => void;
  onChangeSettings: (next: GameSettings) => void;
  onUploadModel: (file: File) => Promise<void>;
  onRotateCharacter: (deltaRad: number) => void;
}

function IslandThumb({ mode }: { mode: IslandMode }) {
  if (mode === 'freebuild') {
    return (
      <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="fbSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1d6fd6" />
            <stop offset="100%" stopColor="#9ad0ff" />
          </linearGradient>
        </defs>
        <rect width="120" height="68" fill="url(#fbSky)" />
        <polygon points="0,42 120,42 120,68 0,68" fill="#dbe5f0" />
        <path d="M0 52h120M0 61h120M30 42l-18 26M60 42v26M90 42l18 26" stroke="#7c93ad" strokeWidth="1.5" />
        <circle cx="96" cy="18" r="7" fill="#fef08a" opacity="0.9" />
      </svg>
    );
  }
  if (mode === 'editcourse') {
    return (
      <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
        <rect width="120" height="68" fill="#0d294d" />
        <rect x="0" y="46" width="120" height="22" fill="#224a78" />
        <rect x="16" y="20" width="22" height="26" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="1.5" />
        <polygon points="48,46 66,20 84,46" fill="#d9944e" stroke="#6b3e1d" strokeWidth="1.5" />
        <polygon points="88,46 112,24 112,46" fill="#c9803f" stroke="#6b3e1d" strokeWidth="1.5" />
        <rect x="22" y="31" width="10" height="15" fill="#0d294d" />
      </svg>
    );
  }
  if (mode === 'brawl') {
    return (
      <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="brSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7c2d12" />
            <stop offset="55%" stopColor="#dc2626" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <rect width="120" height="68" fill="url(#brSky)" />
        <rect x="0" y="46" width="120" height="22" fill="#1e293b" />
        <polygon points="18,46 34,26 50,46" fill="#d9944e" stroke="#451a03" strokeWidth="1.5" />
        <rect x="52" y="28" width="22" height="18" fill="#c2410c" stroke="#fef08a" strokeWidth="1.5" />
        <polygon points="78,46 96,24 114,46" fill="#0f766e" stroke="#5eead4" strokeWidth="1.5" />
        <line x1="36" y1="30" x2="88" y2="24" stroke="#fef08a" strokeWidth="2" strokeDasharray="5 3" />
      </svg>
    );
  }
  if (mode === 'onevone') {
    return (
      <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="oneVOneSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f2f5c" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        <rect width="120" height="68" fill="url(#oneVOneSky)" />
        <rect x="0" y="46" width="120" height="22" fill="#1e293b" />
        {/* Player ramp (left/blue) and Bot ramp (right/orange) meeting the Start Wall */}
        <polygon points="12,46 54,22 54,46" fill="#0284c7" stroke="#e0f2fe" strokeWidth="1.4" />
        <polygon points="108,46 66,22 66,46" fill="#ea580c" stroke="#fed7aa" strokeWidth="1.4" />
        {/* Single shared glowing cyan Start Wall */}
        <rect x="57" y="14" width="6" height="32" fill="#22d3ee" stroke="#ecfeff" strokeWidth="1.2" />
        <circle cx="44" cy="46" r="3" fill="#38bdf8" />
        <circle cx="76" cy="46" r="3" fill="#fb923c" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 68" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="crSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#7dd3fc" />
        </linearGradient>
      </defs>
      <rect width="120" height="68" fill="url(#crSky)" />
      <rect x="0" y="46" width="120" height="22" fill="#cbd5e1" />
      <polygon points="10,46 28,28 46,46" fill="#c8894c" stroke="#6b3e1d" strokeWidth="1.5" />
      <rect x="46" y="22" width="28" height="24" fill="#d49556" stroke="#6b3e1d" strokeWidth="1.5" />
      <rect x="55" y="32" width="10" height="14" fill="#2563eb" />
      <polygon points="74,46 98,20 112,20 112,46" fill="#b8783c" stroke="#6b3e1d" strokeWidth="1.5" />
    </svg>
  );
}

export function LobbyOverlay({
  settings,
  placedCount,
  customModelName,
  onPlay,
  onOpenSettings,
  onChangeSettings,
  onUploadModel,
  onRotateCharacter,
}: LobbyOverlayProps) {
  const [tab, setTab] = useState<LobbyTab>('play');
  const [modelStatus, setModelStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedIsland = ISLAND_MODE_INFO.find((m) => m.id === settings.islandMode) ?? ISLAND_MODE_INFO[0];
  const selectedOutfit = OUTFIT_PRESETS.find((p) => p.id === settings.outfitPreset) ?? OUTFIT_PRESETS[0];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModelStatus('読み込み中...');
    try {
      await onUploadModel(file);
      setModelStatus(`${file.name} を適用`);
    } catch {
      setModelStatus('読み込み失敗');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between overflow-hidden p-2.5 sm:p-6"
      style={{
        paddingLeft: 'max(0.625rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(0.625rem, env(safe-area-inset-right, 0px))',
        paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Top Fortnite Lobby Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        {/* Left: Game Emblem & Title */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <svg
            viewBox="0 0 48 48"
            className="h-10 w-10 shrink-0 drop-shadow-[0_4px_10px_rgba(7,17,31,0.55)]"
            aria-hidden="true"
          >
            <polygon
              points="24,3 45,15 45,33 24,45 3,33 3,15"
              fill="#0b1d35"
              stroke="#38bdf8"
              strokeWidth="3"
            />
            <path d="M13 31 L24 14 L35 31 Z" fill="#facc15" />
            <rect x="20" y="23" width="8" height="8" fill="#0b1d35" />
          </svg>
          <div className="hidden md:block">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white text-stroke-strong leading-none">
              クリエイティブ建築アリーナ
            </h1>
            <p className="mt-0.5 text-[10px] font-black tracking-widest text-yellow-300 text-stroke-dark">
              CHAPTER 1 STYLE · SOLO PRACTICE
            </p>
          </div>
        </div>

        {/* Center: Iconic Lobby Navigation Tabs */}
        <nav
          className="pointer-events-auto flex items-center gap-1.5 rounded-sm bg-[#07162a]/85 p-1 ring-1 ring-sky-300/30"
          aria-label="ロビーメニュー"
        >
          {([
            ['play', 'プレイ'],
            ['locker', 'ロッカー'],
            ['islands', 'マップ選択'],
          ] as [LobbyTab, string][]).map(([id, label]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                data-lobby-tab={id}
                onClick={() => setTab(id)}
                className={`skew-btn cursor-pointer rounded-sm px-2.5 py-1 font-display text-xs tracking-wide transition-colors sm:px-6 sm:py-1.5 sm:text-base ${
                  active
                    ? 'bg-white text-[#07162a] shadow-[0_3px_0_#38bdf8]'
                    : 'text-sky-100 hover:bg-[#122e52] hover:text-white'
                }`}
              >
                <span>{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            data-testid="lobby-settings-btn"
            onClick={onOpenSettings}
            className="skew-btn cursor-pointer rounded-sm px-4 py-1.5 font-display text-sm tracking-wide text-yellow-300 hover:bg-[#122e52] sm:px-5 sm:text-base"
          >
            <span>設定</span>
          </button>
        </nav>

        {/* Right: Profile Badge, Mute & Settings Gear */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="fn-skew-panel hidden items-center gap-2 rounded-sm bg-[#07162a]/85 px-3 py-1.5 ring-1 ring-sky-300/35 sm:flex">
            <span className="font-mono-num text-[11px] font-bold text-yellow-300">LV 12</span>
            <span className="h-3 w-px bg-white/25" />
            <span className="text-xs font-black text-white">{settings.playerName}</span>
          </div>

          <button
            type="button"
            onClick={() => onChangeSettings({ ...settings, muted: !settings.muted })}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm bg-[#07162a]/85 text-white ring-1 ring-white/25 hover:bg-[#122e52]"
            aria-label={settings.muted ? 'サウンドをオン' : 'サウンドをミュート'}
          >
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" opacity="0.25" />
              {settings.muted ? (
                <path d="M23 9l-6 6M17 9l6 6" />
              ) : (
                <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
              )}
            </svg>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm bg-[#07162a]/85 text-yellow-300 ring-1 ring-yellow-300/45 hover:bg-[#122e52]"
            aria-label="設定メニューを開く"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Middle Row: Left contextual panel (keeps center 3D character unobstructed!) */}
      <div className="my-auto flex items-center justify-between gap-4 py-4">
        {tab === 'play' && (
          <div className="pointer-events-auto hidden w-64 flex-col gap-2.5 lg:flex">
            <div className="rounded-sm border border-sky-300/35 bg-[#07162a]/84 p-3.5 text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
              <div className="text-[10px] font-black tracking-widest text-yellow-300">
                現在の設定ステータス
              </div>
              <div className="mt-2 space-y-1.5 text-xs font-bold">
                <div className="flex justify-between">
                  <span className="text-sky-100/80">ターボ建築</span>
                  <span className={settings.turboBuilding ? 'text-yellow-300' : 'text-slate-400'}>
                    {settings.turboBuilding ? 'オン' : 'オフ'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sky-100/80">編集リリース確定</span>
                  <span className={settings.confirmEditOnRelease ? 'text-yellow-300' : 'text-slate-400'}>
                    {settings.confirmEditOnRelease ? 'オン' : 'オフ'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sky-100/80">TPSカメラ距離</span>
                  <span className="font-mono-num text-sky-200">{settings.cameraDistance.toFixed(2)}m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sky-100/80">視野角 (FOV)</span>
                  <span className="font-mono-num text-sky-200">{Math.round(settings.fov)}°</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sky-100/80">配置済み建築</span>
                  <span className="font-mono-num text-sky-200">{placedCount} 個</span>
                </div>
              </div>
            </div>

            <div className="rounded-sm border border-white/15 bg-[#07162a]/80 p-3">
              <div className="text-[10px] font-black tracking-widest text-sky-300">
                時間帯テーマ
              </div>
              <div className="mt-2 flex gap-1.5">
                {([
                  ['day', '昼'],
                  ['sunset', '夕方'],
                  ['night', '夜'],
                ] as [TimeOfDay, string][]).map(([tod, label]) => (
                  <button
                    key={tod}
                    type="button"
                    onClick={() => onChangeSettings({ ...settings, timeOfDay: tod })}
                    className={`flex-1 cursor-pointer rounded-sm py-1 text-xs font-black ${
                      settings.timeOfDay === tod
                        ? 'bg-yellow-400 text-[#0b1628]'
                        : 'bg-[#10294a] text-sky-100 hover:bg-[#193c69]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'locker' && (
          <div className="pointer-events-auto w-80 rounded-sm border-2 border-sky-400/50 bg-[#07162a]/92 p-4 text-white shadow-[0_12px_36px_rgba(0,0,0,0.65)] sm:w-[356px]">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl tracking-wide text-white text-stroke-dark">
                ロッカー
              </h2>
              <span className="text-[11px] font-bold text-yellow-300">{selectedOutfit.label}</span>
            </div>

            <div className="mt-3">
              <label htmlFor="lobby-player-name" className="text-xs font-black text-sky-200">
                プレイヤー名
              </label>
              <input
                id="lobby-player-name"
                type="text"
                maxLength={16}
                value={settings.playerName}
                onChange={(e) =>
                  onChangeSettings({ ...settings, playerName: e.target.value.slice(0, 16) || 'PLAYER' })
                }
                className="mt-1 w-full rounded-sm border border-sky-300/40 bg-[#0e2644] px-3 py-1.5 text-sm font-black text-white outline-none focus:border-yellow-400"
              />
            </div>

            <div className="mt-3">
              <div className="text-xs font-black text-sky-200">スーツカラー</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {OUTFIT_PRESETS.map((outfit) => {
                  const active = settings.outfitPreset === outfit.id;
                  return (
                    <button
                      key={outfit.id}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, outfitPreset: outfit.id })}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-sm px-2 py-2 ring-2 ${
                        active
                          ? 'bg-[#123359] ring-yellow-300'
                          : 'bg-[#0b1f38] ring-white/15 hover:bg-[#132f54]'
                      }`}
                    >
                      <span className="h-4.5 w-4.5 shrink-0 rounded-xs border border-white/30" style={{ backgroundColor: outfit.swatch }} />
                      <span className="h-4.5 w-1.5 shrink-0 rounded-xs" style={{ backgroundColor: outfit.accent }} />
                      <span className="whitespace-nowrap text-[11px] font-black">{outfit.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 border-t border-white/15 pt-3">
              <input
                ref={fileRef}
                type="file"
                accept=".glb,.gltf"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full cursor-pointer rounded-sm border border-sky-400/45 bg-[#0e2644] px-3 py-2 text-xs font-black text-sky-100 hover:bg-[#163861]"
              >
                {customModelName ? `モデル変更: ${customModelName}` : 'カスタム GLB / GLTF を読み込む'}
              </button>
              {modelStatus && <p className="mt-1 text-xs font-bold text-yellow-300">{modelStatus}</p>}
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => onRotateCharacter(-Math.PI / 4)}
                className="flex-1 cursor-pointer rounded-sm bg-[#122f52] py-1.5 text-xs font-black text-sky-100 hover:bg-[#1a4373]"
              >
                ↺ 左回転
              </button>
              <button
                type="button"
                onClick={() => onRotateCharacter(Math.PI / 4)}
                className="flex-1 cursor-pointer rounded-sm bg-[#122f52] py-1.5 text-xs font-black text-sky-100 hover:bg-[#1a4373]"
              >
                右回転 ↻
              </button>
            </div>
          </div>
        )}

        {tab === 'islands' && (
          <div className="pointer-events-auto relative z-20 max-h-[54vh] w-full max-w-[340px] space-y-2 overflow-y-auto rounded-sm border-2 border-sky-400/50 bg-[#07162a]/92 p-2.5 text-white shadow-[0_12px_36px_rgba(0,0,0,0.65)] sm:max-h-[56vh] sm:w-96 sm:max-w-sm sm:space-y-2.5 sm:p-3 lg:max-h-[70vh] lg:p-4">
            <h2 className="font-display text-base tracking-wide text-white text-stroke-dark sm:text-xl lg:text-2xl">
              マップ・モード選択
            </h2>
            {ISLAND_MODE_INFO.map((m) => {
              const active = settings.islandMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-island-mode={m.id}
                  onClick={() => {
                    onChangeSettings({ ...settings, islandMode: m.id });
                    setTab('play');
                  }}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-sm p-2 text-left ring-2 transition-colors ${
                    active
                      ? 'bg-[#123359] ring-yellow-300'
                      : 'bg-[#0b1f38] ring-white/15 hover:bg-[#132f54]'
                  }`}
                >
                  <div className="h-14 w-24 shrink-0 overflow-hidden rounded-xs border border-white/25">
                    <IslandThumb mode={m.id} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold tracking-wider text-yellow-300">{m.subtitle}</div>
                    <div className="truncate text-sm font-black text-white">{m.title}</div>
                    <div className="line-clamp-2 text-[10px] font-bold text-sky-100/75">{m.description}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

      </div>

      {/* Centered nameplate anchored cleanly beneath the 3D pedestal */}
      <div className="pointer-events-none absolute bottom-12 left-1/2 hidden -translate-x-1/2 lg:block">
        <div className="rounded-sm bg-[#07162a]/76 px-5 py-1.5 text-center ring-1 ring-sky-300/35">
          <div className="font-display text-sm tracking-wide text-white text-stroke-dark">
            {settings.playerName}
          </div>
          <div className="text-[10px] font-bold text-sky-200/85">
            {customModelName ?? selectedOutfit.label} · ドラッグで回転
          </div>
        </div>
      </div>

      {/* Bottom Row: Keybind hint left, Iconic Mode Card + Yellow Play CTA right */}
      <div className="fixed bottom-2.5 right-2.5 left-2.5 flex flex-col-reverse items-end justify-between gap-2 sm:bottom-4 sm:right-4 sm:left-4 sm:flex-row sm:items-end lg:static lg:gap-4">
        <p className="hidden rounded-sm bg-[#07162a]/84 px-3.5 py-2 text-xs font-black tracking-wide text-sky-50 ring-1 ring-sky-300/30 text-stroke-dark lg:block whitespace-nowrap">
          WASD 移動 · {formatKeyCode(settings.keybinds.wall)} 壁 · {formatKeyCode(settings.keybinds.floor)} 床 ·{' '}
          {formatKeyCode(settings.keybinds.stairs)} 階段 · {formatKeyCode(settings.keybinds.roof)} 屋根 ·{' '}
          {formatKeyCode(settings.keybinds.edit)} 編集 · {formatKeyCode(settings.keybinds.crouch)} スライド
        </p>

        <div className="pointer-events-auto ml-auto flex flex-col items-end gap-2.5">
          {/* Selected Island Card with thumbnail */}
          <button
            type="button"
            onClick={() => setTab(tab === 'islands' ? 'play' : 'islands')}
            className="flex cursor-pointer items-center gap-3 rounded-sm border border-sky-300/35 bg-[#07162a]/88 p-2 pr-4 text-left transition-colors hover:bg-[#10294a]"
          >
            <div className="h-12 w-20 shrink-0 overflow-hidden rounded-xs border border-white/25">
              <IslandThumb mode={settings.islandMode} />
            </div>
            <div>
              <div className="text-[10px] font-black tracking-widest text-yellow-300">
                {selectedIsland.subtitle} · クリックで変更
              </div>
              <div className="text-base font-black text-white whitespace-nowrap sm:text-lg">
                {selectedIsland.title}
              </div>
            </div>
          </button>

          {/* Iconic Bright Yellow PLAY Button */}
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onPlay();
            }}
            className="play-cta skew-btn cursor-pointer rounded-sm px-10 py-3 font-display text-xl font-bold tracking-wider whitespace-nowrap sm:px-20 sm:py-4.5 sm:text-3xl"
            aria-label={`プレイ開始 ${selectedIsland.title}`}
          >
            <span className="flex items-center gap-2.5 sm:gap-3">
              <span>プレイ</span>
              <span className="text-sm font-extrabold tracking-widest opacity-80 sm:text-base">PLAY</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
