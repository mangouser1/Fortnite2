import {
  CrosshairColor,
  CrosshairStyle,
  GameSettings,
  IslandMode,
  KeyBindings,
  KeybindAction,
  OutfitPreset,
  ShadowQuality,
  TimeOfDay,
} from './types';

export const SETTINGS_STORAGE_KEY = 'creative_arena_settings_v1';

export const DEFAULT_KEYBINDS: KeyBindings = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  sprint: 'ShiftLeft',
  crouch: 'ControlLeft',
  slide: 'ControlLeft',
  jump: 'Space',
  wall: 'KeyQ',
  floor: 'KeyC',
  stairs: 'KeyV',
  roof: 'KeyX',
  edit: 'KeyG',
  editConfirm: 'KeyG',
  editReset: 'KeyR',
  fire: 'MouseLeft',
  ads: 'MouseRight',
  reload: 'KeyR',
  slotAr: 'Digit1',
  slotShotgun: 'Digit2',
  slotPickaxe: 'Digit3',
  slotShield: 'Digit4',
  lookUp: 'ArrowUp',
  lookDown: 'ArrowDown',
  lookLeft: 'ArrowLeft',
  lookRight: 'ArrowRight',
  mute: 'KeyM',
  pause: 'KeyP',
  resetIsland: '',
};

export const DEFAULT_SETTINGS: GameSettings = {
  sensX: 1.0,
  sensY: 1.0,
  buildSensMultiplier: 1.0,
  editSensMultiplier: 1.0,
  invertY: false,
  cameraSmoothing: 1.0,

  confirmEditOnRelease: true,
  turboBuilding: true,
  resetBuildingChoice: false,
  autoSprint: false,
  toggleCrouch: false,
  showBuildWarnings: true,
  crosshairStyle: 'classic',
  crosshairColor: 'white',
  crosshairSize: 1.0,

  // Fixed authentic Fortnite over-the-shoulder TPS camera (matches reference screenshot 2)
  fov: 62,
  cameraDistance: 2.02,
  cameraHeight: 1.62,
  cameraOffsetRight: 0.36,
  shadowQuality: 'high',
  brightness: 1.08,
  showFps: true,
  showControlHints: true,
  sprintFovBoost: false,

  masterVolume: 80,
  buildVolume: 85,
  editVolume: 85,
  muted: false,

  playerName: 'PLAYER',
  outfitPreset: 'cobalt',
  timeOfDay: 'day',
  islandMode: 'creative',

  keybinds: { ...DEFAULT_KEYBINDS },
  touchControls: 'auto',
};

export interface KeybindGroup {
  id: 'movement' | 'building' | 'combat' | 'camera';
  title: string;
  items: { action: KeybindAction; label: string; hint?: string }[];
}

export const KEYBIND_GROUPS: KeybindGroup[] = [
  {
    id: 'movement',
    title: '移動・アクション',
    items: [
      { action: 'moveForward', label: '前進' },
      { action: 'moveBackward', label: '後退' },
      { action: 'moveLeft', label: '左移動' },
      { action: 'moveRight', label: '右移動' },
      { action: 'sprint', label: 'ダッシュ' },
      { action: 'crouch', label: 'しゃがみ' },
      { action: 'slide', label: 'スライド', hint: 'ダッシュ中に発動' },
      { action: 'jump', label: 'ジャンプ' },
    ],
  },
  {
    id: 'building',
    title: '建築・編集',
    items: [
      { action: 'wall', label: '壁' },
      { action: 'floor', label: '床' },
      { action: 'stairs', label: '階段' },
      { action: 'roof', label: '屋根' },
      { action: 'edit', label: '建築編集（開始）' },
      { action: 'editConfirm', label: '編集確定', hint: '開始キーと別設定も可' },
      { action: 'editReset', label: '編集リセット' },
    ],
  },
  {
    id: 'combat',
    title: '武器・アイテム・戦闘',
    items: [
      { action: 'fire', label: '射撃 / 建築配置 / 道具使用' },
      { action: 'ads', label: 'ADS照準 / 編集リセット' },
      { action: 'reload', label: 'リロード' },
      { action: 'slotAr', label: 'アサルトライフル' },
      { action: 'slotShotgun', label: 'ショットガン' },
      { action: 'slotPickaxe', label: 'ツルハシ' },
      { action: 'slotShield', label: 'ミニシールド（回復）' },
    ],
  },
  {
    id: 'camera',
    title: '視点・その他',
    items: [
      { action: 'lookUp', label: '視点 上' },
      { action: 'lookDown', label: '視点 下' },
      { action: 'lookLeft', label: '視点 左' },
      { action: 'lookRight', label: '視点 右' },
      { action: 'mute', label: 'サウンド切替（ミュート）' },
      { action: 'pause', label: '設定メニュー（Escも有効）' },
      { action: 'resetIsland', label: '島をリセット' },
    ],
  },
];

export const KEYBIND_LABELS: { action: KeybindAction; label: string }[] = KEYBIND_GROUPS.flatMap(
  (g) => g.items.map(({ action, label }) => ({ action, label })),
);

export const OUTFIT_PRESETS: {
  id: OutfitPreset;
  label: string;
  swatch: string;
  accent: string;
  jacket: number;
  vest: number;
  accentHex: number;
  pants: number;
  visor: number;
}[] = [
  {
    id: 'cobalt',
    label: 'コバルト',
    swatch: '#1e3a5f',
    accent: '#f59e0b',
    jacket: 0x1e3a5f,
    vest: 0x273240,
    accentHex: 0xf59e0b,
    pants: 0x334155,
    visor: 0x0ea5e9,
  },
  {
    id: 'crimson',
    label: 'クリムゾン',
    swatch: '#7f1d1d',
    accent: '#facc15',
    jacket: 0x8f1d2c,
    vest: 0x241d24,
    accentHex: 0xfacc15,
    pants: 0x2d2a32,
    visor: 0xfb7185,
  },
  {
    id: 'emerald',
    label: 'エメラルド',
    swatch: '#14532d',
    accent: '#38bdf8',
    jacket: 0x166534,
    vest: 0x1e2b27,
    accentHex: 0x38bdf8,
    pants: 0x27352f,
    visor: 0x34d399,
  },
  {
    id: 'gold',
    label: 'ロイヤルゴールド',
    swatch: '#854d0e',
    accent: '#fef08a',
    jacket: 0xb45309,
    vest: 0x1e1b24,
    accentHex: 0xfde047,
    pants: 0x27272a,
    visor: 0xfbbf24,
  },
  {
    id: 'shadow',
    label: 'シャドウ',
    swatch: '#18181b',
    accent: '#a855f7',
    jacket: 0x1f2029,
    vest: 0x121319,
    accentHex: 0xa855f7,
    pants: 0x18181f,
    visor: 0xc084fc,
  },
];

export const ISLAND_MODE_INFO: {
  id: IslandMode;
  title: string;
  subtitle: string;
  description: string;
}[] = [
  {
    id: 'creative',
    title: 'クリエイティブ（ソロ）',
    subtitle: '標準練習島',
    description: '壁・ドア・階段・屋根の見本を配置したバランス型の練習アリーナ',
  },
  {
    id: 'freebuild',
    title: 'フリービルド（更地）',
    subtitle: '80×80m 完全フラット',
    description: '建築物ゼロの広大な更地で90度・高所取り・ターボ建築に集中',
  },
  {
    id: 'editcourse',
    title: '編集コース（基礎）',
    subtitle: '連続編集レーン',
    description: '壁・ドア・三角・階段・屋根が一直線に並ぶスピード編集レーン',
  },
  {
    id: 'onevone',
    title: '1v1 対面タイマン（ボット）',
    subtitle: '壁タッチ開始・10秒観戦',
    description: '1つの壁を挟んで向かい合い、両者が壁に張り付くと壁が消えて登りスタート！撃破後は10秒観戦',
  },
  {
    id: 'brawl',
    title: 'パブリック乱闘（AIボット）',
    subtitle: '4体ボット自由乱闘',
    description: '賢いAIボットと建築・射撃で戦うパブリック乱闘アリーナ（Gemini戦術AI連携）',
  },
];

/** Fixed Fortnite-authentic over-the-shoulder camera framing constants matching the reference images. */
export const FIXED_TPS_CAMERA = {
  // Normal / Hipfire framing (Image 2: character left-third, mid-thigh cropped cleanly at bottom edge)
  distance: 2.02,
  height: 1.62,
  offsetRight: 0.36,
  fov: 62,
  pitch: -0.05,
  // ADS / Right-click close over-the-shoulder framing (Image 1: tight beside left cheek/head)
  adsDistance: 1.12,
  adsHeight: 1.66,
  adsOffsetRight: 0.44,
  adsFov: 44,
} as const;

export const CROSSHAIR_COLOR_HEX: Record<CrosshairColor, string> = {
  white: '#ffffff',
  cyan: '#38bdf8',
  yellow: '#facc15',
  green: '#4ade80',
  pink: '#f472b6',
};

export function clampRange(value: number, min: number, max: number, step = 0.05, fallback = min): number {
  if (!Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped / step) * step;
}

export function clampSensitivity(value: number): number {
  return clampRange(value, 0.1, 3.0, 0.05, 1.0);
}

/** Converts mouse button indices to bindable codes (supports Left/Right/Middle & side buttons MB4/MB5). */
export function mouseButtonToBindCode(button: number): string | null {
  switch (button) {
    case 0:
      return 'MouseLeft';
    case 1:
      return 'MouseMiddle';
    case 2:
      return 'MouseRight';
    case 3:
      return 'Mouse4';
    case 4:
      return 'Mouse5';
    default:
      return null;
  }
}

export function formatKeyCode(code: string): string {
  if (!code) return '未割当';
  if (code === 'MouseLeft') return '左クリック';
  if (code === 'MouseRight') return '右クリック';
  if (code === 'Mouse4') return 'MB4';
  if (code === 'Mouse5') return 'MB5';
  if (code === 'MouseMiddle') return 'MB3';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'ShiftLeft':
      return 'L-Shift';
    case 'ShiftRight':
      return 'R-Shift';
    case 'ControlLeft':
      return 'L-Ctrl';
    case 'ControlRight':
      return 'R-Ctrl';
    case 'AltLeft':
      return 'L-Alt';
    case 'AltRight':
      return 'R-Alt';
    case 'Space':
      return 'Space';
    case 'Tab':
      return 'Tab';
    case 'CapsLock':
      return 'Caps';
    case 'Backspace':
      return 'BS';
    case 'Enter':
      return 'Enter';
    case 'Backquote':
      return '`';
    case 'Minus':
      return '-';
    case 'Equal':
      return '=';
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    case 'Backslash':
      return '\\';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      return code;
  }
}

function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
}

export function loadSettings(): GameSettings {
  if (typeof window === 'undefined') {
    return cloneDefaultSettings();
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return cloneDefaultSettings();
    const p = JSON.parse(raw) as Partial<GameSettings>;
    const kb = p.keybinds ?? ({} as Partial<KeyBindings>);
    const rawName = typeof p.playerName === 'string' ? p.playerName.trim().slice(0, 16) : '';
    return {
      sensX: clampSensitivity(p.sensX ?? DEFAULT_SETTINGS.sensX),
      sensY: clampSensitivity(p.sensY ?? DEFAULT_SETTINGS.sensY),
      buildSensMultiplier: clampRange(p.buildSensMultiplier ?? 1.0, 0.5, 2.5, 0.05, 1.0),
      editSensMultiplier: clampRange(p.editSensMultiplier ?? 1.0, 0.5, 2.5, 0.05, 1.0),
      invertY: typeof p.invertY === 'boolean' ? p.invertY : DEFAULT_SETTINGS.invertY,
      cameraSmoothing: clampRange(p.cameraSmoothing ?? 1.0, 0.3, 2.0, 0.1, 1.0),

      confirmEditOnRelease:
        typeof p.confirmEditOnRelease === 'boolean'
          ? p.confirmEditOnRelease
          : DEFAULT_SETTINGS.confirmEditOnRelease,
      turboBuilding: typeof p.turboBuilding === 'boolean' ? p.turboBuilding : DEFAULT_SETTINGS.turboBuilding,
      resetBuildingChoice:
        typeof p.resetBuildingChoice === 'boolean'
          ? p.resetBuildingChoice
          : DEFAULT_SETTINGS.resetBuildingChoice,
      autoSprint: typeof p.autoSprint === 'boolean' ? p.autoSprint : DEFAULT_SETTINGS.autoSprint,
      toggleCrouch: typeof p.toggleCrouch === 'boolean' ? p.toggleCrouch : DEFAULT_SETTINGS.toggleCrouch,
      showBuildWarnings:
        typeof p.showBuildWarnings === 'boolean' ? p.showBuildWarnings : DEFAULT_SETTINGS.showBuildWarnings,
      crosshairStyle: pickEnum<CrosshairStyle>(p.crosshairStyle, ['classic', 'dot', 'cross', 'plus'], 'classic'),
      crosshairColor: pickEnum<CrosshairColor>(p.crosshairColor, ['white', 'cyan', 'yellow', 'green', 'pink'], 'white'),
      crosshairSize: clampRange(p.crosshairSize ?? 1.0, 0.6, 1.8, 0.1, 1.0),

      fov: FIXED_TPS_CAMERA.fov,
      cameraDistance: FIXED_TPS_CAMERA.distance,
      cameraHeight: FIXED_TPS_CAMERA.height,
      cameraOffsetRight: FIXED_TPS_CAMERA.offsetRight,
      shadowQuality: pickEnum<ShadowQuality>(p.shadowQuality, ['off', 'low', 'high'], 'high'),
      brightness: clampRange(p.brightness ?? DEFAULT_SETTINGS.brightness, 0.8, 1.4, 0.02, DEFAULT_SETTINGS.brightness),
      showFps: typeof p.showFps === 'boolean' ? p.showFps : DEFAULT_SETTINGS.showFps,
      showControlHints:
        typeof p.showControlHints === 'boolean' ? p.showControlHints : DEFAULT_SETTINGS.showControlHints,
      sprintFovBoost: false,

      masterVolume: clampRange(p.masterVolume ?? DEFAULT_SETTINGS.masterVolume, 0, 100, 5, DEFAULT_SETTINGS.masterVolume),
      buildVolume: clampRange(p.buildVolume ?? DEFAULT_SETTINGS.buildVolume, 0, 100, 5, DEFAULT_SETTINGS.buildVolume),
      editVolume: clampRange(p.editVolume ?? DEFAULT_SETTINGS.editVolume, 0, 100, 5, DEFAULT_SETTINGS.editVolume),
      muted: typeof p.muted === 'boolean' ? p.muted : DEFAULT_SETTINGS.muted,

      playerName: rawName || DEFAULT_SETTINGS.playerName,
      outfitPreset: pickEnum<OutfitPreset>(p.outfitPreset, ['cobalt', 'crimson', 'emerald', 'gold', 'shadow'], 'cobalt'),
      timeOfDay: pickEnum<TimeOfDay>(p.timeOfDay, ['day', 'sunset', 'night'], 'day'),
      islandMode: pickEnum<IslandMode>(p.islandMode, ['creative', 'freebuild', 'editcourse', 'brawl', 'onevone'], 'creative'),

      keybinds: Object.fromEntries(
        (Object.keys(DEFAULT_KEYBINDS) as KeybindAction[]).map((action) => [
          action,
          typeof kb[action] === 'string' ? kb[action] : DEFAULT_KEYBINDS[action],
        ]),
      ) as KeyBindings,
      touchControls: pickEnum<'auto' | 'on' | 'off'>(p.touchControls, ['auto', 'on', 'off'], 'auto'),
    };
  } catch {
    return cloneDefaultSettings();
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function cloneDefaultSettings(): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}
