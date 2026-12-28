export type GameState = 'title' | 'loading' | 'playing' | 'paused' | 'settings';

export type PieceType = 'wall' | 'floor' | 'stairs' | 'roof';

export type FacingDir = 0 | 1 | 2 | 3; // 0: -Z (north), 1: +X (east), 2: +Z (south), 3: -X (west)

export interface GridSlot {
  type: PieceType;
  /** World X center of the piece */
  x: number;
  /** World Y base of the piece (floor bottom, wall bottom, stairs bottom, roof bottom) */
  y: number;
  /** World Z center of the piece */
  z: number;
  /** Cardinal rotation index (0..3); walls use 0 (along X) or 1 (along Z); stairs use 0..3; floor/roof use 0 */
  dir: FacingDir;
  /** Canonical unique key for deduplication */
  key: string;
}

export interface BuildPieceData {
  id: string;
  slot: GridSlot;
  /** Grid rows x cols for edit mode: wall = 3x3 (9), floor/stairs/roof = 2x2 (4) */
  rows: number;
  cols: number;
  /**
   * For wall/floor/stairs: true means panel is removed (hole/cutout).
   * For roof: true means corner is raised to WALL_HEIGHT.
   */
  cutMask: boolean[];
}

export type KeybindAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'crouch'
  | 'slide'
  | 'jump'
  | 'wall'
  | 'floor'
  | 'stairs'
  | 'roof'
  | 'edit'
  | 'editConfirm'
  | 'editReset'
  | 'fire'
  | 'ads'
  | 'reload'
  | 'slotAr'
  | 'slotShotgun'
  | 'slotPickaxe'
  | 'slotShield'
  | 'lookUp'
  | 'lookDown'
  | 'lookLeft'
  | 'lookRight'
  | 'mute'
  | 'pause'
  | 'resetIsland';

export type KeyBindings = Record<KeybindAction, string>;

export type CrosshairStyle = 'classic' | 'dot' | 'cross' | 'plus';
export type CrosshairColor = 'white' | 'cyan' | 'yellow' | 'green' | 'pink';
export type ShadowQuality = 'off' | 'low' | 'high';
export type OutfitPreset = 'cobalt' | 'crimson' | 'emerald' | 'gold' | 'shadow';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type IslandMode = 'creative' | 'freebuild' | 'editcourse' | 'brawl' | 'onevone';
export type BotTacticType = 'push' | 'flank_left' | 'flank_right' | 'build_cover' | 'retreat' | 'high_ground';
export type OneVOneHudPhase = 'waiting_wall' | 'climbing_start' | 'fighting' | 'round_win' | 'spectating';

export interface KillFeedEntry {
  id: number;
  text: string;
  isPlayerInvolved: boolean;
}

export interface GameSettings {
  // Mouse & Sensitivity
  sensX: number; // 0.1 - 3.0
  sensY: number; // 0.1 - 3.0
  buildSensMultiplier: number; // 0.5 - 2.5
  editSensMultiplier: number; // 0.5 - 2.5
  invertY: boolean;
  cameraSmoothing: number; // 0.3 - 2.0

  // Gameplay & Building
  confirmEditOnRelease: boolean;
  turboBuilding: boolean;
  resetBuildingChoice: boolean;
  autoSprint: boolean;
  toggleCrouch: boolean;
  showBuildWarnings: boolean;
  crosshairStyle: CrosshairStyle;
  crosshairColor: CrosshairColor;
  crosshairSize: number; // 0.6 - 1.8

  // Video & Camera (TPS Perspective)
  fov: number; // 60 - 100
  cameraDistance: number; // 4.0 - 7.5
  cameraHeight: number; // 1.8 - 3.2
  cameraOffsetRight: number; // 0.4 - 2.0
  shadowQuality: ShadowQuality;
  brightness: number; // 0.8 - 1.4
  showFps: boolean;
  showControlHints: boolean;
  sprintFovBoost: boolean;

  // Audio
  masterVolume: number; // 0 - 100
  buildVolume: number; // 0 - 100
  editVolume: number; // 0 - 100
  muted: boolean;

  // Profile / Locker / Island
  playerName: string;
  outfitPreset: OutfitPreset;
  timeOfDay: TimeOfDay;
  islandMode: IslandMode;

  // Keybinds
  keybinds: KeyBindings;

  // Mobile / Touch Play
  touchControls: 'auto' | 'on' | 'off';
}

export type PreviewStatus = 'valid' | 'occupied' | 'unsupported';
export type LoadoutSlot = 'ar' | 'shotgun' | 'pickaxe' | 'shield' | 'build';

export interface HudSnapshot {
  gameState: GameState;
  selectedPiece: PieceType;
  activeSlot: LoadoutSlot;
  isEditing: boolean;
  editingPieceType: PieceType | null;
  editingSelectedCount: number;
  editPatternLabel: string | null;
  editPatternValid: boolean;
  canEditTarget: boolean;
  targetIsEdited: boolean;
  previewStatus: PreviewStatus;
  placedCount: number;
  pointerLocked: boolean;
  customModelName: string | null;
  muted: boolean;
  toastMessage: string | null;
  isCrouching: boolean;
  isSliding: boolean;
  islandMode: IslandMode;
  // Brawl & non-building combat state
  weaponMode: boolean;
  isAds: boolean;
  playerHp: number;
  playerShield: number;
  woodMats: number;
  shieldPotions: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  kills: number;
  aliveBots: number;
  totalBots: number;
  aiBrainLabel: string;
  killFeed: KillFeedEntry[];
  // 1v1 Duel & 10-second Spectate state
  oneVOnePhase: OneVOneHudPhase;
  oneVOneRound: number;
  oneVOnePlayerScore: number;
  oneVOneBotScore: number;
  oneVOnePlayerReady: boolean;
  oneVOneBotReady: boolean;
  oneVOneBotName: string;
  isSpectating: boolean;
  spectateRemaining: number;
  spectateTargetName: string;
  spectateTargetHp: number;
  spectateTargetShield: number;
}
