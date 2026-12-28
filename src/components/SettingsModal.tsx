import { useEffect, useRef, useState } from 'react';
import {
  CrosshairColor,
  CrosshairStyle,
  GameSettings,
  IslandMode,
  KeybindAction,
  ShadowQuality,
  TimeOfDay,
} from '../game/types';
import {
  CROSSHAIR_COLOR_HEX,
  DEFAULT_KEYBINDS,
  FIXED_TPS_CAMERA,
  ISLAND_MODE_INFO,
  KEYBIND_GROUPS,
  OUTFIT_PRESETS,
  clampRange,
  clampSensitivity,
  cloneDefaultSettings,
  formatKeyCode,
  mouseButtonToBindCode,
} from '../game/settings';

type SettingsTab = 'gameplay' | 'mouse' | 'video' | 'audio' | 'keybinds' | 'profile';

interface SettingsModalProps {
  settings: GameSettings;
  customModelName: string | null;
  fromLobby?: boolean;
  onChangeSettings: (next: GameSettings) => void;
  onResume: () => void;
  onResetIsland: () => void;
  onReturnLobby: () => void;
  onUploadModel: (file: File) => Promise<void>;
}

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'gameplay', label: 'ゲーム・建築' },
  { id: 'mouse', label: 'マウス・視点' },
  { id: 'video', label: '映像・カメラ' },
  { id: 'audio', label: 'サウンド' },
  { id: 'keybinds', label: 'キーコンフィグ' },
  { id: 'profile', label: 'キャラ・島' },
];

function ToggleRow({
  label,
  description,
  checked,
  testId,
  onToggle,
}: {
  label: string;
  description: string;
  checked: boolean;
  testId?: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-sm border border-white/15 bg-[#08172b] px-4 py-3">
      <div>
        <div className="text-sm font-black text-white">{label}</div>
        <div className="text-xs font-bold text-sky-100/70">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        data-testid={testId}
        onClick={onToggle}
        className={`min-w-[78px] shrink-0 cursor-pointer rounded-sm px-3.5 py-1.5 font-display text-sm tracking-wider transition-colors ${
          checked
            ? 'bg-yellow-400 text-[#0b1628] shadow-[0_3px_0_#b45309]'
            : 'bg-[#122f52] text-sky-200 ring-1 ring-white/25 hover:bg-[#1a4373]'
        }`}
      >
        {checked ? 'オン' : 'オフ'}
      </button>
    </div>
  );
}

function SliderCard({
  id,
  label,
  valueText,
  value,
  min,
  max,
  step,
  minLabel,
  midLabel,
  maxLabel,
  testId,
  onChange,
}: {
  id: string;
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  minLabel: string;
  midLabel?: string;
  maxLabel: string;
  testId?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="rounded-sm border border-white/15 bg-[#08172b] p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-black text-white">
          {label}
        </label>
        <span className="font-mono-num text-base font-bold text-yellow-300" data-testid={testId}>
          {valueText}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="mt-2.5 h-2 w-full cursor-pointer accent-yellow-400"
      />
      <div className="mt-1 flex justify-between font-mono-num text-[10px] text-sky-200/70">
        <span>{minLabel}</span>
        {midLabel && <span>{midLabel}</span>}
        <span>{maxLabel}</span>
      </div>
    </div>
  );
}

function CrosshairPreview({
  style,
  color,
  size,
}: {
  style: CrosshairStyle;
  color: CrosshairColor;
  size: number;
}) {
  const hex = CROSSHAIR_COLOR_HEX[color];
  const dim = Math.round(28 * size);
  return (
    <div className="flex h-16 w-24 items-center justify-center rounded-sm border border-sky-300/30 bg-[#1a3350]">
      <svg width={dim} height={dim} viewBox="0 0 28 28" aria-hidden="true">
        {(style === 'classic' || style === 'dot') && (
          <circle cx="14" cy="14" r={style === 'dot' ? 2.8 : 2.0} fill={hex} />
        )}
        {(style === 'classic' || style === 'cross') && (
          <>
            <line x1="14" y1="3" x2="14" y2="9" stroke={hex} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="14" y1="19" x2="14" y2="25" stroke={hex} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="3" y1="14" x2="9" y2="14" stroke={hex} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="19" y1="14" x2="25" y2="14" stroke={hex} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
        {style === 'plus' && (
          <>
            <line x1="14" y1="5" x2="14" y2="23" stroke={hex} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="5" y1="14" x2="23" y2="14" stroke={hex} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
      </svg>
    </div>
  );
}

export function SettingsModal({
  settings,
  customModelName,
  fromLobby = false,
  onChangeSettings,
  onResume,
  onResetIsland,
  onReturnLobby,
  onUploadModel,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('gameplay');
  const [capturingAction, setCapturingAction] = useState<KeybindAction | null>(null);
  const [modelStatus, setModelStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const patch = (partial: Partial<GameSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  // Capture next key press OR mouse middle/right/side button press when rebinding
  // (Left mouse is ignored in global capture so users can safely click Cancel/Clear/Left buttons without lockout.)
  useEffect(() => {
    if (!capturingAction) return;
    const commitBind = (code: string) => {
      onChangeSettings({
        ...settings,
        keybinds: {
          ...settings.keybinds,
          [capturingAction]: code,
        },
      });
      setCapturingAction(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        return;
      }
      commitBind(e.code);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) return;
      const code = mouseButtonToBindCode(e.button);
      if (!code) return;
      e.preventDefault();
      e.stopPropagation();
      commitBind(code);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4 || e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('auxclick', onAuxClick, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('auxclick', onAuxClick, true);
    };
  }, [capturingAction, settings, onChangeSettings]);

  // Allow Escape to close settings modal when not capturing a keybind
  useEffect(() => {
    if (capturingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onResume();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [capturingAction, onResume]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModelStatus('読み込み中...');
    try {
      await onUploadModel(file);
      setModelStatus(`${file.name} を適用しました`);
    } catch {
      setModelStatus('モデルの読み込みに失敗しました');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#05101e]/82 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="設定メニュー"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-sm border-2 border-sky-400/55 bg-[#0b1f38] text-white shadow-[0_28px_72px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-sky-300/25 bg-[#08172b] px-5 py-3.5 sm:px-6">
          <div>
            <p className="font-fn-ui text-[11px] font-bold tracking-widest text-yellow-300 text-stroke-dark">
              CREATIVE ARENA SETTINGS
            </p>
            <h2 className="font-display text-2xl tracking-wide text-white text-stroke-strong sm:text-3xl">
              設定・キーコンフィグ
            </h2>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCapturingAction(null);
                onChangeSettings(cloneDefaultSettings());
              }}
              className="cursor-pointer rounded-sm border border-white/20 bg-[#122f52] px-3 py-1.5 text-xs font-black text-sky-100 hover:bg-[#1a4373]"
            >
              すべて初期化
            </button>
            <button
              type="button"
              onClick={onResume}
              className="skew-btn cursor-pointer rounded-sm bg-yellow-400 px-5 py-2 font-display text-lg text-[#0b1628] shadow-[0_4px_0_#b45309] hover:bg-yellow-300"
              aria-label="設定を閉じる"
            >
              <span>{fromLobby ? 'ロビーへ' : '再開'}</span>
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div
          className="flex flex-wrap gap-1 border-b border-sky-300/20 bg-[#071426] px-4 py-2 sm:px-6"
          role="tablist"
          aria-label="設定カテゴリ"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-settings-tab={tab.id}
                onClick={() => {
                  setCapturingAction(null);
                  setActiveTab(tab.id);
                }}
                className={`cursor-pointer rounded-sm px-3.5 py-2 font-display text-sm tracking-wide transition-colors ${
                  active
                    ? 'bg-sky-500 text-white ring-2 ring-yellow-300'
                    : 'bg-[#0e2644] text-sky-100/80 hover:bg-[#163861] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {activeTab === 'gameplay' && (
            <div className="space-y-3">
              <ToggleRow
                label="編集を自動で確定（リリース・リセット時）"
                description="オンの場合、パネル選択後に左クリックを離した瞬間と、編集リセットを押した瞬間に自動確定します。"
                checked={settings.confirmEditOnRelease}
                testId="toggle-confirm-on-release"
                onToggle={() => patch({ confirmEditOnRelease: !settings.confirmEditOnRelease })}
              />
              <ToggleRow
                label="ターボ建築"
                description="左クリックを押し続けている間、視線先の空きグリッドに連続建築します。"
                checked={settings.turboBuilding}
                testId="toggle-turbo-building"
                onToggle={() => patch({ turboBuilding: !settings.turboBuilding })}
              />
              <ToggleRow
                label="編集完了後に壁を選択"
                description="編集確定後、自動的に建築選択を「壁」へ戻します。"
                checked={settings.resetBuildingChoice}
                onToggle={() => patch({ resetBuildingChoice: !settings.resetBuildingChoice })}
              />
              <ToggleRow
                label="自動ダッシュ"
                description="Wキーを押すだけでダッシュ状態になります（L-Shift不要）。"
                checked={settings.autoSprint}
                onToggle={() => patch({ autoSprint: !settings.autoSprint })}
              />
              <ToggleRow
                label="しゃがみ切り替え（トグル）"
                description="オフ時は押し続けている間だけしゃがみ、オン時は押すたびに切り替えます。"
                checked={settings.toggleCrouch}
                onToggle={() => patch({ toggleCrouch: !settings.toggleCrouch })}
              />
              <ToggleRow
                label="建築の接地警告を表示"
                description="空中で設置できない際に照準上部へ警告表示を出します。"
                checked={settings.showBuildWarnings}
                onToggle={() => patch({ showBuildWarnings: !settings.showBuildWarnings })}
              />

              {/* Mobile Touch Controls */}
              <div className="flex flex-col gap-2 rounded-sm border border-white/15 bg-[#08172b] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-black text-white">スマホ操作（タッチUI）</div>
                  <div className="text-[11px] font-bold text-sky-200/75">
                    自動判定でスマホ・タブレットにジョイスティックと操作ボタンを表示します。
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {([
                    ['auto', '自動'],
                    ['on', 'オン'],
                    ['off', 'オフ'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      data-touch-mode={mode}
                      onClick={() => patch({ touchControls: mode })}
                      className={`cursor-pointer rounded-sm px-3 py-1.5 text-xs font-black ${
                        settings.touchControls === mode
                          ? 'bg-yellow-400 text-[#0b1628]'
                          : 'bg-[#122f52] text-sky-100 hover:bg-[#1a4373]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Crosshair customization */}
              <div className="rounded-sm border border-white/15 bg-[#08172b] p-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-3 flex-1">
                    <div className="text-sm font-black text-white">照準クロスヘア設定</div>
                    <div className="flex flex-wrap gap-1.5">
                      {([
                        ['classic', 'クラシック'],
                        ['dot', 'ドット'],
                        ['cross', 'クロス'],
                        ['plus', 'プラス'],
                      ] as const).map(([style, label]) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => patch({ crosshairStyle: style })}
                          className={`cursor-pointer rounded-sm px-3 py-1 text-xs font-black ${
                            settings.crosshairStyle === style
                              ? 'bg-yellow-400 text-[#0b1628]'
                              : 'bg-[#122f52] text-sky-100 hover:bg-[#1a4373]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(Object.keys(CROSSHAIR_COLOR_HEX) as CrosshairColor[]).map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => patch({ crosshairColor: color })}
                          aria-label={`クロスヘア色 ${color}`}
                          className={`h-7 w-7 cursor-pointer rounded-sm border-2 ${
                            settings.crosshairColor === color ? 'border-yellow-300 scale-110' : 'border-white/30'
                          }`}
                          style={{ backgroundColor: CROSSHAIR_COLOR_HEX[color] }}
                        />
                      ))}
                      <div className="ml-2 flex items-center gap-2">
                        <span className="text-xs font-bold text-sky-200">サイズ</span>
                        <input
                          type="range"
                          min={0.6}
                          max={1.8}
                          step={0.1}
                          value={settings.crosshairSize}
                          onChange={(e) => patch({ crosshairSize: clampRange(parseFloat(e.target.value), 0.6, 1.8, 0.1, 1.0) })}
                          className="w-24 cursor-pointer accent-yellow-400"
                        />
                        <span className="font-mono-num text-xs font-bold text-yellow-300">
                          {settings.crosshairSize.toFixed(1)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <CrosshairPreview
                    style={settings.crosshairStyle}
                    color={settings.crosshairColor}
                    size={settings.crosshairSize}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'mouse' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <SliderCard
                  id="sens-x"
                  label="X軸感度（左右）"
                  valueText={settings.sensX.toFixed(2)}
                  value={settings.sensX}
                  min={0.1}
                  max={3.0}
                  step={0.05}
                  minLabel="0.1"
                  midLabel="1.0"
                  maxLabel="3.0"
                  testId="sens-x-value"
                  onChange={(v) => patch({ sensX: clampSensitivity(v) })}
                />
                <SliderCard
                  id="sens-y"
                  label="Y軸感度（上下）"
                  valueText={settings.sensY.toFixed(2)}
                  value={settings.sensY}
                  min={0.1}
                  max={3.0}
                  step={0.05}
                  minLabel="0.1"
                  midLabel="1.0"
                  maxLabel="3.0"
                  testId="sens-y-value"
                  onChange={(v) => patch({ sensY: clampSensitivity(v) })}
                />
                <SliderCard
                  id="build-sens"
                  label="建築モード感度倍率"
                  valueText={`${settings.buildSensMultiplier.toFixed(2)}x`}
                  value={settings.buildSensMultiplier}
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  minLabel="0.5x"
                  midLabel="1.0x"
                  maxLabel="2.5x"
                  onChange={(v) => patch({ buildSensMultiplier: clampRange(v, 0.5, 2.5, 0.05, 1.0) })}
                />
                <SliderCard
                  id="edit-sens"
                  label="編集モード感度倍率"
                  valueText={`${settings.editSensMultiplier.toFixed(2)}x`}
                  value={settings.editSensMultiplier}
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  minLabel="0.5x"
                  midLabel="1.0x"
                  maxLabel="2.5x"
                  onChange={(v) => patch({ editSensMultiplier: clampRange(v, 0.5, 2.5, 0.05, 1.0) })}
                />
                <SliderCard
                  id="cam-smooth"
                  label="カメラ追従スピード"
                  valueText={`${settings.cameraSmoothing.toFixed(1)}x`}
                  value={settings.cameraSmoothing}
                  min={0.3}
                  max={2.0}
                  step={0.1}
                  minLabel="滑らか"
                  midLabel="標準"
                  maxLabel="機敏"
                  onChange={(v) => patch({ cameraSmoothing: clampRange(v, 0.3, 2.0, 0.1, 1.0) })}
                />
              </div>
              <ToggleRow
                label="視点上下反転（インバートY）"
                description="マウスを上へ動かしたときに視線を下へ向ける反転操作を有効にします。"
                checked={settings.invertY}
                onToggle={() => patch({ invertY: !settings.invertY })}
              />
            </div>
          )}

          {activeTab === 'video' && (
            <div className="space-y-4">
              {/* Fixed Authentic Fortnite Over-the-Shoulder Camera Readout */}
              <div className="rounded-sm border border-yellow-400/45 bg-[#08172b] p-4" data-testid="camera-locked-panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-base tracking-wide text-yellow-300 text-stroke-dark">
                      視点カメラ：固定（本家準拠オーバーショルダー）
                    </div>
                    <p className="mt-0.5 text-xs font-bold text-sky-100/80">
                      参考画像準拠の左寄り肩越しTPSカメラ（武器構え時は右クリック長押しでADS近接ズーム）に固定されています。
                    </p>
                  </div>
                  <span className="rounded-xs bg-yellow-400 px-2.5 py-1 font-display text-xs text-[#0b1628]">
                    LOCKED
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 font-mono-num text-xs font-bold sm:grid-cols-4">
                  <div className="rounded-xs bg-[#0e2644] px-3 py-2 text-center">
                    <div className="text-[10px] text-sky-200/75">通常距離</div>
                    <div className="text-yellow-300">{FIXED_TPS_CAMERA.distance.toFixed(2)}m</div>
                  </div>
                  <div className="rounded-xs bg-[#0e2644] px-3 py-2 text-center">
                    <div className="text-[10px] text-sky-200/75">肩越し高さ</div>
                    <div className="text-yellow-300">{FIXED_TPS_CAMERA.height.toFixed(2)}m</div>
                  </div>
                  <div className="rounded-xs bg-[#0e2644] px-3 py-2 text-center">
                    <div className="text-[10px] text-sky-200/75">右オフセット</div>
                    <div className="text-yellow-300">{FIXED_TPS_CAMERA.offsetRight.toFixed(2)}m</div>
                  </div>
                  <div className="rounded-xs bg-[#0e2644] px-3 py-2 text-center">
                    <div className="text-[10px] text-sky-200/75">視野角 / ADS</div>
                    <div className="text-yellow-300">{FIXED_TPS_CAMERA.fov}° / {FIXED_TPS_CAMERA.adsFov}°</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <SliderCard
                  id="brightness"
                  label="明るさ・露出"
                  valueText={`${Math.round(settings.brightness * 100)}%`}
                  value={settings.brightness}
                  min={0.8}
                  max={1.4}
                  step={0.02}
                  minLabel="暗め"
                  midLabel="標準"
                  maxLabel="明るめ"
                  onChange={(v) => patch({ brightness: clampRange(v, 0.8, 1.4, 0.02, 1.08) })}
                />
                <div className="rounded-sm border border-white/15 bg-[#08172b] p-3.5">
                  <div className="text-sm font-black text-white">影の品質</div>
                  <div className="mt-2.5 flex gap-2">
                    {([
                      ['off', 'オフ'],
                      ['low', '標準'],
                      ['high', '高'],
                    ] as [ShadowQuality, string][]).map(([q, label]) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => patch({ shadowQuality: q })}
                        className={`flex-1 cursor-pointer rounded-sm py-2 text-xs font-black ${
                          settings.shadowQuality === q
                            ? 'bg-yellow-400 text-[#0b1628]'
                            : 'bg-[#122f52] text-sky-100 hover:bg-[#1a4373]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  label="FPSカウンターを表示"
                  description="画面右上にフレームレート数値を表示します。"
                  checked={settings.showFps}
                  onToggle={() => patch({ showFps: !settings.showFps })}
                />
                <ToggleRow
                  label="画面下の操作ガイドを表示"
                  description="現在のキーコンフィグを反映した操作ガイド帯を表示します。"
                  checked={settings.showControlHints}
                  onToggle={() => patch({ showControlHints: !settings.showControlHints })}
                />
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-4">
              <ToggleRow
                label="サウンドをミュート"
                description="すべての効果音を一括で消音します（プレイ中 M キーでも切替可能）。"
                checked={settings.muted}
                onToggle={() => patch({ muted: !settings.muted })}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <SliderCard
                  id="vol-master"
                  label="マスター音量"
                  valueText={`${Math.round(settings.masterVolume)}%`}
                  value={settings.masterVolume}
                  min={0}
                  max={100}
                  step={5}
                  minLabel="0%"
                  midLabel="50%"
                  maxLabel="100%"
                  onChange={(v) => patch({ masterVolume: clampRange(v, 0, 100, 5, 80) })}
                />
                <SliderCard
                  id="vol-build"
                  label="建築効果音"
                  valueText={`${Math.round(settings.buildVolume)}%`}
                  value={settings.buildVolume}
                  min={0}
                  max={100}
                  step={5}
                  minLabel="0%"
                  midLabel="50%"
                  maxLabel="100%"
                  onChange={(v) => patch({ buildVolume: clampRange(v, 0, 100, 5, 85) })}
                />
                <SliderCard
                  id="vol-edit"
                  label="編集効果音"
                  valueText={`${Math.round(settings.editVolume)}%`}
                  value={settings.editVolume}
                  min={0}
                  max={100}
                  step={5}
                  minLabel="0%"
                  midLabel="50%"
                  maxLabel="100%"
                  onChange={(v) => patch({ editVolume: clampRange(v, 0, 100, 5, 85) })}
                />
              </div>
            </div>
          )}

          {activeTab === 'keybinds' && (() => {
            const setBind = (action: KeybindAction, code: string) => {
              onChangeSettings({
                ...settings,
                keybinds: {
                  ...settings.keybinds,
                  [action]: code,
                },
              });
              setCapturingAction(null);
            };

            // Detect unintended conflicts (ignoring intentional shared-context defaults)
            const allowedPairs = new Set([
              'edit|editConfirm',
              'editReset|reload',
              'crouch|slide',
            ]);
            const isAllowedPair = (a: KeybindAction, b: KeybindAction) => {
              const pair = [a, b].sort().join('|');
              return allowedPairs.has(pair);
            };
            const allActions = KEYBIND_GROUPS.flatMap((g) => g.items.map((i) => i.action));
            const conflicted = new Set<KeybindAction>();
            for (let i = 0; i < allActions.length; i++) {
              const a = allActions[i];
              const codeA = settings.keybinds[a];
              if (!codeA) continue;
              for (let j = i + 1; j < allActions.length; j++) {
                const b = allActions[j];
                if (settings.keybinds[b] === codeA && !isAllowedPair(a, b)) {
                  conflicted.add(a);
                  conflicted.add(b);
                }
              }
            }

            return (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-sky-300/20 bg-[#08172b] px-4 py-3 sm:flex-nowrap">
                  <p className="min-w-0 flex-1 text-xs font-bold text-sky-100/85">
                    ボタンをクリックしてキーボード / 右クリック / マウスサイドボタン（MB3・MB4・MB5）を入力できます。
                    {conflicted.size > 0 && (
                      <span className="ml-2 text-amber-300">
                        ※重複しているキーが {conflicted.size} 件あります
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCapturingAction(null);
                      onChangeSettings({ ...settings, keybinds: { ...DEFAULT_KEYBINDS } });
                    }}
                    className="shrink-0 cursor-pointer rounded-sm border border-white/20 bg-[#122f52] px-3 py-1.5 text-xs font-black text-sky-100 hover:bg-[#1a4373]"
                  >
                    キーコンフィグ初期化
                  </button>
                </div>

                {KEYBIND_GROUPS.map((group) => (
                  <section key={group.id} className="space-y-2">
                    <h3 className="font-display text-sm tracking-wider text-yellow-300 text-stroke-dark">
                      {group.title}
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {group.items.map(({ action, label, hint }) => {
                        const isWaiting = capturingAction === action;
                        const keyCode = settings.keybinds[action];
                        const hasConflict = conflicted.has(action);
                        return (
                          <div
                            key={action}
                            className={`flex items-center justify-between gap-2 rounded-sm border bg-[#08172b] px-3 py-2 ${
                              hasConflict ? 'border-amber-400/70' : 'border-white/15'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-black tracking-wide text-white">
                                  {label}
                                </span>
                                {hasConflict && (
                                  <span className="shrink-0 rounded-xs bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-black text-amber-300 ring-1 ring-amber-400/40">
                                    重複
                                  </span>
                                )}
                              </div>
                              {hint && (
                                <div className="text-[10px] font-bold text-sky-200/65">{hint}</div>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {isWaiting && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setBind(action, 'MouseLeft')}
                                    className="cursor-pointer rounded-sm bg-[#163861] px-1.5 py-1.5 text-[10px] font-black text-sky-100 hover:bg-[#1e4a7f]"
                                    title="左クリックを割り当て"
                                  >
                                    左
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBind(action, 'MouseRight')}
                                    className="cursor-pointer rounded-sm bg-[#163861] px-1.5 py-1.5 text-[10px] font-black text-sky-100 hover:bg-[#1e4a7f]"
                                    title="右クリックを割り当て"
                                  >
                                    右
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                data-keybind-action={action}
                                onClick={() => setCapturingAction(isWaiting ? null : action)}
                                className={`min-w-[84px] cursor-pointer rounded-sm px-2.5 py-1.5 font-mono-num text-xs font-bold transition-colors ${
                                  isWaiting
                                    ? 'bg-yellow-400 text-[#0b1628] ring-2 ring-white'
                                    : keyCode
                                      ? hasConflict
                                        ? 'bg-amber-950/60 text-amber-200 ring-1 ring-amber-400/60 hover:bg-amber-900/70'
                                        : 'bg-[#123359] text-sky-100 ring-1 ring-sky-300/40 hover:bg-[#1a477c]'
                                      : 'bg-[#0e223b] text-sky-300/60 ring-1 ring-white/15 hover:bg-[#163459]'
                                }`}
                                aria-label={`${label}のキーを変更（現在 ${formatKeyCode(keyCode)}）`}
                              >
                                {isWaiting ? '入力待機...' : formatKeyCode(keyCode)}
                              </button>
                              {keyCode && !isWaiting && (
                                <button
                                  type="button"
                                  onClick={() => setBind(action, '')}
                                  className="cursor-pointer rounded-sm bg-[#0f2540] px-1.5 py-1.5 text-xs font-bold text-sky-200/70 hover:bg-red-900/60 hover:text-red-200"
                                  title="割当を解除"
                                  aria-label={`${label}の割当を解除`}
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            );
          })()}

          {activeTab === 'profile' && (
            <div className="space-y-5">
              {/* Player Name */}
              <div className="rounded-sm border border-white/15 bg-[#08172b] p-4">
                <label htmlFor="player-name" className="text-sm font-black text-white">
                  プレイヤー名（ロビー表示）
                </label>
                <input
                  id="player-name"
                  type="text"
                  maxLength={16}
                  value={settings.playerName}
                  onChange={(e) => patch({ playerName: e.target.value.slice(0, 16) || 'PLAYER' })}
                  className="mt-2 w-full rounded-sm border border-sky-300/40 bg-[#0d223d] px-3 py-2 text-sm font-black text-white outline-none focus:border-yellow-400"
                />
              </div>

              {/* Outfit Preset */}
              <div className="rounded-sm border border-white/15 bg-[#08172b] p-4">
                <div className="text-sm font-black text-white">コスチュームカラー</div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {OUTFIT_PRESETS.map((outfit) => {
                    const active = settings.outfitPreset === outfit.id;
                    return (
                      <button
                        key={outfit.id}
                        type="button"
                        onClick={() => patch({ outfitPreset: outfit.id })}
                        className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-sm p-2.5 ring-2 transition-colors ${
                          active
                            ? 'bg-[#123359] ring-yellow-300'
                            : 'bg-[#0b1f38] ring-white/15 hover:bg-[#132f54]'
                        }`}
                      >
                        <div className="flex h-7 w-12 overflow-hidden rounded-xs border border-white/25">
                          <span className="flex-1" style={{ backgroundColor: outfit.swatch }} />
                          <span className="w-3" style={{ backgroundColor: outfit.accent }} />
                        </div>
                        <span className="text-[11px] font-black text-white">{outfit.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Island Mode & Time of Day */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-sm border border-white/15 bg-[#08172b] p-4">
                  <div className="text-sm font-black text-white">練習マップ</div>
                  <div className="mt-2.5 space-y-2">
                    {ISLAND_MODE_INFO.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => patch({ islandMode: m.id as IslandMode })}
                        className={`w-full cursor-pointer rounded-sm px-3 py-2 text-left ring-1 ${
                          settings.islandMode === m.id
                            ? 'bg-sky-600/80 text-white ring-yellow-300'
                            : 'bg-[#0e2644] text-sky-100 ring-white/15 hover:bg-[#163861]'
                        }`}
                      >
                        <div className="text-xs font-black">{m.title}</div>
                        <div className="text-[10px] text-sky-100/80">{m.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-sm border border-white/15 bg-[#08172b] p-4">
                  <div className="text-sm font-black text-white">時間帯・ライティング</div>
                  <div className="mt-2.5 flex flex-col gap-2">
                    {([
                      ['day', '昼（サニーデイ）'],
                      ['sunset', '夕方（サンセット）'],
                      ['night', '夜（ネオンナイト）'],
                    ] as [TimeOfDay, string][]).map(([tod, label]) => (
                      <button
                        key={tod}
                        type="button"
                        onClick={() => patch({ timeOfDay: tod })}
                        className={`w-full cursor-pointer rounded-sm px-3 py-2 text-left text-xs font-black ring-1 ${
                          settings.timeOfDay === tod
                            ? 'bg-yellow-400 text-[#0b1628] ring-white'
                            : 'bg-[#0e2644] text-sky-100 ring-white/15 hover:bg-[#163861]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Custom GLB Loader */}
              <div className="rounded-sm border border-white/15 bg-[#08172b] p-4">
                <p className="text-xs font-black text-sky-200">カスタムキャラクター（.glb / .gltf）</p>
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
                  className="mt-2 w-full cursor-pointer rounded-sm border border-sky-400/40 bg-[#0d223d] px-4 py-2 text-xs font-bold text-sky-200 hover:bg-[#143259]"
                >
                  {customModelName ? `モデル変更（現在: ${customModelName}）` : 'GLB / GLTF ファイルを読み込む'}
                </button>
                {modelStatus && <p className="mt-1.5 text-xs font-bold text-yellow-300">{modelStatus}</p>}
              </div>

              {/* Island Reset / Lobby */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onResetIsland}
                  className="cursor-pointer rounded-sm bg-[#16365c] px-4 py-3 text-sm font-black text-white ring-1 ring-white/20 hover:bg-[#1d4677]"
                >
                  島をリセット（初期配置に戻す）
                </button>
                <button
                  type="button"
                  onClick={onReturnLobby}
                  className="cursor-pointer rounded-sm bg-[#0f2947] px-4 py-3 text-sm font-black text-sky-100 ring-1 ring-white/20 hover:bg-[#163861]"
                >
                  ロビーへ戻る
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-white/15 bg-[#08172b] px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onResume}
            className="w-full cursor-pointer rounded-sm bg-yellow-400 px-6 py-3 font-display text-2xl tracking-wide text-[#0b1628] shadow-[0_4px_0_#b45309] hover:bg-yellow-300"
          >
            {fromLobby ? 'ロビーへ戻る' : '練習を再開'}
          </button>
        </div>
      </div>
    </div>
  );
}
