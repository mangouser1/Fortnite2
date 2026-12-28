import * as THREE from 'three';
import {
  GRID_SIZE,
  WALL_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_HEIGHT,
  buildSlotKey,
  computeBuildSlot,
  computeCollapseWaveSteps,
  computeGroundedPieceIds,
  createDefaultCutMask,
  countCutPanels,
  getEditGridDims,
  getFacingDirFromYaw,
  getRotationYForDir,
  isPieceEdited,
  isSlotSupported,
  resetCutMask,
  resolvePlayerCollisions,
  setPanelMaskValue,
  togglePanelMask,
  validateEditPattern,
} from './gridLogic';
import {
  BotTacticType,
  BuildPieceData,
  FacingDir,
  GameSettings,
  GameState,
  HudSnapshot,
  IslandMode,
  KillFeedEntry,
  LoadoutSlot,
  PieceType,
  PreviewStatus,
} from './types';
import { FIXED_TPS_CAMERA, loadSettings, mouseButtonToBindCode } from './settings';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { createCharacterController, CharacterController } from './character';
import { BuildMeshFactory, BuildPieceMeshRecord } from './buildSystem';
import { buildIslandEnvironment, IslandEnvironment } from './island';
import { SoundEffects } from './audio';
import { computeCameraDeltaFromTouch } from './mobileLogic';
import {
  BRAWL_BOT_DEFS,
  ONEVONE_BOT_DEF,
  BotEntity,
  BotOrder,
  TracerBeam,
  createBotEntity,
  disposeBotEntity,
  refreshBotLabel,
  updateBots,
} from './bots';
import { createOneVOneArenaVisuals, OneVOneArenaVisuals } from './onevoneArena';
import {
  ONEVONE_SPAWN,
  ONEVONE_WALL,
  SPECTATE_DURATION,
  OneVOneState,
  createInitialOneVOneState,
  createStartWallCollisionPiece,
  evaluateWallTouch,
  formatSpectateSeconds,
  getOneVOneStarterRamps,
  stepOneVOneState,
  triggerBotDeathRoundWin,
  triggerPlayerDeathSpectate,
} from './onevoneLogic';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

interface CollapsingPiece {
  group: THREE.Group;
  velY: number;
  rotVelX: number;
  rotVelZ: number;
  life: number;
  maxLife: number;
}

interface PendingCollapse {
  id: string;
  delay: number;
}

export type { LoadoutSlot };

const PARTICLE_POOL_SIZE = 128;
const GRAVITY = 24;
const WALK_SPEED = 6.2;
const SPRINT_SPEED = 10.4;
const CROUCH_SPEED = 3.6;
const SLIDE_START_SPEED = 12.8;
const SLIDE_DURATION = 0.85;
const SLIDE_COOLDOWN = 0.25;
const PLAYER_CROUCH_HEIGHT = 1.25;
const JUMP_SPEED = 9.8;
const EDIT_REACH = 15;
const TURBO_BUILD_INTERVAL = 0.065; // ~65ms continuous placement (0.05s - 0.1s)

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _ndcCenter = new THREE.Vector2(0, 0);

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface CreativeEngineCallbacks {
  onHudChange: (snapshot: HudSnapshot) => void;
  onFpsUpdate: (fps: number) => void;
  onHeadingUpdate?: (headingDeg: number) => void;
  onContextLost: () => void;
}

export class CreativeEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: CreativeEngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTextureSet;
  private readonly island: IslandEnvironment;
  private readonly character: CharacterController;
  private readonly buildFactory: BuildMeshFactory;
  private readonly sound = new SoundEffects();
  private readonly raycaster = new THREE.Raycaster();
  private readonly contactShadow: THREE.Mesh;

  private readonly buildGroup = new THREE.Group();
  private readonly piecesById = new Map<string, BuildPieceMeshRecord>();
  private readonly pieceKeys = new Set<string>();
  private readonly collapsingPieces: CollapsingPiece[] = [];
  private readonly pendingCollapses: PendingCollapse[] = [];
  private readonly pendingBotEdits: { pieceId: string; mask: boolean[]; delay: number; label: string }[] = [];
  private readonly pieceHp = new Map<string, number>();
  private nextPieceId = 1;

  // Brawl & 1v1 Bots, Tracers & Gemini AI Tactical Commander
  private readonly oneVOneArena: OneVOneArenaVisuals;
  private readonly startWallCollisionPiece = createStartWallCollisionPiece();
  private oneVOneState: OneVOneState = createInitialOneVOneState();
  private spectateBotId: string | null = null;
  private spectateYaw = 0.55;
  private spectatePitch = -0.2;
  private lastSpectateDisplaySec = -1;
  private readonly bots: BotEntity[] = [];
  private readonly botGroup = new THREE.Group();
  private readonly tracers: TracerBeam[] = [];
  private geminiPollTimer = 1.6;
  private geminiInFlight = false;
  private aiBrainLabel = 'AI待機中';
  private killFeed: KillFeedEntry[] = [];
  private nextKillFeedId = 1;

  // Combat & Loadout state (non-building features!)
  private activeSlot: LoadoutSlot = 'build';
  private isAds = false;
  private isFireHeld = false;
  private fireCooldown = 0;
  private playerHp = 100;
  private playerShield = 50;
  private woodMats = 500;
  private shieldPotions = 3;
  private playerRespawnTimer = 0;
  private arAmmo = 30;
  private readonly maxArAmmo = 30;
  private sgAmmo = 6;
  private readonly maxSgAmmo = 6;
  private isReloading = false;
  private reloadTimer = 0;
  private kills = 0;
  private lastReportedHeading = -1;
  private adsBlend = 0;

  private readonly previewMeshes: Record<PieceType, { group: THREE.Group; fill: THREE.Mesh; edges: THREE.LineSegments }>;
  private readonly particles: Particle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  // Settings (persisted via localStorage)
  private settings: GameSettings = loadSettings();

  // Game & player state
  private gameState: GameState = 'title';
  private selectedPiece: PieceType = 'wall';
  private playerX = GRID_SIZE * 0.5;
  private playerY = 0;
  private playerZ = GRID_SIZE * 0.5;
  private playerVx = 0;
  private playerVy = 0;
  private playerVz = 0;
  private playerVisualYaw = 0;
  private isGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private lastBuildAnimTimer = 0;

  // Crouch & Slide state
  private isCrouching = false;
  private crouchToggled = false;
  private isSliding = false;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideDirX = 0;
  private slideDirZ = -1;
  private slideParticleTimer = 0;
  private currentShoulderUp: number = FIXED_TPS_CAMERA.height;

  // Turbo building state
  private isBuildHeld = false;
  private turboBuildCooldown = 0;
  private previewStatus: PreviewStatus = 'valid';

  // Mobile / Virtual touch input state
  private virtualMoveX = 0;
  private virtualMoveY = 0;

  // Camera state (FIXED authentic Fortnite over-the-shoulder framing matching reference images!)
  private camYaw = 0; // 0 looks toward -Z
  private camPitch: number = FIXED_TPS_CAMERA.pitch;
  private camCurrentPos = new THREE.Vector3(
    GRID_SIZE * 0.5 + FIXED_TPS_CAMERA.offsetRight,
    FIXED_TPS_CAMERA.height,
    GRID_SIZE * 0.5 + FIXED_TPS_CAMERA.distance,
  );
  private camCurrentLook = new THREE.Vector3(GRID_SIZE * 0.5 + FIXED_TPS_CAMERA.offsetRight, 1.45, -10.0);
  private lobbyPointerX = 0;
  private lobbyPointerY = 0;
  private lobbySpinYaw = 0;
  private isLobbyDragging = false;
  private lobbyDragLastX = 0;
  private pointerLocked = false;
  private ignoreMovementFrames = 0;
  private isDragLooking = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Edit mode state
  private editingPieceId: string | null = null;
  private editDraftMask: boolean[] | null = null;
  private isEditDragging = false;
  private editDragTargetValue = true;
  private lastDraggedPanelIdx = -1;
  private hoveredPieceId: string | null = null;
  private customModelName: string | null = null;

  // Transient HUD toast
  private toastMessage: string | null = null;
  private toastTimer = 0;

  // Input tracking
  private readonly keysPressed = new Set<string>();
  private frameId = 0;
  private lastFrameTime = 0;
  private elapsed = 0;
  private disposed = false;

  // FPS measurement
  private fpsAccumTime = 0;
  private fpsFrameCount = 0;

  // Bound event listeners
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onAuxClickBound: (e: MouseEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onPointerLockChangeBound: () => void;
  private readonly onResizeBound: () => void;
  private readonly onBlurBound: () => void;
  private readonly onVisibilityChangeBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;

  constructor(container: HTMLElement, callbacks: CreativeEngineCallbacks, initialState: GameState) {
    this.container = container;
    this.callbacks = callbacks;
    this.gameState = initialState;
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(container.clientWidth || window.innerWidth, 1);
    const height = Math.max(container.clientHeight || window.innerHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, width / height, 0.1, 460);

    const maxAniso = this.isSoftwareGl ? 1 : this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.island = buildIslandEnvironment(this.scene, this.renderer, this.textures, this.isSoftwareGl);

    // Character controller exposing playerModelGroup & loadCustomCharacterModel(url)
    this.character = createCharacterController();
    this.character.playerModelGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.scene.add(this.character.playerModelGroup);

    // Auto-load the bundled Sugar GLB character model (faces +Z in export, so rotate PI to face -Z forward)
    this.loadCustomCharacterModel('./src/assets/models/sugar_fortnite.glb', 'シュガー (Sugar)', Math.PI).catch(
      () => {
        // Fallback silently to the default procedural humanoid rig if asset fails to load
      },
    );

    // Ground contact shadow disc beneath player
    const shadowGeo = new THREE.CircleGeometry(0.68, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.set(this.playerX, 0.02, this.playerZ);
    this.scene.add(this.contactShadow);

    // Build system
    this.buildFactory = new BuildMeshFactory(this.textures);
    this.buildGroup.name = 'placedBuilds';
    this.scene.add(this.buildGroup);

    // 1v1 Arena Start Barrier Wall & Touch Pads
    this.oneVOneArena = createOneVOneArenaVisuals();
    this.scene.add(this.oneVOneArena.group);

    // Brawl / 1v1 bots group
    this.botGroup.name = 'brawlBots';
    this.scene.add(this.botGroup);

    this.previewMeshes = {
      wall: this.buildFactory.createPreviewMesh('wall'),
      floor: this.buildFactory.createPreviewMesh('floor'),
      stairs: this.buildFactory.createPreviewMesh('stairs'),
      roof: this.buildFactory.createPreviewMesh('roof'),
    };
    Object.values(this.previewMeshes).forEach((pm) => {
      pm.group.visible = false;
      this.scene.add(pm.group);
    });

    // Zero-GC pooled wood-chip particle ring buffer
    const pGeo = new THREE.BoxGeometry(0.14, 0.09, 0.14);
    const pMat = new THREE.MeshStandardMaterial({ color: 0xc98d52, roughness: 0.85, metalness: 0.0 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.45,
        scale: 1,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Place starter builds matching selected island mode and apply saved settings immediately
    this.applyVisualSettings();
    this.seedStarterBuilds();
    this.applyStateVisuals();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onAuxClickBound = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4 || e.button === 1) {
        e.preventDefault();
      }
    };
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);
    this.onResizeBound = this.handleResize.bind(this);
    this.onBlurBound = this.handleFocusLoss.bind(this);
    this.onVisibilityChangeBound = () => {
      if (document.hidden) this.handleFocusLoss();
    };
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost();
    };

    // Capture-phase keydown so browser shortcuts (Ctrl+W/R/F/G/S/D, F1-F12, Tab, Space, Arrows)
    // are suppressed during gameplay & keybind use!
    window.addEventListener('keydown', this.onKeyDownBound, true);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('auxclick', this.onAuxClickBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);

    this.emitHud();
    this.lastFrameTime = performance.now();
    this.startLoop();
  }

  private seedStarterBuilds(): void {
    const mode = this.settings.islandMode;
    this.oneVOneArena.setVisible(mode === 'onevone');
    if (mode === 'freebuild') {
      // Wide-open 80x80m clean practice grid with zero starter pieces
      return;
    }

    if (mode === 'onevone') {
      this.spawnOneVOneBot();
      this.oneVOneArena.setState({
        wallActive: this.oneVOneState.wallActive,
        playerReady: this.oneVOneState.playerReady,
        botReady: this.oneVOneState.botReady,
        elapsed: this.elapsed,
      });
      this.selectedPiece = 'stairs';
      this.activeSlot = 'build';
      this.aiBrainLabel = '1v1 対面AI';
      return;
    }

    if (mode === 'editcourse') {
      // Straight speed-edit practice lane ahead of spawn!
      const laneX = 2;
      const w1 = this.addPiece('wall', laneX, 0, -4, 0, false, true);
      if (w1) {
        w1.data.cutMask[4] = true;
        w1.data.cutMask[7] = true;
        this.buildFactory.syncRecordVisuals(w1, false, null, true);
      }
      this.addPiece('wall', laneX, 0, -8, 0, false, true);
      this.addPiece('roof', laneX, 0, -10, 0, false, true);
      this.addPiece('stairs', laneX, 0, -14, 0, false, true);
      this.addPiece('floor', laneX, WALL_HEIGHT, -18, 0, false, true);
      this.addPiece('wall', laneX, WALL_HEIGHT, -20, 0, false, true);
      const tri = this.addPiece('wall', laneX - 4, 0, -8, 0, false, true);
      if (tri) {
        tri.data.cutMask[5] = true;
        tri.data.cutMask[7] = true;
        tri.data.cutMask[8] = true;
        this.buildFactory.syncRecordVisuals(tri, false, null, true);
      }
      return;
    }

    if (mode === 'brawl') {
      // Public Free-For-All Brawl Arena: central high-ground tower, corner bunkers & cover ramps!
      // Central tower
      this.addPiece('stairs', 2, 0, -6, 0, false, true);
      this.addPiece('floor', 2, WALL_HEIGHT, -10, 0, false, true);
      this.addPiece('wall', 2, WALL_HEIGHT, -12, 0, false, true);
      this.addPiece('wall', 0, WALL_HEIGHT, -10, 1, false, true);
      this.addPiece('wall', 4, WALL_HEIGHT, -10, 1, false, true);
      this.addPiece('stairs', 2, WALL_HEIGHT, -14, 2, false, true);
      // Four tactical cover bunkers
      const bunkers: [number, number][] = [
        [-10, -10],
        [14, -10],
        [-10, 10],
        [14, 10],
      ];
      for (const [bx, bz] of bunkers) {
        this.addPiece('wall', bx, 0, bz - 2, 0, false, true);
        this.addPiece('wall', bx - 2, 0, bz, 1, false, true);
        this.addPiece('roof', bx, 0, bz, 0, false, true);
      }
      this.spawnBrawlBots();
      this.activeSlot = 'ar';
      this.aiBrainLabel = 'Gemini AI 戦術接続中...';
      return;
    }

    // Default 'creative' practice island vista
    this.addPiece('wall', 2, 0, -8, 0, false, true);
    const doorWall = this.addPiece('wall', -2, 0, -8, 0, false, true);
    if (doorWall) {
      doorWall.data.cutMask[4] = true;
      doorWall.data.cutMask[7] = true;
      this.buildFactory.syncRecordVisuals(doorWall, false, null, true);
    }
    this.addPiece('stairs', 6, 0, -10, 0, false, true);
    this.addPiece('floor', 6, WALL_HEIGHT, -14, 0, false, true);
    this.addPiece('wall', 6, WALL_HEIGHT, -16, 0, false, true);
    this.addPiece('roof', -6, 0, -10, 0, false, true);
    this.activeSlot = 'build';
  }

  private clearBotsAndTracers(): void {
    for (const bot of this.bots) {
      this.botGroup.remove(bot.group);
      disposeBotEntity(bot);
    }
    this.bots.length = 0;
    for (const t of this.tracers) {
      this.scene.remove(t.line);
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
    }
    this.tracers.length = 0;
  }

  private spawnBrawlBots(): void {
    this.clearBotsAndTracers();
    for (const def of BRAWL_BOT_DEFS) {
      const bot = createBotEntity(def);
      this.bots.push(bot);
      this.botGroup.add(bot.group);
    }
  }

  private spawnOneVOneBot(): void {
    this.clearBotsAndTracers();
    const bot = createBotEntity(ONEVONE_BOT_DEF);
    bot.x = ONEVONE_SPAWN.botX;
    bot.y = ONEVONE_SPAWN.botY;
    bot.z = ONEVONE_SPAWN.botZ;
    bot.yaw = ONEVONE_SPAWN.botYaw;
    bot.hp = 100;
    bot.shield = 50;
    bot.tactic = 'high_ground';
    bot.group.position.set(bot.x, bot.y, bot.z);
    bot.group.rotation.y = bot.yaw;
    this.bots.push(bot);
    this.botGroup.add(bot.group);
  }

  private getCollisionPieces(basePieces: BuildPieceData[]): BuildPieceData[] {
    if (this.settings.islandMode === 'onevone' && this.oneVOneState.wallActive) {
      return [...basePieces, this.startWallCollisionPiece];
    }
    return basePieces;
  }

  private getSpawnPosition(): { x: number; y: number; z: number; yaw: number } {
    if (this.settings.islandMode === 'onevone') {
      return {
        x: ONEVONE_SPAWN.playerX,
        y: ONEVONE_SPAWN.playerY,
        z: ONEVONE_SPAWN.playerZ,
        yaw: ONEVONE_SPAWN.playerYaw,
      };
    }
    return {
      x: GRID_SIZE * 0.5,
      y: 0,
      z: GRID_SIZE * 0.5,
      yaw: 0,
    };
  }

  private applyVisualSettings(): void {
    this.renderer.toneMappingExposure = this.settings.brightness;
    this.island.setTimeOfDay(this.settings.timeOfDay);
    this.island.setShadowQuality(this.settings.shadowQuality);
    this.character.setOutfitPreset(this.settings.outfitPreset);
    this.sound.muted = this.settings.muted;
    this.sound.masterVolume = this.settings.masterVolume / 100;
    this.sound.buildVolume = this.settings.buildVolume / 100;
    this.sound.editVolume = this.settings.editVolume / 100;
  }

  public updateSettings(next: GameSettings): void {
    const prevMode: IslandMode = this.settings.islandMode;
    this.settings = {
      ...next,
      keybinds: { ...next.keybinds },
    };
    this.applyVisualSettings();
    if (prevMode !== next.islandMode) {
      this.resetIsland();
    } else {
      this.emitHud();
    }
  }

  public rotateLobbyCharacter(deltaRad: number): void {
    this.lobbySpinYaw += deltaRad;
  }

  private showToast(message: string, duration = 1.8): void {
    this.toastMessage = message;
    this.toastTimer = duration;
    this.emitHud();
  }

  public resetIsland(preserveOneVOneScore = false): void {
    this.cancelEditMode();
    for (const rec of this.piecesById.values()) {
      this.buildGroup.remove(rec.group);
    }
    for (const col of this.collapsingPieces) {
      this.scene.remove(col.group);
    }
    this.collapsingPieces.length = 0;
    this.pendingCollapses.length = 0;
    this.pendingBotEdits.length = 0;
    this.pieceHp.clear();
    this.piecesById.clear();
    this.pieceKeys.clear();
    this.nextPieceId = 1;
    this.clearBotsAndTracers();

    if (!preserveOneVOneScore) {
      this.oneVOneState = createInitialOneVOneState();
      this.killFeed = [];
      this.kills = 0;
    }

    const sp = this.getSpawnPosition();
    this.playerX = sp.x;
    this.playerY = sp.y;
    this.playerZ = sp.z;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    this.playerVisualYaw = sp.yaw;
    this.camYaw = sp.yaw;
    this.camPitch = FIXED_TPS_CAMERA.pitch;
    this.isGrounded = true;
    this.isBuildHeld = false;
    this.isFireHeld = false;
    this.isAds = false;
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.isCrouching = false;
    this.crouchToggled = false;
    this.isSliding = false;
    this.playerHp = 100;
    this.playerShield = 50;
    this.woodMats = this.settings.islandMode === 'onevone' ? 999 : 500;
    this.shieldPotions = 3;
    this.playerRespawnTimer = 0;
    this.spectateBotId = null;
    this.lastSpectateDisplaySec = -1;
    this.character.playerModelGroup.visible = true;
    this.contactShadow.visible = true;
    this.arAmmo = this.maxArAmmo;
    this.sgAmmo = this.maxSgAmmo;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.geminiPollTimer = 1.4;
    this.geminiInFlight = false;
    this.aiBrainLabel =
      this.settings.islandMode === 'brawl'
        ? 'Gemini AI 戦術接続中...'
        : this.settings.islandMode === 'onevone'
          ? '1v1 対面AI'
          : 'AI待機中';

    this.seedStarterBuilds();
    this.sound.playEditReset();
    this.emitHud();
  }

  public setGameState(next: GameState): void {
    const prev = this.gameState;
    this.gameState = next;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }

    if (next !== 'playing') {
      this.keysPressed.clear();
      this.isEditDragging = false;
      this.isDragLooking = false;
      this.isBuildHeld = false;
      this.isFireHeld = false;
      this.isAds = false;
      this.cancelEditMode();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }

    if (next === 'playing' && prev !== 'playing') {
      this.sound.unlock();
      if (prev === 'title' || prev === 'loading') {
        const sp = this.getSpawnPosition();
        this.playerX = sp.x;
        this.playerY = sp.y;
        this.playerZ = sp.z;
        this.playerVx = 0;
        this.playerVy = 0;
        this.playerVz = 0;
        this.playerVisualYaw = sp.yaw;
        this.camYaw = sp.yaw;
        this.camPitch = FIXED_TPS_CAMERA.pitch;
        this.isGrounded = true;
        this.isCrouching = false;
        this.crouchToggled = false;
        this.isSliding = false;
        this.slideTimer = 0;
        this.currentShoulderUp = FIXED_TPS_CAMERA.height;
        // Fixed authentic Fortnite over-the-shoulder framing matching Reference Image 2
        this.camCurrentPos.set(
          this.playerX + FIXED_TPS_CAMERA.offsetRight,
          FIXED_TPS_CAMERA.height,
          this.playerZ + FIXED_TPS_CAMERA.distance,
        );
        this.camCurrentLook.set(
          this.playerX + FIXED_TPS_CAMERA.offsetRight,
          1.45,
          this.playerZ - 14,
        );
        if (this.settings.islandMode === 'brawl') {
          this.activeSlot = 'ar';
        } else if (this.settings.islandMode === 'onevone') {
          this.selectedPiece = 'stairs';
          this.activeSlot = 'build';
          this.woodMats = 999;
        }
      }
      this.keysPressed.clear();
      this.isBuildHeld = false;
      this.isFireHeld = false;
      this.virtualMoveX = 0;
      this.virtualMoveY = 0;
    }

    this.applyStateVisuals();
    this.emitHud();
  }

  public selectPiece(type: PieceType): void {
    if (this.editingPieceId) {
      this.cancelEditMode();
    }
    const changed = this.selectedPiece !== type || this.activeSlot !== 'build';
    this.selectedPiece = type;
    this.activeSlot = 'build';
    this.isAds = false;
    this.isFireHeld = false;
    // Reset turbo cooldown so switching pieces while holding LMB snaps right into placing!
    this.turboBuildCooldown = 0;
    if (changed) {
      this.sound.playSelectPiece();
    }
    if (this.gameState === 'playing' && this.isBuildHeld && !this.editingPieceId) {
      this.tryPlaceAtCurrentSlot();
    }
    this.emitHud();
  }

  // ---- Mobile / Touch Controls API ----

  public setVirtualMove(x: number, y: number): void {
    this.virtualMoveX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    this.virtualMoveY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  }

  public addTouchLookDelta(dxPx: number, dyPx: number): void {
    if (this.gameState !== 'playing') return;
    if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return;
    const mult = this.editingPieceId
      ? this.settings.editSensMultiplier
      : this.activeSlot === 'build'
        ? this.settings.buildSensMultiplier
        : 1.0;
    const { dYaw, dPitch } = computeCameraDeltaFromTouch(
      dxPx,
      dyPx,
      this.settings.sensX,
      this.settings.sensY,
      this.settings.invertY,
      mult,
    );
    if (this.playerRespawnTimer > 0) {
      this.spectateYaw += dYaw;
      this.spectatePitch = THREE.MathUtils.clamp(this.spectatePitch + dPitch, -0.75, 0.45);
      return;
    }
    this.camYaw += dYaw;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dPitch, -1.15, 1.05);
  }

  public setTouchFireHeld(held: boolean): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) {
      this.isFireHeld = false;
      this.isBuildHeld = false;
      return;
    }
    if (this.editingPieceId) {
      if (!held) {
        this.isEditDragging = false;
        this.lastDraggedPanelIdx = -1;
        if (this.settings.confirmEditOnRelease) {
          this.enterOrConfirmEditMode();
        }
      }
      return;
    }
    if (this.activeSlot !== 'build') {
      this.isFireHeld = held;
      if (held) {
        this.fireWeaponOrPickaxe();
      }
    } else {
      this.isBuildHeld = held;
      if (held) {
        this.turboBuildCooldown = TURBO_BUILD_INTERVAL;
        this.tryPlaceAtCurrentSlot();
      }
    }
  }

  public triggerTouchJump(): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) return;
    this.jumpBufferTimer = 0.14;
  }

  public toggleTouchCrouch(): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) return;
    if (!this.isSliding) {
      this.crouchToggled = !this.crouchToggled;
    }
    this.tryStartSlide();
    this.emitHud();
  }

  public setTouchAdsHeld(held: boolean): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) {
      this.isAds = false;
      return;
    }
    if ((this.activeSlot === 'ar' || this.activeSlot === 'shotgun') && !this.editingPieceId) {
      if (this.isAds !== held) {
        this.isAds = held;
        this.emitHud();
      }
    } else {
      this.isAds = false;
    }
  }

  public triggerTouchReload(): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) return;
    if (!this.editingPieceId && (this.activeSlot === 'ar' || this.activeSlot === 'shotgun')) {
      this.startReload();
    }
  }

  public triggerTouchEdit(): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) return;
    this.enterOrConfirmEditMode();
  }

  public triggerTouchEditReset(): void {
    if (this.gameState !== 'playing' || this.playerRespawnTimer > 0) return;
    this.resetEditOrTargetPiece();
  }

  public triggerTouchEditCancel(): void {
    if (this.editingPieceId) {
      this.cancelEditMode();
    }
  }

  public tapEditPanelAtClient(clientX: number, clientY: number, isStart: boolean): void {
    if (!this.editingPieceId || !this.editDraftMask) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const hit = this.findEditPanelHitAtClient(clientX - rect.left, clientY - rect.top, rect.width, rect.height);
    if (!hit) return;
    if (isStart) {
      const newVal = !this.editDraftMask[hit.panelIndex];
      this.editDraftMask = togglePanelMask(this.editDraftMask, hit.panelIndex);
      this.isEditDragging = true;
      this.editDragTargetValue = newVal;
      this.lastDraggedPanelIdx = hit.panelIndex;
      const rec = this.piecesById.get(this.editingPieceId);
      if (rec) {
        const check = validateEditPattern(rec.data.slot.type, this.editDraftMask);
        this.buildFactory.syncRecordVisuals(rec, true, this.editDraftMask, check.valid);
      }
      this.sound.playEditToggle(newVal);
      this.emitHud();
      return;
    }
    if (this.isEditDragging && hit.panelIndex !== this.lastDraggedPanelIdx) {
      this.lastDraggedPanelIdx = hit.panelIndex;
      if (this.editDraftMask[hit.panelIndex] !== this.editDragTargetValue) {
        this.editDraftMask = setPanelMaskValue(this.editDraftMask, hit.panelIndex, this.editDragTargetValue);
        const rec = this.piecesById.get(this.editingPieceId);
        if (rec) {
          const check = validateEditPattern(rec.data.slot.type, this.editDraftMask);
          this.buildFactory.syncRecordVisuals(rec, true, this.editDraftMask, check.valid);
        }
        this.sound.playEditToggle(this.editDragTargetValue);
        this.emitHud();
      }
    }
  }

  public finishTouchEditDrag(): void {
    if (!this.isEditDragging) return;
    this.isEditDragging = false;
    this.lastDraggedPanelIdx = -1;
    if (this.editingPieceId && this.settings.confirmEditOnRelease) {
      this.enterOrConfirmEditMode();
    }
  }

  public selectLoadoutSlot(slot: LoadoutSlot): void {
    if (slot === 'build') {
      this.selectPiece(this.selectedPiece);
      return;
    }
    if (this.editingPieceId) {
      this.cancelEditMode();
    }
    this.isBuildHeld = false;
    this.isFireHeld = false;
    if (slot !== 'ar' && slot !== 'shotgun') {
      this.isAds = false;
    }
    this.isReloading = false;
    this.reloadTimer = 0;
    const same = this.activeSlot === slot;
    this.activeSlot = slot;
    this.sound.playSelectPiece();
    // Instant intuitive drink if player presses shield slot while already selected
    if (slot === 'shield' && same && this.gameState === 'playing') {
      this.useShieldPotion();
    }
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.muted = !this.sound.muted;
    this.emitHud();
  }

  public triggerPlaySound(): void {
    this.sound.unlock();
    this.sound.playUiStart();
  }

  public async loadCustomCharacterModel(url: string, label?: string, yawOffset = 0): Promise<void> {
    await this.character.loadCustomCharacterModel(url, { yawOffset });
    if (this.disposed) return;
    this.customModelName = label || url;
    this.emitHud();
  }

  private applyStateVisuals(): void {
    const isLobby = this.gameState === 'title';
    this.island.lobbyPedestal.visible = isLobby;
    if (isLobby) {
      this.character.playerModelGroup.position.set(GRID_SIZE * 0.5, 0.25, GRID_SIZE * 0.5);
      this.character.playerModelGroup.rotation.y = Math.PI + 0.2 + this.lobbySpinYaw;
      this.contactShadow.position.set(GRID_SIZE * 0.5, 0.265, GRID_SIZE * 0.5);
      Object.values(this.previewMeshes).forEach((pm) => {
        pm.group.visible = false;
      });
    } else {
      this.character.playerModelGroup.position.set(this.playerX, this.playerY, this.playerZ);
      this.character.playerModelGroup.rotation.y = this.playerVisualYaw;
      this.contactShadow.position.set(this.playerX, this.playerY + 0.02, this.playerZ);
    }
  }

  private emitHud(): void {
    const editingRec = this.editingPieceId ? this.piecesById.get(this.editingPieceId) : null;
    const hoveredRec = this.hoveredPieceId ? this.piecesById.get(this.hoveredPieceId) : null;
    let editPatternLabel: string | null = null;
    let editPatternValid = true;
    if (editingRec && this.editDraftMask) {
      const check = validateEditPattern(editingRec.data.slot.type, this.editDraftMask);
      editPatternValid = check.valid;
      editPatternLabel = check.label;
    }

    const isWeapon = this.activeSlot === 'ar' || this.activeSlot === 'shotgun';
    const currentAmmo = this.activeSlot === 'shotgun' ? this.sgAmmo : this.arAmmo;
    const currentMaxAmmo = this.activeSlot === 'shotgun' ? this.maxSgAmmo : this.maxArAmmo;
    const aliveBots = this.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    const spectateBot =
      (this.spectateBotId ? this.bots.find((b) => b.id === this.spectateBotId) : undefined) ??
      this.bots.find((b) => b.alive) ??
      this.bots[0];
    const isSpectating = this.playerRespawnTimer > 0;

    this.callbacks.onHudChange({
      gameState: this.gameState,
      selectedPiece: this.selectedPiece,
      activeSlot: this.activeSlot,
      isEditing: Boolean(editingRec),
      editingPieceType: editingRec ? editingRec.data.slot.type : null,
      editingSelectedCount: this.editDraftMask ? countCutPanels(this.editDraftMask) : 0,
      editPatternLabel,
      editPatternValid,
      canEditTarget: Boolean(hoveredRec),
      targetIsEdited: hoveredRec ? isPieceEdited(hoveredRec.data.cutMask) : false,
      previewStatus: this.previewStatus,
      placedCount: this.piecesById.size,
      pointerLocked: this.pointerLocked,
      customModelName: this.customModelName,
      muted: this.sound.muted,
      toastMessage: this.toastMessage,
      isCrouching: this.isCrouching,
      isSliding: this.isSliding,
      islandMode: this.settings.islandMode,
      weaponMode: isWeapon,
      isAds: this.isAds,
      playerHp: Math.max(0, Math.round(this.playerHp)),
      playerShield: Math.max(0, Math.round(this.playerShield)),
      woodMats: Math.max(0, Math.round(this.woodMats)),
      shieldPotions: this.shieldPotions,
      ammo: currentAmmo,
      maxAmmo: currentMaxAmmo,
      isReloading: this.isReloading,
      kills: this.kills,
      aliveBots,
      totalBots: this.bots.length,
      aiBrainLabel: this.aiBrainLabel,
      killFeed: this.killFeed,
      oneVOnePhase: this.oneVOneState.phase,
      oneVOneRound: this.oneVOneState.round,
      oneVOnePlayerScore: this.oneVOneState.playerScore,
      oneVOneBotScore: this.oneVOneState.botScore,
      oneVOnePlayerReady: this.oneVOneState.playerReady,
      oneVOneBotReady: this.oneVOneState.botReady,
      oneVOneBotName: this.bots[0]?.name ?? 'ハヤテ',
      isSpectating,
      spectateRemaining: isSpectating ? formatSpectateSeconds(this.playerRespawnTimer) : 0,
      spectateTargetName: spectateBot?.name ?? 'ボット',
      spectateTargetHp: Math.max(0, Math.round(spectateBot?.hp ?? 0)),
      spectateTargetShield: Math.max(0, Math.round(spectateBot?.shield ?? 0)),
    });
  }

  private getAllPiecesData(): BuildPieceData[] {
    const list: BuildPieceData[] = [];
    for (const rec of this.piecesById.values()) {
      list.push(rec.data);
    }
    return list;
  }

  private addPiece(
    type: PieceType,
    x: number,
    y: number,
    z: number,
    dir: FacingDir,
    withFx = true,
    skipSupportCheck = false,
    isBotBuild = false,
  ): BuildPieceMeshRecord | null {
    const key = buildSlotKey(type, x, y, z, dir);
    if (this.pieceKeys.has(key)) return null;

    const slot = { type, x, y, z, dir, key };
    if (!skipSupportCheck && !isSlotSupported(slot, this.getAllPiecesData())) {
      return null;
    }

    const { rows, cols } = getEditGridDims(type);
    const id = `p${this.nextPieceId++}`;
    const data: BuildPieceData = {
      id,
      slot,
      rows,
      cols,
      cutMask: createDefaultCutMask(type),
    };

    const record = this.buildFactory.createPieceRecord(data);
    record.spawnAnim = withFx ? 0 : 1;
    this.piecesById.set(id, record);
    this.pieceKeys.add(key);
    this.pieceHp.set(id, 150);
    this.buildGroup.add(record.group);
    // Sync matrixWorld immediately so same-frame gun raycasts see the real wall position (not 0,0,0)!
    record.group.updateMatrixWorld(true);

    if (withFx) {
      const dist = Math.hypot(x - this.playerX, z - this.playerZ);
      if (!isBotBuild || dist < 32) {
        this.sound.playBuildPlace(type);
      }
      if (!isBotBuild) {
        this.lastBuildAnimTimer = 0.22;
      }
      this.spawnBurst(x, y + (type === 'wall' ? WALL_HEIGHT * 0.5 : 0.45), z, isBotBuild ? 6 : 10);
      this.emitHud();
    }
    return record;
  }

  private tryPlaceAtCurrentSlot(): boolean {
    if (this.settings.islandMode === 'onevone' && this.oneVOneState.phase === 'waiting_wall') {
      this.showToast('両方が壁に張り付くとスタートします', 1.4);
      return false;
    }
    this.camera.getWorldDirection(_v1);
    const slot = computeBuildSlot(
      this.selectedPiece,
      this.playerX,
      this.playerY,
      this.playerZ,
      _v1.x,
      _v1.y,
      _v1.z,
    );
    const rec = this.addPiece(slot.type, slot.x, slot.y, slot.z, slot.dir, true, false);
    return rec !== null;
  }

  private removePiece(id: string, checkCollapse = true, withFx = true): void {
    const rec = this.piecesById.get(id);
    if (!rec) return;
    const origin = {
      x: rec.data.slot.x,
      y: rec.data.slot.y,
      z: rec.data.slot.z,
    };
    if (this.editingPieceId === id) {
      this.editingPieceId = null;
      this.editDraftMask = null;
    }
    this.buildGroup.remove(rec.group);
    this.pieceKeys.delete(rec.data.slot.key);
    this.pieceHp.delete(id);
    this.piecesById.delete(id);

    if (withFx) {
      this.spawnBurst(
        rec.data.slot.x,
        rec.data.slot.y + (rec.data.slot.type === 'wall' ? WALL_HEIGHT * 0.5 : 0.6),
        rec.data.slot.z,
        14,
      );
    }

    if (checkCollapse) {
      this.collapseUnsupportedPieces(origin);
    }
    this.emitHud();
  }

  /**
   * Computes ground-connected component via BFS ONLY when a piece is edited or broken.
   * Detached floating pieces ripple outward in progressive waves from the break origin!
   */
  private collapseUnsupportedPieces(origin?: { x: number; y: number; z: number }): void {
    const allPieces = this.getAllPiecesData();
    const groundedIds = computeGroundedPieceIds(allPieces);
    const detached: BuildPieceData[] = [];

    const queuedSet = new Set(this.pendingCollapses.map((c) => c.id));
    for (const rec of this.piecesById.values()) {
      if (!groundedIds.has(rec.data.id) && !queuedSet.has(rec.data.id)) {
        detached.push(rec.data);
      }
    }
    if (detached.length === 0) return;

    const waveSteps = computeCollapseWaveSteps(detached, origin);
    for (const p of detached) {
      const step = waveSteps.get(p.id) ?? 0;
      this.pendingCollapses.push({ id: p.id, delay: step * 0.14 });
    }
    this.pendingCollapses.sort((a, b) => a.delay - b.delay);

    this.showToast(`接地切れにより ${detached.length} 個の建築が段階崩壊中...`, 2.0);
  }

  private executeCollapsePiece(id: string): void {
    const rec = this.piecesById.get(id);
    if (!rec) return;
    this.piecesById.delete(id);
    this.pieceKeys.delete(rec.data.slot.key);
    this.pieceHp.delete(id);
    this.buildGroup.remove(rec.group);

    rec.group.scale.set(1, 1, 1);
    this.scene.add(rec.group);
    this.collapsingPieces.push({
      group: rec.group,
      velY: 1.4 + Math.random() * 1.6,
      rotVelX: (Math.random() - 0.5) * 2.1,
      rotVelZ: (Math.random() - 0.5) * 2.1,
      life: 0,
      maxLife: 0.58 + Math.random() * 0.16,
    });

    this.spawnBurst(
      rec.data.slot.x,
      rec.data.slot.y + (rec.data.slot.type === 'wall' ? WALL_HEIGHT * 0.5 : 0.6),
      rec.data.slot.z,
      12,
    );
    this.sound.playCollapse();
    this.emitHud();
  }

  private updatePendingCollapses(dt: number): void {
    if (this.pendingCollapses.length === 0) return;
    for (let i = this.pendingCollapses.length - 1; i >= 0; i--) {
      this.pendingCollapses[i].delay -= dt;
      if (this.pendingCollapses[i].delay <= 0) {
        const entry = this.pendingCollapses.splice(i, 1)[0];
        this.executeCollapsePiece(entry.id);
      }
    }
  }

  private updatePendingBotEdits(dt: number): void {
    if (this.pendingBotEdits.length === 0) return;
    for (let i = this.pendingBotEdits.length - 1; i >= 0; i--) {
      const entry = this.pendingBotEdits[i];
      entry.delay -= dt;
      if (entry.delay <= 0) {
        this.pendingBotEdits.splice(i, 1);
        if (entry.pieceId === this.editingPieceId) continue;
        const rec = this.piecesById.get(entry.pieceId);
        if (!rec) continue;
        rec.data.cutMask = entry.mask;
        this.buildFactory.syncRecordVisuals(rec, false, null, true);
        if (Math.hypot(rec.data.slot.x - this.playerX, rec.data.slot.z - this.playerZ) < 30) {
          this.sound.playEditConfirm();
        }
        this.spawnBurst(
          rec.data.slot.x,
          rec.data.slot.y + (rec.data.slot.type === 'wall' ? WALL_HEIGHT * 0.5 : 0.6),
          rec.data.slot.z,
          8,
        );
        this.collapseUnsupportedPieces({
          x: rec.data.slot.x,
          y: rec.data.slot.y,
          z: rec.data.slot.z,
        });
      }
    }
  }

  private pushKillFeed(text: string, isPlayerInvolved: boolean): void {
    this.killFeed = [
      { id: this.nextKillFeedId++, text, isPlayerInvolved },
      ...this.killFeed.slice(0, 3),
    ];
    this.emitHud();
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, colorHex = 0xfff3a8): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0, maxLife: 0.095 });
  }

  private updateTracers(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.line.material as THREE.LineBasicMaterial).opacity = 1 - t.life / t.maxLife;
      }
    }
  }

  private damageBuildPiece(pieceId: string, damage: number, hitPos?: THREE.Vector3): void {
    const rec = this.piecesById.get(pieceId);
    if (!rec) return;
    const nextHp = (this.pieceHp.get(pieceId) ?? 150) - damage;
    if (hitPos) {
      this.spawnBurst(hitPos.x, hitPos.y, hitPos.z, 6);
    }
    if (nextHp <= 0) {
      this.sound.playCollapse();
      this.removePiece(pieceId, true, true);
    } else {
      this.pieceHp.set(pieceId, nextHp);
      // Slight shake/pulse visual cue matching progressive piece damage
      rec.spawnAnim = 0.72;
    }
  }

  private damageBot(bot: BotEntity, damage: number, attackerId: string): void {
    if (!bot.alive) return;
    bot.lastDamageTimer = 2.0;
    let rem = damage;
    if (bot.shield > 0) {
      const absorbed = Math.min(bot.shield, rem);
      bot.shield -= absorbed;
      rem -= absorbed;
    }
    bot.hp = Math.max(0, bot.hp - rem);
    bot.dirtyLabel = true;
    this.spawnBurst(bot.x, bot.y + 1.2, bot.z, 5);

    if (attackerId === 'player') {
      this.sound.playHit(bot.shield <= 0);
    }

    if (bot.hp <= 0) {
      bot.alive = false;
      bot.respawnTimer = 3.0;
      bot.group.visible = false;
      if (attackerId === 'player') {
        this.kills++;
        this.sound.playElim();
        if (this.settings.islandMode === 'onevone') {
          this.oneVOneState = triggerBotDeathRoundWin(this.oneVOneState);
          this.pushKillFeed(
            `ROUND ${this.oneVOneState.round} 勝利！ ${this.settings.playerName} が ${bot.name} を撃破！`,
            true,
          );
          this.showToast(`WIN! ラウンド ${this.oneVOneState.round} 勝利（まもなく次ラウンド）`, 2.4);
        } else {
          this.pushKillFeed(`${this.settings.playerName} が ${bot.name} を撃破！`, true);
          this.showToast(`ELIMINATED: ${bot.name} (+1)`, 1.5);
        }
      } else {
        const attacker = this.bots.find((b) => b.id === attackerId);
        this.pushKillFeed(`${attacker?.name ?? 'ボット'} が ${bot.name} を撃破`, false);
      }
      this.emitHud();
    }
  }

  private damagePlayer(damage: number, attackerName: string, attackerBotId?: string): void {
    if (this.playerRespawnTimer > 0) return;
    if (this.settings.islandMode === 'onevone' && this.oneVOneState.phase === 'waiting_wall') return;
    let rem = damage;
    if (this.playerShield > 0) {
      const absorbed = Math.min(this.playerShield, rem);
      this.playerShield -= absorbed;
      rem -= absorbed;
    }
    this.playerHp = Math.max(0, this.playerHp - rem);
    if (this.playerHp <= 0) {
      this.cancelEditMode();
      this.isBuildHeld = false;
      this.isFireHeld = false;
      this.isAds = false;
      this.playerRespawnTimer = SPECTATE_DURATION;
      this.lastSpectateDisplaySec = Math.ceil(SPECTATE_DURATION);
      const killer =
        (attackerBotId ? this.bots.find((b) => b.id === attackerBotId) : undefined) ??
        this.bots.find((b) => b.alive) ??
        this.bots[0];
      this.spectateBotId = killer?.id ?? null;
      this.spectateYaw = (killer?.yaw ?? 0) + 0.35;
      this.spectatePitch = -0.2;
      this.character.playerModelGroup.visible = false;
      this.contactShadow.visible = false;
      this.spawnBurst(this.playerX, this.playerY + 1.0, this.playerZ, 22);
      Object.values(this.previewMeshes).forEach((pm) => {
        pm.group.visible = false;
      });

      if (this.settings.islandMode === 'onevone') {
        this.oneVOneState = triggerPlayerDeathSpectate(this.oneVOneState);
        this.pushKillFeed(`${attackerName} に撃破された — 10秒間観戦中`, true);
        this.showToast(`${attackerName} に敗北 — 10秒間観戦モード`, 2.2);
      } else {
        this.pushKillFeed(`${attackerName} に倒された — 10秒間観戦中`, true);
        this.showToast(`${attackerName} に撃破されました。10秒間観戦モード`, 2.2);
      }
    }
    this.emitHud();
  }

  private startReload(): void {
    if (this.isReloading) return;
    const isSg = this.activeSlot === 'shotgun';
    const cur = isSg ? this.sgAmmo : this.arAmmo;
    const max = isSg ? this.maxSgAmmo : this.maxArAmmo;
    if (cur >= max) return;
    this.isReloading = true;
    this.reloadTimer = isSg ? 1.5 : 1.15;
    this.sound.playEditReset();
    this.emitHud();
  }

  private useShieldPotion(): void {
    if (this.shieldPotions <= 0 || this.playerShield >= 100 || this.fireCooldown > 0) return;
    this.shieldPotions--;
    this.playerShield = Math.min(100, this.playerShield + 25);
    this.fireCooldown = 0.7;
    this.sound.playShieldDrink();
    this.showToast('ミニシールド使用 (+25 シールド)', 1.2);
    this.emitHud();
  }

  private fireWeaponOrPickaxe(): void {
    if (this.fireCooldown > 0 || this.isReloading || this.playerRespawnTimer > 0) return;
    if (this.settings.islandMode === 'onevone' && this.oneVOneState.phase === 'waiting_wall') {
      this.showToast('両方が壁に張り付くとスタートします', 1.4);
      return;
    }

    if (this.activeSlot === 'shield') {
      this.useShieldPotion();
      return;
    }

    const solidOnlyTargets: THREE.Object3D[] = this.getSolidRaycastTargets();
    const targets: THREE.Object3D[] = [...solidOnlyTargets];
    for (const bot of this.bots) {
      if (bot.alive) targets.push(bot.hitBoxMesh);
    }

    this.raycaster.near = 0;
    const origin = this.camera.position.clone();
    const eyeY = this.playerY + (this.isCrouching ? 1.05 : 1.38);
    const muzzleCenter = new THREE.Vector3(this.playerX, eyeY, this.playerZ);
    const muzzle = new THREE.Vector3(
      this.playerX + Math.cos(this.camYaw) * 0.25,
      eyeY,
      this.playerZ - Math.sin(this.camYaw) * 0.25,
    );

    const resolveBlockedShot = (
      shotOrigin: THREE.Vector3,
      shotDir: THREE.Vector3,
      maxRange: number,
    ): { end: THREE.Vector3; hit?: THREE.Intersection } => {
      this.raycaster.near = 0;
      this.raycaster.set(shotOrigin, shotDir);
      this.raycaster.far = maxRange;
      const hits = this.raycaster.intersectObjects(targets, false);
      let finalEnd = hits.length > 0 ? hits[0].point : shotOrigin.clone().addScaledVector(shotDir, maxRange - 4);
      let finalHit = hits.length > 0 ? hits[0] : undefined;

      // Double-check from player's body center to finalEnd so an over-the-shoulder camera can never shoot through a wall directly in front of the player!
      const toEnd = finalEnd.clone().sub(muzzleCenter);
      const segDist = toEnd.length();
      if (segDist > 0.05) {
        toEnd.divideScalar(segDist);
        this.raycaster.set(muzzleCenter, toEnd);
        this.raycaster.far = segDist;
        const bodyWallHits = this.raycaster.intersectObjects(solidOnlyTargets, false);
        if (bodyWallHits.length > 0 && bodyWallHits[0].distance < segDist - 0.02) {
          finalEnd = bodyWallHits[0].point;
          finalHit = bodyWallHits[0];
        }
      }
      return { end: finalEnd, hit: finalHit };
    };

    if (this.activeSlot === 'pickaxe') {
      this.fireCooldown = 0.36;
      this.lastBuildAnimTimer = 0.22;
      this.sound.playPickaxe();
      this.raycaster.setFromCamera(_ndcCenter, this.camera);
      this.raycaster.far = 5.6;
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const ud = hit.object.userData as { isBotHitbox?: boolean; botId?: string; pieceId?: string };
        if (ud.isBotHitbox && ud.botId) {
          const bot = this.bots.find((b) => b.id === ud.botId);
          if (bot) this.damageBot(bot, 45, 'player');
        } else if (ud.pieceId) {
          this.woodMats += 25;
          this.damageBuildPiece(ud.pieceId, 50, hit.point);
          this.emitHud();
        }
      }
      return;
    }

    if (this.activeSlot === 'shotgun') {
      if (this.sgAmmo <= 0) {
        this.startReload();
        return;
      }
      this.sgAmmo--;
      this.fireCooldown = 0.65;
      this.sound.playShoot(true);
      this.camera.getWorldDirection(_v1);
      for (let i = 0; i < 5; i++) {
        const spread = this.isAds ? 0.025 : 0.055;
        const dir = _v1
          .clone()
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * spread,
              (Math.random() - 0.5) * spread,
              (Math.random() - 0.5) * spread,
            ),
          )
          .normalize();
        const { end, hit } = resolveBlockedShot(origin, dir, 28);
        this.spawnTracer(muzzle, end, 0xffd166);
        if (hit) {
          const ud = hit.object.userData as { isBotHitbox?: boolean; botId?: string; pieceId?: string };
          if (ud.isBotHitbox && ud.botId) {
            const bot = this.bots.find((b) => b.id === ud.botId);
            if (bot) this.damageBot(bot, 18, 'player');
          } else if (ud.pieceId) {
            this.damageBuildPiece(ud.pieceId, 16, hit.point);
          }
        }
      }
      if (this.sgAmmo === 0) this.startReload();
      this.emitHud();
      return;
    }

    // Assault rifle ('ar')
    if (this.arAmmo <= 0) {
      this.startReload();
      return;
    }
    this.arAmmo--;
    this.fireCooldown = 0.115;
    this.sound.playShoot(false);
    this.camera.getWorldDirection(_v1);
    const spread = this.isAds ? 0.005 : 0.022;
    const dir = _v1
      .clone()
      .add(
        new THREE.Vector3(
          (Math.random() - 0.5) * spread,
          (Math.random() - 0.5) * spread,
          (Math.random() - 0.5) * spread,
        ),
      )
      .normalize();
    const { end, hit } = resolveBlockedShot(origin, dir, 85);
    this.spawnTracer(muzzle, end, 0xfff3a8);
    if (hit) {
      const ud = hit.object.userData as { isBotHitbox?: boolean; botId?: string; pieceId?: string };
      if (ud.isBotHitbox && ud.botId) {
        const bot = this.bots.find((b) => b.id === ud.botId);
        if (bot) this.damageBot(bot, 28, 'player');
      } else if (ud.pieceId) {
        this.damageBuildPiece(ud.pieceId, 34, hit.point);
      }
    }
    if (this.arAmmo === 0) this.startReload();
    this.emitHud();
  }

  private async pollGeminiBotStrategy(): Promise<void> {
    if (this.geminiInFlight || this.settings.islandMode !== 'brawl' || this.bots.length === 0) return;
    this.geminiInFlight = true;
    try {
      const payload = {
        player: {
          x: Number(this.playerX.toFixed(1)),
          y: Number(this.playerY.toFixed(1)),
          z: Number(this.playerZ.toFixed(1)),
          hp: Math.round(this.playerHp),
          shield: Math.round(this.playerShield),
        },
        bots: this.bots.map((b) => ({
          id: b.id,
          name: b.name,
          x: Number(b.x.toFixed(1)),
          y: Number(b.y.toFixed(1)),
          z: Number(b.z.toFixed(1)),
          hp: Math.round(b.hp),
          shield: Math.round(b.shield),
          alive: b.alive,
        })),
        buildCount: this.piecesById.size,
      };
      const res = await fetch('/api/bot-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 503) {
        this.applyLocalTacticalFallback();
        this.geminiPollTimer = 30.0;
        if (this.aiBrainLabel !== 'スマートAI戦術（自動）') {
          this.aiBrainLabel = 'スマートAI戦術（自動）';
          this.emitHud();
        }
        return;
      }
      if (!res.ok) {
        this.applyLocalTacticalFallback();
        this.geminiPollTimer = 35.0;
        if (this.aiBrainLabel !== 'スマートAI戦術（自動）') {
          this.aiBrainLabel = 'スマートAI戦術（自動）';
          this.emitHud();
        }
        return;
      }
      const data = (await res.json()) as { orders?: BotOrder[] };
      if (Array.isArray(data.orders)) {
        const validTactics: BotTacticType[] = [
          'push',
          'flank_left',
          'flank_right',
          'build_cover',
          'retreat',
          'high_ground',
        ];
        for (const order of data.orders) {
          const bot = this.bots.find((b) => b.id === order.botId);
          if (!bot) continue;
          if (validTactics.includes(order.tactic)) bot.tactic = order.tactic;
          if (typeof order.targetId === 'string') bot.targetId = order.targetId;
          if (typeof order.callout === 'string') {
            bot.callout = order.callout.slice(0, 14);
            bot.dirtyLabel = true;
          }
        }
        if (this.aiBrainLabel !== 'Gemini AI 戦術稼働中') {
          this.aiBrainLabel = 'Gemini AI 戦術稼働中';
          this.emitHud();
        }
      }
    } catch {
      this.applyLocalTacticalFallback();
      this.geminiPollTimer = 25.0;
      if (this.aiBrainLabel !== 'スマートAI戦術（自動）') {
        this.aiBrainLabel = 'スマートAI戦術（自動）';
        this.emitHud();
      }
    } finally {
      this.geminiInFlight = false;
    }
  }

  private applyLocalTacticalFallback(): void {
    const alive = this.bots.filter((b) => b.alive);
    alive.forEach((bot, idx) => {
      const total = bot.hp + bot.shield;
      const behindHeight = bot.y + 1.2 < this.playerY;
      if (total < 50) {
        bot.tactic = 'retreat';
        bot.targetId = 'player';
      } else if (total < 82) {
        bot.tactic = 'build_cover';
        bot.targetId = 'player';
      } else if (behindHeight) {
        bot.tactic = 'high_ground';
        bot.targetId = 'player';
      } else {
        const cycle: BotTacticType[] = ['push', 'flank_left', 'high_ground', 'flank_right'];
        bot.tactic = cycle[idx % cycle.length];
        bot.targetId = idx === 3 && alive.length > 2 ? alive[0].id : 'player';
      }
    });
  }

  private spawnBurst(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      p.active = true;
      p.pos.set(x + (Math.random() - 0.5) * 2.2, y + (Math.random() - 0.5) * 1.2, z + (Math.random() - 0.5) * 2.2);
      p.vel.set((Math.random() - 0.5) * 5.2, 2.0 + Math.random() * 4.0, (Math.random() - 0.5) * 5.2);
      p.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      p.rotVel.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.28;
      p.scale = 0.7 + Math.random() * 0.9;
    }
  }

  private getSolidRaycastTargets(): THREE.Object3D[] {
    this.buildGroup.updateMatrixWorld(true);
    const targets: THREE.Object3D[] = [];
    if (this.settings.islandMode === 'onevone' && this.oneVOneState.wallActive) {
      this.oneVOneArena.barrierHitMesh.updateMatrixWorld(true);
      targets.push(this.oneVOneArena.barrierHitMesh);
    }
    for (const rec of this.piecesById.values()) {
      const isEditingThis =
        rec.data.id === this.editingPieceId ||
        this.pendingBotEdits.some((e) => e.pieceId === rec.data.id);

      // Roofs were previously omitted — always include solid roofs so bullets can't pass through cones!
      if (rec.roofMesh && (rec.roofMesh.visible || isEditingThis)) {
        targets.push(rec.roofMesh);
      }

      if (rec.customWallMesh && rec.customWallMesh.visible) {
        targets.push(rec.customWallMesh);
        continue;
      }

      for (let i = 0; i < rec.solidPanels.length; i++) {
        const m = rec.solidPanels[i];
        // While a piece is in translucent blue edit preview, its committed solid panels MUST still block bullets!
        if (m.visible || (isEditingThis && !rec.data.cutMask[i])) {
          targets.push(m);
        }
      }
    }
    return targets;
  }

  private findTargetPieceId(): string | null {
    this.raycaster.setFromCamera(_ndcCenter, this.camera);
    this.raycaster.far = EDIT_REACH;
    const hits = this.raycaster.intersectObjects(this.getSolidRaycastTargets(), false);
    if (hits.length > 0) {
      return (hits[0].object.userData as { pieceId?: string }).pieceId ?? null;
    }
    return null;
  }

  private findEditPanelHit(): { pieceId: string; panelIndex: number } | null {
    if (!this.editingPieceId) return null;
    const rec = this.piecesById.get(this.editingPieceId);
    if (!rec) return null;
    this.raycaster.setFromCamera(_ndcCenter, this.camera);
    this.raycaster.far = EDIT_REACH + 2;
    const hits = this.raycaster.intersectObjects(rec.editPanels, false);
    if (hits.length > 0) {
      const ud = hits[0].object.userData as { pieceId: string; panelIndex: number };
      return { pieceId: ud.pieceId, panelIndex: ud.panelIndex };
    }
    return null;
  }

  private enterOrConfirmEditMode(): void {
    if (this.editingPieceId) {
      const rec = this.piecesById.get(this.editingPieceId);
      if (rec && this.editDraftMask) {
        const validation = validateEditPattern(rec.data.slot.type, this.editDraftMask);
        if (!validation.valid) {
          // Invalid floating or empty edit pattern -> cancel and restore original shape!
          this.buildFactory.syncRecordVisuals(rec, false, null, true);
          this.sound.playEditInvalid();
          this.showToast('無効な編集パターンのためキャンセルしました', 1.9);
        } else {
          // Valid pattern -> commit mask immediately so collision updates right away!
          rec.data.cutMask = this.editDraftMask.slice();
          this.buildFactory.syncRecordVisuals(rec, false, null, true);
          this.spawnBurst(rec.data.slot.x, rec.data.slot.y + 1.4, rec.data.slot.z, 12);
          this.sound.playEditConfirm();
          // Re-check structural support after editing (ripple outward from edited piece!)
          this.collapseUnsupportedPieces({
            x: rec.data.slot.x,
            y: rec.data.slot.y,
            z: rec.data.slot.z,
          });
        }
      }
      this.editingPieceId = null;
      this.editDraftMask = null;
      this.isEditDragging = false;
      this.lastDraggedPanelIdx = -1;
      if (this.settings.resetBuildingChoice) {
        this.selectedPiece = 'wall';
      }
      this.emitHud();
      return;
    }

    // Try to enter Edit Mode on the piece under the crosshair
    const targetId = this.findTargetPieceId() || this.findFallbackNearestFrontPieceId();
    if (!targetId) return;
    const rec = this.piecesById.get(targetId);
    if (!rec) return;

    this.isBuildHeld = false;
    this.editingPieceId = targetId;
    this.editDraftMask = rec.data.cutMask.slice();
    this.isEditDragging = false;
    this.lastDraggedPanelIdx = -1;
    const check = validateEditPattern(rec.data.slot.type, this.editDraftMask);
    this.buildFactory.syncRecordVisuals(rec, true, this.editDraftMask, check.valid);
    this.sound.playEditEnter();
    this.emitHud();
  }

  /** If crosshair misses a doorway hole on an already-edited piece, allow aiming near its center. */
  private findFallbackNearestFrontPieceId(): string | null {
    this.camera.getWorldDirection(_v1);
    let bestId: string | null = null;
    let bestScore = Infinity;
    for (const rec of this.piecesById.values()) {
      const cx = rec.data.slot.x;
      const cy = rec.data.slot.y + (rec.data.slot.type === 'wall' ? WALL_HEIGHT * 0.5 : 0.6);
      const cz = rec.data.slot.z;
      _v2.set(cx - this.camera.position.x, cy - this.camera.position.y, cz - this.camera.position.z);
      const dist = _v2.length();
      if (dist > 10 || dist < 0.5) continue;
      _v2.divideScalar(dist);
      const dot = _v1.dot(_v2);
      if (dot > 0.88) {
        const score = dist * (1.2 - dot);
        if (score < bestScore) {
          bestScore = score;
          bestId = rec.data.id;
        }
      }
    }
    return bestId;
  }

  private cancelEditMode(): void {
    if (!this.editingPieceId) return;
    const rec = this.piecesById.get(this.editingPieceId);
    if (rec) {
      this.buildFactory.syncRecordVisuals(rec, false, null, true);
    }
    this.editingPieceId = null;
    this.editDraftMask = null;
    this.isEditDragging = false;
    this.lastDraggedPanelIdx = -1;
    this.emitHud();
  }

  private resetEditOrTargetPiece(): void {
    if (this.editingPieceId && this.editDraftMask) {
      const rec = this.piecesById.get(this.editingPieceId);
      if (rec) {
        const freshMask = resetCutMask(rec.data.slot.type);
        if (this.settings.confirmEditOnRelease) {
          // Instant auto-confirm reset (matches modern Fortnite competitive reset!)
          rec.data.cutMask = freshMask;
          this.buildFactory.syncRecordVisuals(rec, false, null, true);
          this.editingPieceId = null;
          this.editDraftMask = null;
          this.isEditDragging = false;
          this.lastDraggedPanelIdx = -1;
          if (this.settings.resetBuildingChoice) {
            this.selectedPiece = 'wall';
          }
          this.spawnBurst(rec.data.slot.x, rec.data.slot.y + 1.4, rec.data.slot.z, 8);
          this.sound.playEditReset();
          this.collapseUnsupportedPieces({
            x: rec.data.slot.x,
            y: rec.data.slot.y,
            z: rec.data.slot.z,
          });
          this.emitHud();
        } else {
          this.editDraftMask = freshMask;
          this.buildFactory.syncRecordVisuals(rec, true, this.editDraftMask, true);
          this.sound.playEditReset();
          this.emitHud();
        }
      }
      return;
    }

    const targetId = this.findTargetPieceId() || this.findFallbackNearestFrontPieceId();
    if (!targetId) return;
    const rec = this.piecesById.get(targetId);
    if (rec && isPieceEdited(rec.data.cutMask)) {
      rec.data.cutMask = resetCutMask(rec.data.slot.type);
      this.buildFactory.syncRecordVisuals(rec, false, null, true);
      this.spawnBurst(rec.data.slot.x, rec.data.slot.y + 1.4, rec.data.slot.z, 8);
      this.sound.playEditReset();
      this.collapseUnsupportedPieces();
      this.emitHud();
    }
  }

  private triggerActionCode(code: string): void {
    if (!code) return;
    const kb = this.settings.keybinds;

    // Pause / Cancel Edit (Escape always works as a safety key)
    if (code === 'Escape' || (kb.pause && code === kb.pause)) {
      if (this.editingPieceId) {
        this.cancelEditMode();
      } else {
        this.setGameState('settings');
      }
      return;
    }

    if (kb.mute && code === kb.mute) {
      this.toggleMute();
    }
    if (kb.resetIsland && code === kb.resetIsland) {
      this.resetIsland();
    }

    if (kb.slotAr && code === kb.slotAr) {
      this.selectLoadoutSlot('ar');
    } else if (kb.slotShotgun && code === kb.slotShotgun) {
      this.selectLoadoutSlot('shotgun');
    } else if (kb.slotPickaxe && code === kb.slotPickaxe) {
      this.selectLoadoutSlot('pickaxe');
    } else if (kb.slotShield && code === kb.slotShield) {
      this.selectLoadoutSlot('shield');
    } else if (kb.wall && code === kb.wall) {
      this.selectPiece('wall');
    } else if (kb.floor && code === kb.floor) {
      this.selectPiece('floor');
    } else if (kb.stairs && code === kb.stairs) {
      this.selectPiece('stairs');
    } else if (kb.roof && code === kb.roof) {
      this.selectPiece('roof');
    }

    // Edit enter / confirm (supports separate keys or shared key)
    if (this.editingPieceId) {
      if (
        (kb.editConfirm && code === kb.editConfirm) ||
        ((!kb.editConfirm || kb.editConfirm === kb.edit) && kb.edit && code === kb.edit)
      ) {
        this.enterOrConfirmEditMode();
      }
    } else if (kb.edit && code === kb.edit) {
      this.enterOrConfirmEditMode();
    }

    // Reload vs Edit Reset (works both when shared on R and when split onto separate keys)
    const isWeaponSlot = this.activeSlot === 'ar' || this.activeSlot === 'shotgun';
    const reloadMatched = Boolean(kb.reload && code === kb.reload);
    const resetMatched = Boolean(kb.editReset && code === kb.editReset);
    if (reloadMatched && resetMatched) {
      if (!this.editingPieceId && isWeaponSlot) {
        this.startReload();
      } else {
        this.resetEditOrTargetPiece();
      }
    } else {
      if (reloadMatched && !this.editingPieceId && isWeaponSlot) {
        this.startReload();
      }
      if (resetMatched) {
        this.resetEditOrTargetPiece();
      }
    }

    if (kb.jump && code === kb.jump) {
      this.jumpBufferTimer = 0.14;
    }
    if (kb.crouch && code === kb.crouch) {
      if (this.settings.toggleCrouch && !this.isSliding) {
        this.crouchToggled = !this.crouchToggled;
      }
      if (!kb.slide || kb.slide === kb.crouch) {
        this.tryStartSlide();
      }
    }
    if (kb.slide && code === kb.slide && kb.slide !== kb.crouch) {
      this.tryStartSlide();
    }

    // Fire / Build / Use (when bound to keyboard or non-left mouse button)
    if (kb.fire && code === kb.fire && code !== 'MouseLeft' && !this.editingPieceId) {
      if (this.activeSlot !== 'build') {
        this.isFireHeld = true;
        this.fireWeaponOrPickaxe();
      } else {
        this.isBuildHeld = true;
        this.turboBuildCooldown = TURBO_BUILD_INTERVAL;
        this.tryPlaceAtCurrentSlot();
      }
    }

    // ADS / Reset Edit (when bound to keyboard or non-right mouse button)
    if (kb.ads && code === kb.ads && code !== 'MouseRight') {
      if (isWeaponSlot && !this.editingPieceId) {
        this.isAds = true;
        this.emitHud();
      } else {
        this.resetEditOrTargetPiece();
      }
    }
  }

  private tryStartSlide(): void {
    if (!this.isGrounded || this.isSliding || this.slideCooldown > 0) return;
    const speed = Math.hypot(this.playerVx, this.playerVz);
    if (speed > 6.8) {
      this.isSliding = true;
      this.isCrouching = true;
      this.slideTimer = SLIDE_DURATION;
      this.slideDirX = this.playerVx / speed;
      this.slideDirZ = this.playerVz / speed;
      this.sound.playSlide();
      this.spawnBurst(this.playerX, this.playerY + 0.12, this.playerZ, 8);
      this.emitHud();
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Allow normal typing inside text inputs (e.g., player name field)
    const target = e.target as HTMLElement | null;
    const isTextInput =
      target !== null &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    if (!isTextInput) {
      // Suppress ALL browser keyboard shortcuts (Ctrl+W/R/F/G/S/D/P/A/etc., Alt+*, Meta+*, F1-F12, Tab, Space, Arrows, Backspace)
      const isModifierCombo = e.ctrlKey || e.metaKey || e.altKey;
      const isFunctionKey = /^F\d{1,2}$/.test(e.code);
      const isBoundKey = Boolean(e.code) && Object.values(this.settings.keybinds).includes(e.code);
      const isNavKey =
        e.code === 'Space' ||
        e.code === 'Tab' ||
        e.code === 'Backspace' ||
        e.code === 'ContextMenu' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        isBoundKey;
      if (isModifierCombo || isFunctionKey || isNavKey || this.gameState === 'playing') {
        e.preventDefault();
      }
    }

    const code = e.code;
    const wasHeld = this.keysPressed.has(code);
    this.keysPressed.add(code);

    if (this.gameState !== 'playing') return;

    if (!wasHeld) {
      this.triggerActionCode(code);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    this.keysPressed.delete(code);
    const kb = this.settings.keybinds;
    if (kb.fire && code === kb.fire) {
      this.isBuildHeld = false;
      this.isFireHeld = false;
    }
    if (kb.ads && code === kb.ads && this.isAds) {
      this.isAds = false;
      this.emitHud();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.gameState === 'title') {
      this.lobbyPointerX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      this.lobbyPointerY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      if (this.isLobbyDragging) {
        const dx = e.clientX - this.lobbyDragLastX;
        this.lobbyDragLastX = e.clientX;
        this.lobbySpinYaw += dx * 0.012;
      }
      return;
    }

    if (this.gameState !== 'playing') return;

    const sensMult = this.editingPieceId
      ? this.settings.editSensMultiplier
      : this.settings.buildSensMultiplier;
    const ySign = this.settings.invertY ? 1 : -1;

    if (this.pointerLocked) {
      if (this.ignoreMovementFrames > 0) {
        this.ignoreMovementFrames--;
        return;
      }
      if (Math.abs(e.movementX) > 180 || Math.abs(e.movementY) > 180) {
        return;
      }
      const baseSens = 0.0024 * sensMult;
      if (this.playerRespawnTimer > 0) {
        this.spectateYaw -= e.movementX * baseSens * this.settings.sensX;
        this.spectatePitch = THREE.MathUtils.clamp(
          this.spectatePitch + e.movementY * baseSens * this.settings.sensY * ySign,
          -0.85,
          0.35,
        );
        return;
      }
      this.camYaw -= e.movementX * baseSens * this.settings.sensX;
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + e.movementY * baseSens * this.settings.sensY * ySign,
        -1.2,
        1.1,
      );
    } else if (this.isDragLooking) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const baseSens = 0.0042 * sensMult;
      if (this.playerRespawnTimer > 0) {
        this.spectateYaw -= dx * baseSens * this.settings.sensX;
        this.spectatePitch = THREE.MathUtils.clamp(
          this.spectatePitch + dy * baseSens * this.settings.sensY * ySign,
          -0.85,
          0.35,
        );
        return;
      }
      this.camYaw -= dx * baseSens * this.settings.sensX;
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + dy * baseSens * this.settings.sensY * ySign,
        -1.2,
        1.1,
      );
    }

    // Drag-painting panels while in Edit Mode
    if (this.isEditDragging && this.editingPieceId && this.editDraftMask) {
      const hit = this.findEditPanelHit();
      if (hit && hit.panelIndex !== this.lastDraggedPanelIdx) {
        this.lastDraggedPanelIdx = hit.panelIndex;
        const next = setPanelMaskValue(this.editDraftMask, hit.panelIndex, this.editDragTargetValue);
        if (next !== this.editDraftMask) {
          this.editDraftMask = next;
          const rec = this.piecesById.get(this.editingPieceId);
          if (rec) {
            const check = validateEditPattern(rec.data.slot.type, this.editDraftMask);
            this.buildFactory.syncRecordVisuals(rec, true, this.editDraftMask, check.valid);
          }
          this.sound.playEditToggle(this.editDragTargetValue);
          this.emitHud();
        }
      }
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.gameState === 'title') {
      if (e.button === 0 && e.target === this.renderer.domElement) {
        this.isLobbyDragging = true;
        this.lobbyDragLastX = e.clientX;
      }
      return;
    }

    if (this.gameState !== 'playing') return;

    const bindCode = mouseButtonToBindCode(e.button);
    const kb = this.settings.keybinds;
    const isBound = Boolean(bindCode && Object.values(kb).includes(bindCode));

    // Handle side/middle buttons anywhere during gameplay (prevents browser Back/Forward)
    if (e.button === 1 || e.button === 3 || e.button === 4) {
      e.preventDefault();
      if (bindCode && isBound) {
        const wasHeld = this.keysPressed.has(bindCode);
        this.keysPressed.add(bindCode);
        if (!wasHeld) this.triggerActionCode(bindCode);
        return;
      }
      if (e.button === 1) {
        this.isDragLooking = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      return;
    }

    // Ignore left/right clicks originating on HUD UI buttons (settings gear, piece slots, etc.)
    if (e.target !== this.renderer.domElement) return;
    this.sound.unlock();

    if (bindCode) {
      const wasHeld = this.keysPressed.has(bindCode);
      this.keysPressed.add(bindCode);

      if (e.button === 2) {
        e.preventDefault();
        if (bindCode === kb.ads) {
          if ((this.activeSlot === 'ar' || this.activeSlot === 'shotgun') && !this.editingPieceId) {
            this.isAds = true;
            this.emitHud();
          } else {
            this.resetEditOrTargetPiece();
          }
        }
        // Dispatch any other action bound to MouseRight
        if (!wasHeld) {
          this.triggerActionCode(bindCode);
        }
        return;
      }

      if (e.button === 0) {
        if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
          try {
            const maybePromise = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
            maybePromise?.catch?.(() => {});
          } catch {
            // Restricted iframe / headless browser — continue smoothly
          }
        }

        // Edit-panel drag painting always uses left mouse while editing
        if (this.editingPieceId && this.editDraftMask) {
          const rect = this.renderer.domElement.getBoundingClientRect();
          const hit = this.pointerLocked
            ? this.findEditPanelHit()
            : this.findEditPanelHitAtClient(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
          if (hit) {
            const newVal = !this.editDraftMask[hit.panelIndex];
            this.editDraftMask = togglePanelMask(this.editDraftMask, hit.panelIndex);
            this.isEditDragging = true;
            this.editDragTargetValue = newVal;
            this.lastDraggedPanelIdx = hit.panelIndex;
            const rec = this.piecesById.get(this.editingPieceId);
            if (rec) {
              const check = validateEditPattern(rec.data.slot.type, this.editDraftMask);
              this.buildFactory.syncRecordVisuals(rec, true, this.editDraftMask, check.valid);
            }
            this.sound.playEditToggle(newVal);
            this.emitHud();
          }
          return;
        }

        if (bindCode === kb.fire) {
          if (this.activeSlot !== 'build') {
            this.isFireHeld = true;
            this.fireWeaponOrPickaxe();
          } else {
            // Engage Turbo Building & place immediately on initial press
            this.isBuildHeld = true;
            this.turboBuildCooldown = TURBO_BUILD_INTERVAL;
            this.tryPlaceAtCurrentSlot();
          }
        }
        // Dispatch any other action bound to MouseLeft (if user rebound MouseLeft)
        if (!wasHeld) {
          this.triggerActionCode(bindCode);
        }
      }
    }
  }

  private findEditPanelHitAtClient(lx: number, ly: number, w: number, h: number): { pieceId: string; panelIndex: number } | null {
    if (!this.editingPieceId || w <= 0 || h <= 0) return null;
    const rec = this.piecesById.get(this.editingPieceId);
    if (!rec) return null;
    _v3.set((lx / w) * 2 - 1, -(ly / h) * 2 + 1, 0);
    this.raycaster.setFromCamera(new THREE.Vector2(_v3.x, _v3.y), this.camera);
    this.raycaster.far = EDIT_REACH + 4;
    const hits = this.raycaster.intersectObjects(rec.editPanels, false);
    if (hits.length > 0) {
      const ud = hits[0].object.userData as { pieceId: string; panelIndex: number };
      return { pieceId: ud.pieceId, panelIndex: ud.panelIndex };
    }
    return null;
  }

  private handleMouseUp(e: MouseEvent): void {
    const bindCode = mouseButtonToBindCode(e.button);
    const kb = this.settings.keybinds;
    if (bindCode) {
      this.keysPressed.delete(bindCode);
      if (bindCode === kb.fire) {
        this.isBuildHeld = false;
        this.isFireHeld = false;
      }
      if (bindCode === kb.ads && this.isAds) {
        this.isAds = false;
        this.emitHud();
      }
    }

    if (e.button === 0) {
      this.isBuildHeld = false;
      this.isFireHeld = false;
      // Confirm Edit on Release (default ON in settings!)
      if (
        this.editingPieceId &&
        this.isEditDragging &&
        this.settings.confirmEditOnRelease
      ) {
        this.isEditDragging = false;
        this.lastDraggedPanelIdx = -1;
        this.enterOrConfirmEditMode();
        return;
      }
    }
    this.isEditDragging = false;
    this.isDragLooking = false;
    this.isLobbyDragging = false;
    this.lastDraggedPanelIdx = -1;
  }

  private handlePointerLockChange(): void {
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (locked && !this.pointerLocked) {
      this.ignoreMovementFrames = 3;
    }
    this.pointerLocked = locked;
    this.emitHud();
  }

  private handleFocusLoss(): void {
    this.keysPressed.clear();
    this.isEditDragging = false;
    this.isDragLooking = false;
    this.isBuildHeld = false;
    this.isFireHeld = false;
    if (this.isAds) {
      this.isAds = false;
      this.emitHud();
    }
  }

  private handleResize(): void {
    const w = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  }

  private startLoop(): void {
    const tick = (): void => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = Math.max(0, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;
      const dt = Math.min(rawDt, 0.05);
      this.elapsed += dt;

      // Update FPS readout every ~0.25s without React churn
      this.fpsAccumTime += rawDt;
      this.fpsFrameCount++;
      if (this.fpsAccumTime >= 0.25) {
        const fps = Math.round(this.fpsFrameCount / Math.max(this.fpsAccumTime, 0.001));
        this.callbacks.onFpsUpdate(Math.min(240, Math.max(1, fps)));
        this.fpsAccumTime = 0;
        this.fpsFrameCount = 0;
      }

      this.update(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = (): void => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number): void {
    this.island.update(this.elapsed);
    this.updateParticles(dt);
    this.updatePendingCollapses(dt);
    this.updatePendingBotEdits(dt);
    this.updateCollapsingPieces(dt);
    this.updateTracers(dt);
    this.updateBuildSpawnAnims(dt);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastTimer = 0;
        this.toastMessage = null;
        this.emitHud();
      }
    }

    if (this.gameState === 'title' || this.gameState === 'loading') {
      const targetPosX = 2.0 + this.lobbyPointerX * 0.4;
      const targetPosY = 1.62 - this.lobbyPointerY * 0.14;
      const targetPosZ = 6.75;
      const k = 1 - Math.exp(-5.5 * dt);
      this.camCurrentPos.x = THREE.MathUtils.lerp(this.camCurrentPos.x, targetPosX, k);
      this.camCurrentPos.y = THREE.MathUtils.lerp(this.camCurrentPos.y, targetPosY, k);
      this.camCurrentPos.z = THREE.MathUtils.lerp(this.camCurrentPos.z, targetPosZ, k);
      this.camCurrentLook.set(2.0, 1.15, 2.0);
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camCurrentLook);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 44, k);
      this.camera.updateProjectionMatrix();

      // Apply live lobby character turntable spin
      this.character.playerModelGroup.rotation.y = THREE.MathUtils.lerp(
        this.character.playerModelGroup.rotation.y,
        Math.PI + 0.2 + this.lobbySpinYaw,
        1 - Math.exp(-10 * dt),
      );

      this.character.update(dt, this.elapsed, {
        moveSpeed: 0,
        isSprinting: false,
        isGrounded: true,
        isBuilding: false,
        isLobby: true,
      });
      return;
    }

    if (this.gameState === 'paused' || this.gameState === 'settings') {
      this.character.update(dt, this.elapsed, {
        moveSpeed: 0,
        isSprinting: false,
        isGrounded: true,
        isBuilding: false,
        isLobby: true,
      });
      return;
    }

    // Active gameplay update (fully driven by settings.keybinds)
    const kb = this.settings.keybinds;
    const turnSpeed = 2.0;
    if (kb.lookLeft && this.keysPressed.has(kb.lookLeft)) this.camYaw += turnSpeed * dt;
    if (kb.lookRight && this.keysPressed.has(kb.lookRight)) this.camYaw -= turnSpeed * dt;
    if (kb.lookUp && this.keysPressed.has(kb.lookUp)) this.camPitch = THREE.MathUtils.clamp(this.camPitch + 1.3 * dt, -1.15, 1.05);
    if (kb.lookDown && this.keysPressed.has(kb.lookDown)) this.camPitch = THREE.MathUtils.clamp(this.camPitch - 1.3 * dt, -1.15, 1.05);

    let inputFwd = 0;
    let inputRight = 0;
    if (kb.moveForward && this.keysPressed.has(kb.moveForward)) inputFwd += 1;
    if (kb.moveBackward && this.keysPressed.has(kb.moveBackward)) inputFwd -= 1;
    if (kb.moveRight && this.keysPressed.has(kb.moveRight)) inputRight += 1;
    if (kb.moveLeft && this.keysPressed.has(kb.moveLeft)) inputRight -= 1;

    // Blend virtual analog joystick input from mobile touch controls
    const hasVirtualMove = Math.abs(this.virtualMoveX) > 0.01 || Math.abs(this.virtualMoveY) > 0.01;
    if (hasVirtualMove) {
      inputFwd = Math.max(-1, Math.min(1, inputFwd + this.virtualMoveY));
      inputRight = Math.max(-1, Math.min(1, inputRight + this.virtualMoveX));
    }

    // Immediately begin climbing onto the starter ramp when the 1v1 wall drops
    if (
      this.settings.islandMode === 'onevone' &&
      this.oneVOneState.phase === 'climbing_start' &&
      inputFwd === 0 &&
      inputRight === 0 &&
      this.playerRespawnTimer <= 0
    ) {
      inputFwd = 1;
    }

    const sprintKey = kb.sprint;
    const crouchKey = kb.crouch;
    const slideKey = kb.slide;
    const crouchHeld =
      this.crouchToggled ||
      (!this.settings.toggleCrouch && Boolean(crouchKey && this.keysPressed.has(crouchKey)));
    const slideHeld = crouchHeld || Boolean(slideKey && slideKey !== crouchKey && this.keysPressed.has(slideKey));
    const stickSprint = hasVirtualMove && Math.hypot(this.virtualMoveX, this.virtualMoveY) > 0.85 && this.virtualMoveY > 0.35;
    const isSprinting =
      !crouchHeld &&
      !this.isSliding &&
      (this.settings.autoSprint ||
        stickSprint ||
        Boolean(sprintKey && this.keysPressed.has(sprintKey)) ||
        (sprintKey === 'ShiftLeft' && this.keysPressed.has('ShiftRight'))) &&
      inputFwd > 0;

    // Update slide cooldown & decay
    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    const prevCrouch = this.isCrouching;
    const prevSlide = this.isSliding;

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let moveX = fwdX * inputFwd + rightX * inputRight;
    let moveZ = fwdZ * inputFwd + rightZ * inputRight;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 1e-4) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    if (this.isSliding) {
      const descending = this.playerVy < -0.5;
      this.slideTimer -= dt * (descending ? 0.5 : 1.0);
      if (!slideHeld || !this.isGrounded || this.slideTimer <= 0) {
        this.isSliding = false;
        this.slideCooldown = SLIDE_COOLDOWN;
      } else {
        // Taper slide speed smoothly along locked slide direction with slight steering
        const t = Math.max(0, this.slideTimer / SLIDE_DURATION);
        const slideSpeed = THREE.MathUtils.lerp(CROUCH_SPEED + 1.2, SLIDE_START_SPEED, t);
        this.playerVx = (this.slideDirX * 0.88 + moveX * 0.12) * slideSpeed;
        this.playerVz = (this.slideDirZ * 0.88 + moveZ * 0.12) * slideSpeed;
        this.slideParticleTimer -= dt;
        if (this.slideParticleTimer <= 0) {
          this.slideParticleTimer = 0.06;
          this.spawnBurst(this.playerX, this.playerY + 0.08, this.playerZ, 2);
        }
      }
    }

    this.isCrouching = crouchHeld || this.isSliding;
    if (prevCrouch !== this.isCrouching || prevSlide !== this.isSliding) {
      this.emitHud();
    }

    if (!this.isSliding) {
      const targetSpeed = this.isCrouching ? CROUCH_SPEED : isSprinting ? SPRINT_SPEED : WALK_SPEED;
      const accel = this.isGrounded ? 16 : 7;
      const mk = 1 - Math.exp(-accel * dt);
      this.playerVx = THREE.MathUtils.lerp(this.playerVx, moveX * targetSpeed, mk);
      this.playerVz = THREE.MathUtils.lerp(this.playerVz, moveZ * targetSpeed, mk);
    }

    // Coyote time & jump buffering (jumping out of a slide gives a snappy forward boost!)
    if (this.isGrounded) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.playerVy = JUMP_SPEED;
        if (this.isSliding) {
          this.playerVx *= 1.08;
          this.playerVz *= 1.08;
          this.isSliding = false;
          this.isCrouching = false;
          this.slideCooldown = SLIDE_COOLDOWN;
        }
        this.isGrounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.sound.playJump();
      }
    }

    this.playerVy -= GRAVITY * dt;
    const prevY = this.playerY;
    const nextX = this.playerX + this.playerVx * dt;
    const nextY = this.playerY + this.playerVy * dt;
    const nextZ = this.playerZ + this.playerVz * dt;

    // Resolve collisions against island floor, Start Wall (if active), and ALL solid committed panels
    const pieceList = this.getAllPiecesData();
    const collisionPieces = this.getCollisionPieces(pieceList);
    const activePlayerHeight = this.isSliding ? 1.05 : this.isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;

    if (this.playerRespawnTimer <= 0) {
      const col = resolvePlayerCollisions(
        nextX,
        nextY,
        nextZ,
        this.playerVy,
        prevY,
        PLAYER_RADIUS,
        activePlayerHeight,
        collisionPieces,
      );
      this.playerX = col.x;
      this.playerY = col.y;
      this.playerZ = col.z;
      this.playerVy = col.vy;
      this.isGrounded = col.grounded;
    }

    // Update character transform & facing (faces camera yaw like Fortnite TPS)
    const horizSpeed = Math.hypot(this.playerVx, this.playerVz);
    let yawDiff = this.camYaw - this.playerVisualYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.playerVisualYaw += yawDiff * (1 - Math.exp(-15 * dt));

    this.character.playerModelGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.character.playerModelGroup.rotation.y = this.playerVisualYaw;
    this.contactShadow.position.set(this.playerX, this.playerY + 0.02, this.playerZ);

    this.lastBuildAnimTimer = Math.max(0, this.lastBuildAnimTimer - dt);
    const isAimingWeapon = this.activeSlot === 'ar' || this.activeSlot === 'shotgun';
    this.character.update(dt, this.elapsed, {
      moveSpeed: horizSpeed,
      moveRight: inputRight,
      moveForward: inputFwd,
      isSprinting,
      isGrounded: this.isGrounded,
      isBuilding: this.activeSlot === 'build' && (this.lastBuildAnimTimer > 0 || this.editingPieceId !== null),
      isAimingWeapon,
      isLobby: false,
      isCrouching: this.isCrouching,
      isSliding: this.isSliding,
    });

    // Combat timers & Brawl AI Bot update
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        if (this.activeSlot === 'shotgun') {
          this.sgAmmo = this.maxSgAmmo;
        } else {
          this.arAmmo = this.maxArAmmo;
        }
        this.emitHud();
      }
    }
    if (this.isFireHeld && this.activeSlot === 'ar' && !this.editingPieceId) {
      this.fireWeaponOrPickaxe();
    }

    const isSpectating = this.playerRespawnTimer > 0;
    if (isSpectating) {
      // Allow orbiting around the spectated bot with arrow keys or A/D during the 10-second spectate
      if (this.keysPressed.has('ArrowLeft') || (kb.moveLeft && this.keysPressed.has(kb.moveLeft))) {
        this.spectateYaw += 1.9 * dt;
      }
      if (this.keysPressed.has('ArrowRight') || (kb.moveRight && this.keysPressed.has(kb.moveRight))) {
        this.spectateYaw -= 1.9 * dt;
      }
      this.playerRespawnTimer = Math.max(0, this.playerRespawnTimer - dt);
      const dispSec = formatSpectateSeconds(this.playerRespawnTimer);
      if (dispSec !== this.lastSpectateDisplaySec) {
        this.lastSpectateDisplaySec = dispSec;
        this.emitHud();
      }
    }

    // Step 1v1 Start Wall & round state machine
    if (this.settings.islandMode === 'onevone') {
      const bot = this.bots[0];
      const prevPlayerReady = this.oneVOneState.playerReady;
      const prevBotReady = this.oneVOneState.botReady;
      const touch = evaluateWallTouch(
        this.playerX,
        this.playerY,
        this.playerZ,
        bot?.x ?? 0,
        bot?.y ?? 0,
        bot?.z ?? 99,
        Boolean(bot?.alive),
      );
      const stepped = stepOneVOneState(this.oneVOneState, dt, touch);
      this.oneVOneState = stepped.next;

      this.oneVOneArena.setState({
        wallActive: this.oneVOneState.wallActive,
        playerReady: this.oneVOneState.playerReady,
        botReady: this.oneVOneState.botReady,
        elapsed: this.elapsed,
      });

      const playerJustReady =
        this.oneVOneState.phase === 'waiting_wall' &&
        this.oneVOneState.playerReady &&
        !prevPlayerReady;
      const botJustReady =
        this.oneVOneState.phase === 'waiting_wall' &&
        this.oneVOneState.botReady &&
        !prevBotReady;

      if ((playerJustReady || botJustReady) && !stepped.events.wallDropped) {
        this.sound.playWallReady();
        this.emitHud();
      } else if (
        this.oneVOneState.phase === 'waiting_wall' &&
        (prevPlayerReady !== this.oneVOneState.playerReady ||
          prevBotReady !== this.oneVOneState.botReady)
      ) {
        this.emitHud();
      }

      if (stepped.events.wallDropped) {
        this.sound.playWallDropStart();
        this.spawnBurst(ONEVONE_WALL.x, ONEVONE_WALL.height * 0.5, ONEVONE_WALL.z, 34);
        // Spawn symmetric twin wooden starter ramps right at z=0 so both fighters immediately climb up!
        for (const r of getOneVOneStarterRamps()) {
          this.addPiece(r.type, r.x, r.y, r.z, r.dir, true, true, false);
        }
        this.showToast('START! 壁が消えた！上に登ってバトル開始！', 2.2);
        this.emitHud();
      }

      if (stepped.events.fightStarted) {
        this.emitHud();
      }

      if (stepped.events.roundResetNeeded) {
        this.resetIsland(true);
        this.showToast(`ROUND ${this.oneVOneState.round} 開始！壁に張り付こう`, 2.0);
        return;
      }
    } else if (isSpectating && this.playerRespawnTimer <= 0) {
      // Brawl mode: after 10-second spectate, respawn cleanly into the arena!
      this.playerHp = 100;
      this.playerShield = 50;
      const sp = this.getSpawnPosition();
      this.playerX = sp.x;
      this.playerY = sp.y;
      this.playerZ = sp.z;
      this.playerVx = 0;
      this.playerVy = 0;
      this.playerVz = 0;
      this.arAmmo = this.maxArAmmo;
      this.sgAmmo = this.maxSgAmmo;
      this.isReloading = false;
      this.spectateBotId = null;
      this.lastSpectateDisplaySec = -1;
      this.character.playerModelGroup.visible = true;
      this.contactShadow.visible = true;
      this.showToast('リスポーンしました！', 1.4);
      this.emitHud();
    }

    const activeBotMode = this.settings.islandMode === 'brawl' || this.settings.islandMode === 'onevone';
    if (activeBotMode && this.bots.length > 0) {
      const isOneVOne = this.settings.islandMode === 'onevone';
      const oneVOneBotBehavior: 'waiting_wall' | 'climbing_start' | 'fighting' | 'victory' | undefined =
        isOneVOne
          ? this.oneVOneState.phase === 'waiting_wall'
            ? 'waiting_wall'
            : this.oneVOneState.phase === 'climbing_start'
              ? 'climbing_start'
              : this.oneVOneState.phase === 'spectating'
                ? 'victory'
                : 'fighting'
          : undefined;

      updateBots(this.bots, {
        dt,
        elapsed: this.elapsed,
        playerX: this.playerX,
        playerY: this.playerY,
        playerZ: this.playerZ,
        playerAlive: !isSpectating,
        pieces: collisionPieces,
        disableAutoRespawn: isOneVOne,
        oneVOneMode: oneVOneBotBehavior,
        wallStandX: ONEVONE_SPAWN.botWallStandX,
        wallStandZ: ONEVONE_SPAWN.botWallStandZ,
        onBotBuildPiece: (bType, bx, by, bz, byaw) => {
          // Keep arena smooth at 60 FPS during long build-fights
          if (this.piecesById.size >= 140) return false;
          const bSlot = computeBuildSlot(
            bType,
            bx,
            by,
            bz,
            -Math.sin(byaw),
            bType === 'roof' ? 0.45 : -0.1,
            -Math.cos(byaw),
          );
          const rec = this.addPiece(bSlot.type, bSlot.x, bSlot.y, bSlot.z, bSlot.dir, true, false, true);
          return rec !== null;
        },
        onBotTryEdit: (bot, targetX, targetY, targetZ) => {
          // Don't hijack a piece the player is actively editing
          const botEye = new THREE.Vector3(bot.x, bot.y + 1.38, bot.z);
          const aimVec = new THREE.Vector3(targetX, targetY, targetZ).sub(botEye);
          const aimDist = aimVec.length();
          if (aimDist < 0.5) return null;
          aimVec.divideScalar(aimDist);

          this.raycaster.set(botEye, aimVec);
          this.raycaster.far = Math.min(6.4, aimDist);
          const solidTargets = this.getSolidRaycastTargets();
          const hits = this.raycaster.intersectObjects(solidTargets, false);

          let chosenRec: BuildPieceMeshRecord | null = null;
          if (hits.length > 0) {
            const pid = (hits[0].object.userData as { pieceId?: string }).pieceId;
            if (pid && pid !== this.editingPieceId) {
              const cand = this.piecesById.get(pid);
              if (cand && !isPieceEdited(cand.data.cutMask) && (cand.data.slot.type === 'wall' || cand.data.slot.type === 'roof')) {
                chosenRec = cand;
              }
            }
          }

          if (!chosenRec) return null;
          // Skip if already queued for a pending bot edit
          if (this.pendingBotEdits.some((e) => e.pieceId === chosenRec!.data.id)) return null;

          // Pick a real canonical Fortnite edit pattern
          let indices: number[] = [];
          let editLabel = '編集';
          if (chosenRec.data.slot.type === 'wall') {
            const roll = Math.random();
            if (roll < 0.36) {
              indices = [1, 2, 5]; // Peanut-butter top-right peek!
              editLabel = '右三角編集';
            } else if (roll < 0.6) {
              indices = [4]; // Center window peek
              editLabel = '窓編集';
            } else if (roll < 0.8) {
              indices = [4, 5, 7, 8]; // Bottom-right wide arch
              editLabel = '三角編集';
            } else {
              indices = [4, 7]; // Center door
              editLabel = 'ドア編集';
            }
          } else {
            // Roof -> slope ramp edit
            indices = [0, 1];
            editLabel = '屋根スロープ';
          }

          const draftMask = createDefaultCutMask(chosenRec.data.slot.type);
          for (const idx of indices) {
            if (idx >= 0 && idx < draftMask.length) draftMask[idx] = true;
          }
          const check = validateEditPattern(chosenRec.data.slot.type, draftMask);
          if (!check.valid) return null;

          // Show authentic brief blue translucent edit grid before confirming!
          this.buildFactory.syncRecordVisuals(chosenRec, true, draftMask, true);
          this.pendingBotEdits.push({
            pieceId: chosenRec.data.id,
            mask: draftMask,
            delay: 0.28,
            label: editLabel,
          });
          return { pieceId: chosenRec.data.id, editLabel };
        },
        onBotResetEdit: (pieceId) => {
          if (pieceId === this.editingPieceId) return;
          const rec = this.piecesById.get(pieceId);
          if (!rec || !isPieceEdited(rec.data.cutMask)) return;
          rec.data.cutMask = resetCutMask(rec.data.slot.type);
          this.buildFactory.syncRecordVisuals(rec, false, null, true);
          if (Math.hypot(rec.data.slot.x - this.playerX, rec.data.slot.z - this.playerZ) < 28) {
            this.sound.playEditReset();
          }
          this.spawnBurst(rec.data.slot.x, rec.data.slot.y + 1.4, rec.data.slot.z, 5);
          this.collapseUnsupportedPieces();
        },
        onBotHeal: (bot) => {
          this.spawnBurst(bot.x, bot.y + 1.15, bot.z, 8);
          if (Math.hypot(bot.x - this.playerX, bot.z - this.playerZ) < 28) {
            this.sound.playShieldDrink();
          }
        },
        onBotFire: (from, to, shooterId, targetId, damage, weapon) => {
          const shooter = this.bots.find((b) => b.id === shooterId);
          // Cast blocker check from shooter's center (not offset barrel) so thin wall corners can never be pierced!
          const rayStart = shooter
            ? new THREE.Vector3(shooter.x, shooter.y + 1.38, shooter.z)
            : from;
          const dir = to.clone().sub(rayStart);
          const targetDist = dir.length();
          if (targetDist < 0.01) return;
          dir.divideScalar(targetDist);

          const solidTargets = this.getSolidRaycastTargets();
          this.raycaster.near = 0;
          this.raycaster.set(rayStart, dir);
          this.raycaster.far = targetDist + 0.25;
          const wallHits = this.raycaster.intersectObjects(solidTargets, false);

          const distToShooter = Math.hypot(rayStart.x - this.playerX, rayStart.z - this.playerZ);
          if (distToShooter < 36) {
            this.sound.playShoot(weapon === 'shotgun');
          }

          if (wallHits.length > 0 && wallHits[0].distance < targetDist) {
            // Shot hit ANY real wall/floor/ramp/roof strictly before target -> STOP tracer & damage the build!
            const hit = wallHits[0];
            this.spawnTracer(from, hit.point, weapon === 'shotgun' ? 0xfbbf24 : 0xfb923c);
            const ud = hit.object.userData as { pieceId?: string };
            if (ud.pieceId) {
              this.damageBuildPiece(ud.pieceId, weapon === 'shotgun' ? 38 : 26, hit.point);
            }
            return;
          }

          // Clear line of sight! Trace to target and apply real damage
          this.spawnTracer(from, to, weapon === 'shotgun' ? 0xff9f1c : 0xfb923c);
          if (targetId === 'player') {
            const px = this.playerX - rayStart.x;
            const py = this.playerY + 1.0 - rayStart.y;
            const pz = this.playerZ - rayStart.z;
            const proj = px * dir.x + py * dir.y + pz * dir.z;
            if (proj > 0 && proj <= targetDist + 1.0) {
              const perpSq =
                (px - dir.x * proj) ** 2 +
                (py - dir.y * proj) ** 2 +
                (pz - dir.z * proj) ** 2;
              if (perpSq <= 0.68 * 0.68) {
                this.damagePlayer(damage, shooter?.name ?? 'AIボット', shooter?.id);
              }
            }
          } else {
            const targetBot = this.bots.find((b) => b.id === targetId);
            if (targetBot) this.damageBot(targetBot, damage, shooterId);
          }
        },
      });

      if (this.settings.islandMode === 'brawl') {
        this.geminiPollTimer -= dt;
        if (this.geminiPollTimer <= 0) {
          this.geminiPollTimer = 8.0;
          this.pollGeminiBotStrategy();
        }
      }
    }

    // 10-second Death Spectate Camera: smoothly orbit & track the living opponent bot!
    if (this.playerRespawnTimer > 0) {
      const targetBot =
        (this.spectateBotId ? this.bots.find((b) => b.id === this.spectateBotId && b.alive) : undefined) ??
        this.bots.find((b) => b.alive) ??
        this.bots[0];
      if (targetBot) {
        this.spectateBotId = targetBot.id;
        const specDist = 4.6;
        const sAnchorX = targetBot.x;
        const sAnchorY = targetBot.y + 1.65;
        const sAnchorZ = targetBot.z;
        const sCosP = Math.cos(this.spectatePitch);
        const sDirX = -Math.sin(this.spectateYaw) * sCosP;
        const sDirY = Math.sin(this.spectatePitch);
        const sDirZ = -Math.cos(this.spectateYaw) * sCosP;

        _v1.set(sAnchorX, sAnchorY, sAnchorZ);
        _v2.set(-sDirX * specDist, -sDirY * specDist + 0.85, -sDirZ * specDist);
        const sMax = _v2.length();
        let sFinal = sMax;
        if (sMax > 0.1) {
          _v2.divideScalar(sMax);
          this.raycaster.set(_v1, _v2);
          this.raycaster.far = sMax;
          const sHits = this.raycaster.intersectObjects(this.getSolidRaycastTargets(), false);
          if (sHits.length > 0) {
            sFinal = Math.max(1.2, sHits[0].distance - 0.35);
          }
        }
        const sk = 1 - Math.exp(-8.5 * dt);
        this.camCurrentPos.x = THREE.MathUtils.lerp(this.camCurrentPos.x, sAnchorX + _v2.x * sFinal, sk);
        this.camCurrentPos.y = THREE.MathUtils.lerp(
          this.camCurrentPos.y,
          Math.max(0.75, sAnchorY + _v2.y * sFinal),
          sk,
        );
        this.camCurrentPos.z = THREE.MathUtils.lerp(this.camCurrentPos.z, sAnchorZ + _v2.z * sFinal, sk);
        this.camCurrentLook.x = THREE.MathUtils.lerp(this.camCurrentLook.x, sAnchorX, sk);
        this.camCurrentLook.y = THREE.MathUtils.lerp(this.camCurrentLook.y, sAnchorY - 0.15, sk);
        this.camCurrentLook.z = THREE.MathUtils.lerp(this.camCurrentLook.z, sAnchorZ, sk);
        this.camera.position.copy(this.camCurrentPos);
        this.camera.lookAt(this.camCurrentLook);
      }
      return;
    }

    // FIXED authentic Fortnite over-the-shoulder camera (matches Reference Image 2 hipfire & Image 1 ADS!)
    const targetAds = this.isAds && isAimingWeapon && !this.editingPieceId ? 1 : 0;
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, targetAds, 1 - Math.exp(-16 * dt));

    const shoulderDist = THREE.MathUtils.lerp(
      FIXED_TPS_CAMERA.distance,
      FIXED_TPS_CAMERA.adsDistance,
      this.adsBlend,
    );
    const shoulderRight = THREE.MathUtils.lerp(
      FIXED_TPS_CAMERA.offsetRight,
      FIXED_TPS_CAMERA.adsOffsetRight,
      this.adsBlend,
    );
    const baseHeight = THREE.MathUtils.lerp(
      FIXED_TPS_CAMERA.height,
      FIXED_TPS_CAMERA.adsHeight,
      this.adsBlend,
    );
    const targetShoulderUp = this.isSliding
      ? Math.max(0.95, baseHeight - 0.7)
      : this.isCrouching
        ? Math.max(1.15, baseHeight - 0.48)
        : baseHeight;
    const camSpeed = 18 * this.settings.cameraSmoothing;
    this.currentShoulderUp = THREE.MathUtils.lerp(
      this.currentShoulderUp,
      targetShoulderUp,
      1 - Math.exp(-14 * dt),
    );
    const cosP = Math.cos(this.camPitch);
    const lookDirX = fwdX * cosP;
    const lookDirY = Math.sin(this.camPitch);
    const lookDirZ = fwdZ * cosP;

    const anchorX = this.playerX + rightX * shoulderRight;
    const anchorY = this.playerY + this.currentShoulderUp;
    const anchorZ = this.playerZ + rightZ * shoulderRight;

    const desiredX = anchorX - lookDirX * shoulderDist;
    const desiredY = Math.max(0.42, anchorY - lookDirY * shoulderDist);
    const desiredZ = anchorZ - lookDirZ * shoulderDist;

    _v1.set(anchorX, anchorY, anchorZ);
    _v2.set(desiredX - anchorX, desiredY - anchorY, desiredZ - anchorZ);
    const maxCamDist = _v2.length();
    let finalDist = maxCamDist;
    if (maxCamDist > 0.05) {
      _v2.divideScalar(maxCamDist);
      this.raycaster.set(_v1, _v2);
      this.raycaster.far = maxCamDist;
      const camHits = this.raycaster.intersectObjects(this.getSolidRaycastTargets(), false);
      if (camHits.length > 0) {
        finalDist = Math.max(0.85, camHits[0].distance - 0.28);
      }
    }

    const pullX = anchorX + _v2.x * finalDist;
    const pullY = Math.max(0.42, anchorY + _v2.y * finalDist);
    const pullZ = anchorZ + _v2.z * finalDist;

    const ck = 1 - Math.exp(-camSpeed * dt);
    this.camCurrentPos.x = THREE.MathUtils.lerp(this.camCurrentPos.x, pullX, ck);
    this.camCurrentPos.y = THREE.MathUtils.lerp(this.camCurrentPos.y, pullY, ck);
    this.camCurrentPos.z = THREE.MathUtils.lerp(this.camCurrentPos.z, pullZ, ck);

    const targetLookX = anchorX + lookDirX * 16;
    const targetLookY = anchorY + lookDirY * 16;
    const targetLookZ = anchorZ + lookDirZ * 16;
    this.camCurrentLook.x = THREE.MathUtils.lerp(this.camCurrentLook.x, targetLookX, ck);
    this.camCurrentLook.y = THREE.MathUtils.lerp(this.camCurrentLook.y, targetLookY, ck);
    this.camCurrentLook.z = THREE.MathUtils.lerp(this.camCurrentLook.z, targetLookZ, ck);

    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);

    const targetFov = THREE.MathUtils.lerp(
      FIXED_TPS_CAMERA.fov,
      FIXED_TPS_CAMERA.adsFov,
      this.adsBlend,
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-12 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Zero-rerender live compass heading report (0 = North / -Z, 90 = East / +X)
    const headingDeg = (((-this.camYaw * 180) / Math.PI) % 360 + 360) % 360;
    const roundedHeading = Math.round(headingDeg);
    if (roundedHeading !== this.lastReportedHeading) {
      this.lastReportedHeading = roundedHeading;
      this.callbacks.onHeadingUpdate?.(headingDeg);
    }

    // Turbo Building (respects live turboBuilding toggle in Settings!)
    if (
      this.activeSlot === 'build' &&
      this.settings.turboBuilding &&
      this.isBuildHeld &&
      !this.editingPieceId
    ) {
      this.turboBuildCooldown -= dt;
      if (this.turboBuildCooldown <= 0) {
        if (this.tryPlaceAtCurrentSlot()) {
          this.turboBuildCooldown = TURBO_BUILD_INTERVAL;
        } else {
          this.turboBuildCooldown = 0.025;
        }
      }
    }

    // Update build blueprint preview & edit target hint
    this.updatePreviewAndTarget();
  }

  private updateCollapsingPieces(dt: number): void {
    for (let i = this.collapsingPieces.length - 1; i >= 0; i--) {
      const item = this.collapsingPieces[i];
      item.life += dt;
      if (item.life >= item.maxLife) {
        this.scene.remove(item.group);
        this.collapsingPieces.splice(i, 1);
        continue;
      }
      item.velY -= GRAVITY * 0.85 * dt;
      item.group.position.y += item.velY * dt;
      item.group.rotation.x += item.rotVelX * dt;
      item.group.rotation.z += item.rotVelZ * dt;
      const t = 1 - item.life / item.maxLife;
      const s = Math.max(0.05, t);
      item.group.scale.set(s, s, s);
    }
  }

  private updatePreviewAndTarget(): void {
    Object.values(this.previewMeshes).forEach((pm) => {
      pm.group.visible = false;
    });

    const newHover = this.editingPieceId
      ? this.editingPieceId
      : this.findTargetPieceId() || this.findFallbackNearestFrontPieceId();
    if (newHover !== this.hoveredPieceId) {
      this.hoveredPieceId = newHover;
      this.emitHud();
    }

    if (
      this.editingPieceId ||
      this.activeSlot !== 'build' ||
      this.playerRespawnTimer > 0 ||
      (this.settings.islandMode === 'onevone' && this.oneVOneState.phase === 'waiting_wall')
    ) {
      return;
    }

    this.camera.getWorldDirection(_v1);
    const slot = computeBuildSlot(
      this.selectedPiece,
      this.playerX,
      this.playerY,
      this.playerZ,
      _v1.x,
      _v1.y,
      _v1.z,
    );
    const pm = this.previewMeshes[slot.type];
    pm.group.visible = true;
    pm.group.position.set(slot.x, slot.y, slot.z);
    pm.group.rotation.y = getRotationYForDir(slot.type, slot.dir);

    let nextStatus: PreviewStatus;
    if (this.pieceKeys.has(slot.key)) {
      nextStatus = 'occupied';
    } else if (!isSlotSupported(slot, this.getAllPiecesData())) {
      nextStatus = 'unsupported';
    } else {
      nextStatus = 'valid';
    }

    this.buildFactory.applyPreviewStatus(pm, nextStatus);
    if (nextStatus !== this.previewStatus) {
      this.previewStatus = nextStatus;
      this.emitHud();
    }
  }

  private updateBuildSpawnAnims(dt: number): void {
    for (const rec of this.piecesById.values()) {
      // Keep scale strictly at 1.0 so newly built or damaged walls never leave bullet gaps around seams!
      if (rec.spawnAnim < 1) {
        rec.spawnAnim = Math.min(1, rec.spawnAnim + dt * 8.0);
      }
      if (rec.group.scale.x !== 1 || rec.group.scale.y !== 1 || rec.group.scale.z !== 1) {
        rec.group.scale.set(1, 1, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vel.y -= GRAVITY * 0.72 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.rotVel.x * dt;
      p.rot.y += p.rotVel.y * dt;
      p.rot.z += p.rotVel.z * dt;
      const t = 1 - p.life / p.maxLife;
      const sc = p.scale * t;
      _quat.setFromEuler(p.rot);
      _scale.set(sc, sc, sc);
      _mat4.compose(p.pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDownBound, true);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('auxclick', this.onAuxClickBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);

    this.clearBotsAndTracers();
    this.oneVOneArena.dispose();
    this.buildFactory.dispose();
    this.character.dispose();
    this.island.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
