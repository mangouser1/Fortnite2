import * as THREE from 'three';
import { BotTacticType, BuildPieceData, OutfitPreset } from './types';
import { OUTFIT_PRESETS } from './settings';
import { GRID_SIZE, ISLAND_HALF_SIZE, PLAYER_HEIGHT, PLAYER_RADIUS, resolvePlayerCollisions } from './gridLogic';

export interface BotDefinition {
  id: string;
  name: string;
  preset: OutfitPreset;
  spawnX: number;
  spawnZ: number;
}

export const BRAWL_BOT_DEFS: BotDefinition[] = [
  { id: 'bot-hayate', name: 'ハヤテ', preset: 'crimson', spawnX: -14, spawnZ: -14 },
  { id: 'bot-kanon', name: 'カノン', preset: 'emerald', spawnX: 16, spawnZ: -14 },
  { id: 'bot-reon', name: 'レオン', preset: 'gold', spawnX: -14, spawnZ: 18 },
  { id: 'bot-mirai', name: 'ミライ', preset: 'shadow', spawnX: 16, spawnZ: 18 },
];

export const ONEVONE_BOT_DEF: BotDefinition = {
  id: 'bot-1v1-hayate',
  name: 'ハヤテ',
  preset: 'crimson',
  spawnX: 0.75,
  spawnZ: -2.55,
};

export interface BotOrder {
  botId: string;
  tactic: BotTacticType;
  targetId: string;
  callout?: string;
}

export interface TracerBeam {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

export interface BotEntity {
  id: string;
  name: string;
  preset: OutfitPreset;
  group: THREE.Group;
  hitBoxMesh: THREE.Mesh;
  hips: THREE.Group;
  torso: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelCtx: CanvasRenderingContext2D;
  labelTex: THREE.CanvasTexture;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  hp: number;
  shield: number;
  alive: boolean;
  respawnTimer: number;
  gaitPhase: number;
  tactic: BotTacticType;
  targetId: string;
  callout: string;
  fireCooldown: number;
  buildCooldown: number;
  rampCooldown: number;
  editCooldown: number;
  pendingResetPieceId: string | null;
  pendingResetTimer: number;
  burstLeft: number;
  healTimer: number;
  shieldCharges: number;
  strafeDir: number;
  strafeTimer: number;
  jumpCooldown: number;
  lastDamageTimer: number;
  calloutTimer: number;
  spawnX: number;
  spawnZ: number;
  dirtyLabel: boolean;
}

const MAX_HP = 100;
const MAX_SHIELD = 50;

function createBotLabelTexture(name: string, hp: number, shield: number, callout: string): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  drawBotLabel(ctx, name, hp, shield, callout);
  return { canvas, ctx, tex };
}

function drawBotLabel(
  ctx: CanvasRenderingContext2D,
  name: string,
  hp: number,
  shield: number,
  callout: string,
): void {
  ctx.clearRect(0, 0, 512, 176);

  if (callout) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.94)';
    ctx.fillRect(92, 6, 328, 46);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.75)';
    ctx.lineWidth = 3;
    ctx.strokeRect(92, 6, 328, 46);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'center';
    ctx.fillText(callout, 256, 38);
  }

  ctx.fillStyle = 'rgba(7, 22, 42, 0.88)';
  ctx.fillRect(72, 60, 368, 104);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 60, 368, 104);

  ctx.font = 'bold 38px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(name, 256, 102);

  // Shield bar (blue)
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(96, 118, 320, 14);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(96, 118, Math.max(0, Math.min(1, shield / MAX_SHIELD)) * 320, 14);

  // HP bar (green/red)
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(96, 138, 320, 16);
  ctx.fillStyle = hp > 35 ? '#4ade80' : '#f87171';
  ctx.fillRect(96, 138, Math.max(0, Math.min(1, hp / MAX_HP)) * 320, 16);
}

/** Creates an athletic Fortnite-style articulated bot avatar with held tactical rifle. */
export function createBotEntity(def: BotDefinition): BotEntity {
  const theme = OUTFIT_PRESETS.find((p) => p.id === def.preset) ?? OUTFIT_PRESETS[0];
  const group = new THREE.Group();
  group.name = `Bot_${def.id}`;

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b896, roughness: 0.65, metalness: 0.0 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: theme.jacket, roughness: 0.72, metalness: 0.06 });
  const vestMat = new THREE.MeshStandardMaterial({ color: theme.vest, roughness: 0.45, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: theme.accentHex, roughness: 0.3, metalness: 0.35 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: theme.pants, roughness: 0.84, metalness: 0.0 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: theme.visor,
    roughness: 0.14,
    metalness: 0.7,
    emissive: theme.visor,
    emissiveIntensity: 0.35,
  });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.75 });

  // Invisible generous raycast hitbox for crisp fair shooting
  const hitBoxGeo = new THREE.BoxGeometry(0.9, 1.85, 0.9);
  const hitBoxMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitBoxMesh = new THREE.Mesh(hitBoxGeo, hitBoxMat);
  hitBoxMesh.position.set(0, 0.95, 0);
  hitBoxMesh.userData = { isBotHitbox: true, botId: def.id };
  group.add(hitBoxMesh);

  const hips = new THREE.Group();
  hips.position.set(0, 0.95, 0);
  group.add(hips);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.2), pantsMat);
  hips.add(pelvis);

  const torso = new THREE.Group();
  torso.position.set(0, 0.1, 0);
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.46, 0.24), jacketMat);
  chest.position.set(0, 0.24, 0);
  chest.castShadow = true;
  torso.add(chest);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.27), vestMat);
  vest.position.set(0, 0.25, 0);
  torso.add(vest);

  const shL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.24), accentMat);
  shL.position.set(-0.23, 0.42, 0);
  torso.add(shL);
  const shR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.24), accentMat);
  shR.position.set(0.23, 0.42, 0);
  torso.add(shR);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.23, 0.22), skinMat);
  head.position.set(0, 0.65, 0);
  head.castShadow = true;
  torso.add(head);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.13, 0.25), vestMat);
  helmet.position.set(0, 0.72, 0);
  torso.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.06, 0.04), visorMat);
  visor.position.set(0, 0.65, -0.115);
  torso.add(visor);

  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.25, 0.4, 0);
    torso.add(arm);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.28, 4, 8), jacketMat);
    upper.position.set(0, -0.2, 0);
    upper.castShadow = true;
    arm.add(upper);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.08), vestMat);
    hand.position.set(0, -0.39, 0);
    arm.add(hand);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Rifle held in right hand
  const gun = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.56), gunMat);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 8), gunMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.38);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.025, 0.18), accentMat);
  strip.position.set(0, 0.04, -0.1);
  gun.add(body, barrel, strip);
  gun.position.set(0, -0.36, -0.22);
  gun.rotation.x = Math.PI * 0.48;
  rightArm.add(gun);

  const makeLeg = (side: -1 | 1): { leg: THREE.Group; shin: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.11, -0.04, 0);
    hips.add(leg);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 4, 8), pantsMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    leg.add(thigh);
    const shin = new THREE.Group();
    shin.position.set(0, -0.43, 0);
    leg.add(shin);
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.27, 4, 8), pantsMat);
    calf.position.set(0, -0.18, 0);
    shin.add(calf);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.24), vestMat);
    boot.position.set(0, -0.42, -0.03);
    shin.add(boot);
    return { leg, shin };
  };
  const { leg: leftLeg, shin: leftShin } = makeLeg(-1);
  const { leg: rightLeg, shin: rightShin } = makeLeg(1);

  const { canvas, ctx, tex } = createBotLabelTexture(def.name, MAX_HP, MAX_SHIELD, '');
  const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.position.set(0, 2.22, 0);
  labelSprite.scale.set(1.38, 0.48, 1);
  group.add(labelSprite);

  group.position.set(def.spawnX, 0, def.spawnZ);

  return {
    id: def.id,
    name: def.name,
    preset: def.preset,
    group,
    hitBoxMesh,
    hips,
    torso,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    labelSprite,
    labelCanvas: canvas,
    labelCtx: ctx,
    labelTex: tex,
    x: def.spawnX,
    y: 0,
    z: def.spawnZ,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    grounded: true,
    hp: MAX_HP,
    shield: MAX_SHIELD,
    alive: true,
    respawnTimer: 0,
    gaitPhase: Math.random() * Math.PI * 2,
    tactic: 'flank_left',
    targetId: 'player',
    callout: '',
    fireCooldown: 0.45 + Math.random() * 0.45,
    buildCooldown: 0.5 + Math.random() * 0.6,
    rampCooldown: 1.0 + Math.random() * 0.8,
    editCooldown: 1.2 + Math.random() * 0.8,
    pendingResetPieceId: null,
    pendingResetTimer: 0,
    burstLeft: 3,
    healTimer: 0,
    shieldCharges: 3,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    strafeTimer: 0.8 + Math.random() * 0.7,
    jumpCooldown: 0.9 + Math.random() * 1.1,
    lastDamageTimer: 0,
    calloutTimer: 0,
    spawnX: def.spawnX,
    spawnZ: def.spawnZ,
    dirtyLabel: false,
  };
}

export function refreshBotLabel(bot: BotEntity): void {
  drawBotLabel(bot.labelCtx, bot.name, bot.hp, bot.shield, bot.callout);
  bot.labelTex.needsUpdate = true;
  bot.dirtyLabel = false;
}

export interface BotUpdateContext {
  dt: number;
  elapsed: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerAlive: boolean;
  pieces: BuildPieceData[];
  disableAutoRespawn?: boolean;
  oneVOneMode?: 'waiting_wall' | 'climbing_start' | 'fighting' | 'victory';
  wallStandX?: number;
  wallStandZ?: number;
  onBotBuildPiece: (
    type: 'wall' | 'stairs' | 'floor' | 'roof',
    x: number,
    y: number,
    z: number,
    yaw: number,
  ) => boolean;
  onBotTryEdit: (
    bot: BotEntity,
    targetX: number,
    targetY: number,
    targetZ: number,
  ) => { pieceId: string; editLabel: string } | null;
  onBotResetEdit: (pieceId: string) => void;
  onBotHeal: (bot: BotEntity) => void;
  onBotFire: (
    from: THREE.Vector3,
    to: THREE.Vector3,
    shooterId: string,
    targetId: string,
    damage: number,
    weapon: 'ar' | 'shotgun',
  ) => void;
}

function setBotCallout(bot: BotEntity, text: string, duration = 1.8): void {
  if (bot.callout !== text) {
    bot.callout = text;
    bot.dirtyLabel = true;
  }
  bot.calloutTimer = duration;
}

export function updateBots(bots: BotEntity[], ctx: BotUpdateContext): void {
  const { dt, elapsed } = ctx;
  const maxBound = ISLAND_HALF_SIZE - 4;

  for (const bot of bots) {
    if (!bot.alive) {
      if (ctx.disableAutoRespawn) continue;
      bot.respawnTimer -= dt;
      if (bot.respawnTimer <= 0) {
        bot.alive = true;
        bot.hp = MAX_HP;
        bot.shield = MAX_SHIELD;
        bot.shieldCharges = 3;
        bot.healTimer = 0;
        bot.burstLeft = 3;
        bot.pendingResetPieceId = null;
        bot.pendingResetTimer = 0;
        bot.x = bot.spawnX + (Math.random() - 0.5) * 6;
        bot.z = bot.spawnZ + (Math.random() - 0.5) * 6;
        bot.y = 0;
        bot.vx = 0;
        bot.vy = 0;
        bot.vz = 0;
        setBotCallout(bot, '参戦！', 1.6);
        bot.group.visible = true;
      }
      continue;
    }

    bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
    bot.buildCooldown = Math.max(0, bot.buildCooldown - dt);
    bot.rampCooldown = Math.max(0, bot.rampCooldown - dt);
    bot.editCooldown = Math.max(0, bot.editCooldown - dt);
    bot.jumpCooldown = Math.max(0, bot.jumpCooldown - dt);
    bot.lastDamageTimer = Math.max(0, bot.lastDamageTimer - dt);
    if (bot.calloutTimer > 0) {
      bot.calloutTimer = Math.max(0, bot.calloutTimer - dt);
    }

    // 1v1 Phase 1: Walk straight up to the North side of the Start Wall and face the player!
    if (ctx.oneVOneMode === 'waiting_wall') {
      const standX = ctx.wallStandX ?? 0.75;
      const standZ = ctx.wallStandZ ?? -0.62;
      const dxW = standX - bot.x;
      const dzW = standZ - bot.z;
      const distW = Math.hypot(dxW, dzW);
      const speedW = distW > 0.14 ? Math.min(6.4, distW * 5.2) : 0;
      const mx = distW > 0.02 ? (dxW / distW) * speedW : 0;
      const mz = distW > 0.02 ? (dzW / distW) * speedW : 0;
      const mk = 1 - Math.exp(-14 * dt);
      bot.vx = THREE.MathUtils.lerp(bot.vx, mx, mk);
      bot.vz = THREE.MathUtils.lerp(bot.vz, mz, mk);
      bot.vy -= 22 * dt;
      const colW = resolvePlayerCollisions(
        bot.x + bot.vx * dt,
        bot.y + bot.vy * dt,
        bot.z + bot.vz * dt,
        bot.vy,
        bot.y,
        PLAYER_RADIUS,
        PLAYER_HEIGHT,
        ctx.pieces,
      );
      bot.x = colW.x;
      bot.y = colW.y;
      bot.z = colW.z;
      bot.vy = colW.vy;
      bot.grounded = colW.grounded;

      // Always face South (+Z -> yaw PI) straight through the wall toward the player
      let diffW = Math.PI - bot.yaw;
      while (diffW > Math.PI) diffW -= Math.PI * 2;
      while (diffW < -Math.PI) diffW += Math.PI * 2;
      bot.yaw += diffW * (1 - Math.exp(-14 * dt));

      bot.group.position.set(bot.x, bot.y, bot.z);
      bot.group.rotation.y = bot.yaw;

      const hSpd = Math.hypot(bot.vx, bot.vz);
      if (hSpd > 0.25) bot.gaitPhase += dt * hSpd * 2.3;
      const ampW = Math.min(1, hSpd / 5.5);
      const sw = Math.sin(bot.gaitPhase) * ampW;
      bot.hips.position.y = 0.95 + Math.abs(Math.sin(bot.gaitPhase)) * 0.03 * ampW;
      bot.torso.rotation.x = 0.06 * ampW + Math.sin(elapsed * 2.5) * 0.015;
      bot.leftLeg.rotation.x = sw * 0.6;
      bot.rightLeg.rotation.x = -sw * 0.6;
      bot.leftShin.rotation.x = Math.max(0, -Math.cos(bot.gaitPhase)) * ampW * 0.7;
      bot.rightShin.rotation.x = Math.max(0, Math.cos(bot.gaitPhase)) * ampW * 0.7;
      bot.leftArm.rotation.x = -0.88;
      bot.leftArm.rotation.z = 0.3;
      bot.rightArm.rotation.x = -1.14;
      bot.rightArm.rotation.z = -0.08;

      if (distW < 0.55) {
        setBotCallout(bot, '壁待ち中 (OK!)', 0.5);
      } else {
        setBotCallout(bot, '壁へ移動中...', 0.5);
      }
      if (bot.dirtyLabel) refreshBotLabel(bot);
      continue;
    }

    // 1v1 Phase 2: Barrier vanished! Sprint straight up the bot's starter ramp (+Z) toward high ground!
    if (ctx.oneVOneMode === 'climbing_start') {
      const targetLaneX = 2.0;
      const steerX = THREE.MathUtils.clamp((targetLaneX - bot.x) * 2.5, -2.5, 2.5);
      const mk = 1 - Math.exp(-14 * dt);
      bot.vx = THREE.MathUtils.lerp(bot.vx, steerX, mk);
      bot.vz = THREE.MathUtils.lerp(bot.vz, 8.8, mk);
      bot.vy -= 22 * dt;
      const colC = resolvePlayerCollisions(
        THREE.MathUtils.clamp(bot.x + bot.vx * dt, -maxBound, maxBound),
        bot.y + bot.vy * dt,
        THREE.MathUtils.clamp(bot.z + bot.vz * dt, -maxBound, maxBound),
        bot.vy,
        bot.y,
        PLAYER_RADIUS,
        PLAYER_HEIGHT,
        ctx.pieces,
      );
      bot.x = colC.x;
      bot.y = colC.y;
      bot.z = colC.z;
      bot.vy = colC.vy;
      bot.grounded = colC.grounded;

      // Face climbing direction (+Z -> yaw PI)
      let diffC = Math.PI - bot.yaw;
      while (diffC > Math.PI) diffC -= Math.PI * 2;
      while (diffC < -Math.PI) diffC += Math.PI * 2;
      bot.yaw += diffC * (1 - Math.exp(-16 * dt));

      bot.group.position.set(bot.x, bot.y, bot.z);
      bot.group.rotation.y = bot.yaw;

      const hSpd = Math.hypot(bot.vx, bot.vz);
      bot.gaitPhase += dt * hSpd * 2.3;
      const ampC = Math.min(1, hSpd / 6.0);
      const sw = Math.sin(bot.gaitPhase) * ampC;
      bot.hips.position.y = 0.95 + Math.abs(Math.sin(bot.gaitPhase)) * 0.035 * ampC;
      bot.torso.rotation.x = 0.14 * ampC;
      bot.leftLeg.rotation.x = sw * 0.72;
      bot.rightLeg.rotation.x = -sw * 0.72;
      bot.leftShin.rotation.x = Math.max(0, -Math.cos(bot.gaitPhase)) * ampC * 0.85;
      bot.rightShin.rotation.x = Math.max(0, Math.cos(bot.gaitPhase)) * ampC * 0.85;
      bot.leftArm.rotation.x = -0.9;
      bot.rightArm.rotation.x = -1.16;

      // Build protective side/front cover near top of starter ramp
      if (bot.y > 2.6 && bot.buildCooldown <= 0) {
        ctx.onBotBuildPiece('wall', bot.x, bot.y, bot.z, bot.yaw);
        bot.buildCooldown = 0.9;
      }
      setBotCallout(bot, '登りスタート！', 0.8);
      if (bot.dirtyLabel) refreshBotLabel(bot);
      continue;
    }

    // 1v1 Phase 3 (Spectate Victory Celebration): Stay lively while player spectates for 10s!
    if (ctx.oneVOneMode === 'victory') {
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeDir = -bot.strafeDir;
        bot.strafeTimer = 1.15;
      }
      const mk = 1 - Math.exp(-8 * dt);
      bot.vx = THREE.MathUtils.lerp(bot.vx, bot.strafeDir * 3.8, mk);
      bot.vz = THREE.MathUtils.lerp(bot.vz, Math.cos(elapsed * 1.4) * 2.2, mk);
      if (bot.grounded && bot.jumpCooldown <= 0) {
        bot.vy = 8.4;
        bot.grounded = false;
        bot.jumpCooldown = 1.4 + Math.random() * 0.7;
      }
      if (bot.shield < MAX_SHIELD && bot.healTimer >= 1.2) {
        bot.healTimer = 0;
        bot.shield = Math.min(MAX_SHIELD, bot.shield + 25);
        ctx.onBotHeal(bot);
      } else {
        bot.healTimer += dt;
      }
      if (bot.buildCooldown <= 0 && bot.y < 14) {
        ctx.onBotBuildPiece('floor', bot.x, bot.y, bot.z, bot.yaw);
        bot.buildCooldown = 2.8;
      }
      bot.vy -= 22 * dt;
      const colV = resolvePlayerCollisions(
        THREE.MathUtils.clamp(bot.x + bot.vx * dt, -maxBound, maxBound),
        bot.y + bot.vy * dt,
        THREE.MathUtils.clamp(bot.z + bot.vz * dt, -maxBound, maxBound),
        bot.vy,
        bot.y,
        PLAYER_RADIUS,
        PLAYER_HEIGHT,
        ctx.pieces,
      );
      bot.x = colV.x;
      bot.y = colV.y;
      bot.z = colV.z;
      bot.vy = colV.vy;
      bot.grounded = colV.grounded;
      bot.yaw += dt * 1.4 * bot.strafeDir;
      bot.group.position.set(bot.x, bot.y, bot.z);
      bot.group.rotation.y = bot.yaw;

      const hSpd = Math.hypot(bot.vx, bot.vz);
      bot.gaitPhase += dt * Math.max(1.5, hSpd) * 2.0;
      const ampV = Math.min(1, hSpd / 5.0);
      const sw = Math.sin(bot.gaitPhase) * ampV;
      bot.hips.position.y = 0.95 + Math.abs(Math.sin(bot.gaitPhase)) * 0.03 * ampV;
      bot.torso.rotation.x = 0.04;
      bot.leftLeg.rotation.x = sw * 0.6;
      bot.rightLeg.rotation.x = -sw * 0.6;
      bot.leftArm.rotation.x = -1.6 + Math.sin(elapsed * 6) * 0.35;
      bot.rightArm.rotation.x = -1.6 - Math.sin(elapsed * 6) * 0.35;

      setBotCallout(bot, 'GG! 勝利', 0.8);
      if (bot.dirtyLabel) refreshBotLabel(bot);
      continue;
    }

    // Reset previously peek-edited wall back to solid after taking a shot or when taking damage!
    if (bot.pendingResetPieceId) {
      bot.pendingResetTimer -= dt;
      if (bot.pendingResetTimer <= 0 || bot.lastDamageTimer > 1.55) {
        ctx.onBotResetEdit(bot.pendingResetPieceId);
        bot.pendingResetPieceId = null;
        bot.pendingResetTimer = 0;
        setBotCallout(bot, 'リセット！', 1.0);
      }
    }

    bot.strafeTimer -= dt;
    if (bot.strafeTimer <= 0) {
      bot.strafeDir = -bot.strafeDir;
      bot.strafeTimer = 0.65 + Math.random() * 0.75;
    }

    // Choose target (honors Gemini order targetId if valid & alive, else nearest threat!)
    let targetX = ctx.playerX;
    let targetY = ctx.playerY + 1.25;
    let targetZ = ctx.playerZ;
    let targetVx = 0;
    let targetVz = 0;
    let resolvedTargetId: string | null = ctx.playerAlive ? 'player' : null;
    let bestDist = ctx.playerAlive
      ? Math.hypot(ctx.playerX - bot.x, ctx.playerZ - bot.z)
      : Infinity;

    if (bot.targetId !== 'player') {
      const explicitBot = bots.find((o) => o.id === bot.targetId && o.id !== bot.id && o.alive);
      if (explicitBot) {
        resolvedTargetId = explicitBot.id;
        targetX = explicitBot.x;
        targetY = explicitBot.y + 1.25;
        targetZ = explicitBot.z;
        targetVx = explicitBot.vx;
        targetVz = explicitBot.vz;
        bestDist = Math.hypot(explicitBot.x - bot.x, explicitBot.z - bot.z);
      }
    }

    // Fallback to nearest rival bot if significantly closer or player dead
    for (const other of bots) {
      if (other.id === bot.id || !other.alive) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < bestDist * 0.78 || resolvedTargetId === null) {
        bestDist = d;
        resolvedTargetId = other.id;
        targetX = other.x;
        targetY = other.y + 1.25;
        targetZ = other.z;
        targetVx = other.vx;
        targetVz = other.vz;
      }
    }

    if (!resolvedTargetId) continue;

    const dx = targetX - bot.x;
    const dz = targetZ - bot.z;
    const dy = targetY - (bot.y + 1.25);
    const dist = Math.max(0.01, Math.hypot(dx, dz));
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const rightX = -dirZ;
    const rightZ = dirX;

    // Snap-track target smoothly like a skilled player
    const desiredYaw = Math.atan2(-dirX, -dirZ);
    let diff = desiredYaw - bot.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    bot.yaw += diff * (1 - Math.exp(-16 * dt));

    const totalHp = bot.hp + bot.shield;

    // 1. Defensive Turbo-Wall & 1x1 Box-Up when hit or ordered build_cover
    const justHit = bot.lastDamageTimer > 1.25;
    const wantsBox =
      bot.buildCooldown <= 0 &&
      (bot.tactic === 'build_cover' || justHit || (totalHp < 85 && bot.lastDamageTimer > 0.25));
    if (wantsBox && dist < 44) {
      const builtFront = ctx.onBotBuildPiece('wall', bot.x, bot.y, bot.z, bot.yaw);
      if (totalHp < 95 || bot.tactic === 'build_cover') {
        // Complete defensive box sides (flank walls + ramp/roof when critical!)
        ctx.onBotBuildPiece('wall', bot.x, bot.y, bot.z, bot.yaw + Math.PI * 0.5);
        ctx.onBotBuildPiece('wall', bot.x, bot.y, bot.z, bot.yaw - Math.PI * 0.5);
        if (totalHp < 65) {
          ctx.onBotBuildPiece('wall', bot.x, bot.y, bot.z, bot.yaw + Math.PI);
          ctx.onBotBuildPiece('roof', bot.x, bot.y, bot.z, bot.yaw);
        }
        setBotCallout(bot, totalHp < 65 ? 'ボックス防衛！' : '壁建築！', 1.4);
      } else if (builtFront) {
        setBotCallout(bot, '壁ガード！', 1.1);
      }
      bot.buildCooldown = totalHp < 80 ? 1.05 : 1.55;
      if (bot.tactic === 'build_cover' && totalHp >= 80) {
        bot.tactic = 'high_ground';
      }
    }

    // 2. Proactive Fortnite Ramp Rush & Highground Retake!
    const wantsRamp =
      bot.rampCooldown <= 0 &&
      dist > 5.5 &&
      dist < 32 &&
      (bot.tactic === 'high_ground' ||
        bot.tactic === 'push' ||
        dy > 1.2 ||
        (bot.tactic === 'flank_left' || bot.tactic === 'flank_right') && Math.random() < 0.35);
    if (wantsRamp) {
      const placedStairs = ctx.onBotBuildPiece('stairs', bot.x, bot.y, bot.z, bot.yaw);
      if (placedStairs) {
        // Add protective front wall for authentic Wall-Ramp rush!
        if (bot.tactic === 'high_ground' || bot.tactic === 'push') {
          ctx.onBotBuildPiece(
            'wall',
            bot.x + dirX * (GRID_SIZE * 0.45),
            bot.y,
            bot.z + dirZ * (GRID_SIZE * 0.45),
            bot.yaw,
          );
        }
        // Hop forward onto newly placed ramp smoothly
        if (bot.grounded) {
          bot.vy = Math.max(bot.vy, 7.6);
          bot.grounded = false;
        }
        setBotCallout(bot, dy > 1.0 ? '高所奪取！' : 'ランプ突撃！', 1.4);
        bot.rampCooldown = 2.0 + Math.random() * 1.1;
      } else {
        // Place a connecting floor if elevated ramp needed support
        ctx.onBotBuildPiece('floor', bot.x, bot.y, bot.z, bot.yaw);
        bot.rampCooldown = 1.15;
      }
    }

    // 2.5. Competitive Fortnite Editing: Peek-edit blocking walls & ramp-edit roofs!
    if (
      bot.editCooldown <= 0 &&
      !bot.pendingResetPieceId &&
      bot.lastDamageTimer < 1.3 &&
      dist < 30 &&
      (bot.hp + bot.shield >= 55 || bot.tactic === 'push' || bot.tactic === 'high_ground')
    ) {
      const edited = ctx.onBotTryEdit(bot, targetX, targetY, targetZ);
      if (edited) {
        bot.pendingResetPieceId = edited.pieceId;
        bot.pendingResetTimer = 1.25 + Math.random() * 0.65;
        bot.editCooldown = 2.0 + Math.random() * 1.1;
        bot.fireCooldown = Math.min(bot.fireCooldown, 0.34); // Peek & shoot right after edit confirms!
        setBotCallout(bot, `${edited.editLabel}！`, 1.4);
      } else {
        bot.editCooldown = 0.55;
      }
    }

    // 3. Pop mini-shield behind cover when low!
    if (
      bot.shield < 45 &&
      bot.shieldCharges > 0 &&
      (totalHp < 95 || bot.tactic === 'retreat' || bot.tactic === 'build_cover') &&
      bot.lastDamageTimer < 1.1
    ) {
      bot.healTimer += dt;
      if (bot.healTimer >= 1.15) {
        bot.healTimer = 0;
        bot.shieldCharges--;
        bot.shield = Math.min(MAX_SHIELD, bot.shield + 25);
        ctx.onBotHeal(bot);
        setBotCallout(bot, 'シールド回復！', 1.4);
      }
    } else {
      bot.healTimer = 0;
    }

    // Desired movement vector based on tactic (much faster, aggressive Fortnite pacing)
    let moveX = 0;
    let moveZ = 0;
    const speed = totalHp < 50 ? 7.8 : bot.tactic === 'push' || bot.tactic === 'high_ground' ? 7.3 : 6.7;

    if (bot.tactic === 'retreat' && totalHp < 65) {
      moveX = -dirX * 0.85 + rightX * bot.strafeDir * 0.7;
      moveZ = -dirZ * 0.85 + rightZ * bot.strafeDir * 0.7;
    } else if (bot.tactic === 'flank_left') {
      moveX = (dist > 10 ? dirX * 0.65 : dist < 5 ? -dirX * 0.35 : 0) - rightX * 0.9;
      moveZ = (dist > 10 ? dirZ * 0.65 : dist < 5 ? -dirZ * 0.35 : 0) - rightZ * 0.9;
    } else if (bot.tactic === 'flank_right') {
      moveX = (dist > 10 ? dirX * 0.65 : dist < 5 ? -dirX * 0.35 : 0) + rightX * 0.9;
      moveZ = (dist > 10 ? dirZ * 0.65 : dist < 5 ? -dirZ * 0.35 : 0) + rightZ * 0.9;
    } else if (bot.tactic === 'high_ground') {
      moveX = dirX * 0.9 + rightX * bot.strafeDir * 0.38;
      moveZ = dirZ * 0.9 + rightZ * bot.strafeDir * 0.38;
    } else {
      // 'push' — aggressive close-range SG pressure!
      moveX = (dist > 6.5 ? dirX * 0.95 : dist < 3.5 ? -dirX * 0.35 : 0) + rightX * bot.strafeDir * 0.55;
      moveZ = (dist > 6.5 ? dirZ * 0.95 : dist < 3.5 ? -dirZ * 0.35 : 0) + rightZ * bot.strafeDir * 0.55;
    }

    const mLen = Math.hypot(moveX, moveZ);
    if (mLen > 0.01) {
      moveX = (moveX / mLen) * speed;
      moveZ = (moveZ / mLen) * speed;
    }

    const accel = 1 - Math.exp(-12 * dt);
    bot.vx = THREE.MathUtils.lerp(bot.vx, moveX, accel);
    bot.vz = THREE.MathUtils.lerp(bot.vz, moveZ, accel);

    // Agile jump-peek & ramp climb boost
    if (bot.grounded && bot.jumpCooldown <= 0 && dist < 28 && Math.random() < 0.055) {
      bot.vy = 8.9;
      bot.grounded = false;
      bot.jumpCooldown = 1.1 + Math.random() * 1.1;
    }

    bot.vy -= 22 * dt;
    const prevY = bot.y;
    const nextX = THREE.MathUtils.clamp(bot.x + bot.vx * dt, -maxBound, maxBound);
    const nextY = bot.y + bot.vy * dt;
    const nextZ = THREE.MathUtils.clamp(bot.z + bot.vz * dt, -maxBound, maxBound);

    const col = resolvePlayerCollisions(nextX, nextY, nextZ, bot.vy, prevY, PLAYER_RADIUS, PLAYER_HEIGHT, ctx.pieces);
    bot.x = col.x;
    bot.y = col.y;
    bot.z = col.z;
    bot.vy = col.vy;
    bot.grounded = col.grounded;

    bot.group.position.set(bot.x, bot.y, bot.z);
    bot.group.rotation.y = bot.yaw;

    // Smooth walk/run/aim animation for bot
    const hSpeed = Math.hypot(bot.vx, bot.vz);
    if (hSpeed > 0.3 && bot.grounded) {
      bot.gaitPhase += dt * hSpeed * 2.2;
    }
    const amp = Math.min(1, hSpeed / 6.2);
    const swing = Math.sin(bot.gaitPhase) * amp;
    const liftL = Math.max(0, -Math.cos(bot.gaitPhase)) * amp;
    const liftR = Math.max(0, Math.cos(bot.gaitPhase)) * amp;

    bot.hips.position.y = 0.95 + Math.abs(Math.sin(bot.gaitPhase)) * 0.03 * amp;
    bot.torso.rotation.x = 0.1 * amp + Math.sin(elapsed * 2 + bot.x) * 0.015;
    bot.leftLeg.rotation.x = swing * 0.68;
    bot.rightLeg.rotation.x = -swing * 0.68;
    bot.leftShin.rotation.x = liftL * 0.78;
    bot.rightShin.rotation.x = liftR * 0.78;
    bot.leftArm.rotation.x = -0.94;
    bot.leftArm.rotation.z = 0.32;
    bot.rightArm.rotation.x = -1.2;
    bot.rightArm.rotation.z = -0.08;

    // Smart real-weapon firing: Shotgun up close (<9.5m), tight AR bursts at mid-long range!
    if (bot.fireCooldown <= 0 && dist < 44) {
      const useShotgun = dist < 9.5;
      const from = new THREE.Vector3(bot.x + rightX * 0.25, bot.y + 1.38, bot.z + rightZ * 0.25);
      // Slight lead on moving target
      const lead = useShotgun ? 0.04 : 0.08;
      const spread = useShotgun ? 0.34 : dist > 22 ? 0.36 : 0.2;
      const to = new THREE.Vector3(
        targetX + targetVx * lead + (Math.random() - 0.5) * spread,
        targetY + (Math.random() - 0.5) * spread * 0.7,
        targetZ + targetVz * lead + (Math.random() - 0.5) * spread,
      );

      if (useShotgun) {
        const dmg = Math.round(32 + Math.random() * 18);
        ctx.onBotFire(from, to, bot.id, resolvedTargetId, dmg, 'shotgun');
        bot.fireCooldown = 0.78 + Math.random() * 0.22;
        if (bot.calloutTimer <= 0) setBotCallout(bot, 'SG接近！', 0.9);
      } else {
        const dmg = Math.round(14 + Math.random() * 6);
        ctx.onBotFire(from, to, bot.id, resolvedTargetId, dmg, 'ar');
        bot.burstLeft--;
        if (bot.burstLeft <= 0) {
          bot.burstLeft = 3 + Math.floor(Math.random() * 2);
          bot.fireCooldown = 0.58 + Math.random() * 0.32;
        } else {
          bot.fireCooldown = 0.19 + Math.random() * 0.07;
        }
      }
    }

    if (bot.dirtyLabel) {
      refreshBotLabel(bot);
    }
  }
}

export function disposeBotEntity(bot: BotEntity): void {
  bot.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material?.dispose();
      }
    }
  });
  bot.labelTex.dispose();
  (bot.labelSprite.material as THREE.SpriteMaterial).dispose();
}
