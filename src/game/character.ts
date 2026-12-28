import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OutfitPreset } from './types';
import { OUTFIT_PRESETS } from './settings';

export interface CharacterAnimationState {
  moveSpeed: number; // horizontal speed m/s
  moveRight?: number; // -1 (strafe left) .. +1 (strafe right)
  moveForward?: number; // -1 (backpedal) .. +1 (forward)
  isSprinting: boolean;
  isGrounded: boolean;
  isBuilding: boolean;
  isAimingWeapon?: boolean;
  isLobby: boolean;
  isCrouching?: boolean;
  isSliding?: boolean;
}

interface ProceduralRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  blueprintRoll: THREE.Mesh;
  jacketMat: THREE.MeshStandardMaterial;
  vestMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
}

export interface LoadCustomModelOptions {
  yawOffset?: number;
}

export interface CharacterController {
  /** Independent root group holding either the default procedural humanoid or a loaded GLB/GLTF model */
  playerModelGroup: THREE.Group;
  /** Replace the character mesh at runtime with an external .glb / .gltf model URL */
  loadCustomCharacterModel: (url: string, options?: LoadCustomModelOptions) => Promise<void>;
  /** Switch procedural suit color theme live */
  setOutfitPreset: (preset: OutfitPreset) => void;
  /** Update procedural gait/lobby animations or custom AnimationMixer */
  update: (dt: number, elapsed: number, state: CharacterAnimationState) => void;
  /** Dispose geometries/materials/mixer when tearing down */
  dispose: () => void;
}

interface BoundBone {
  node: THREE.Object3D;
  restQuat: THREE.Quaternion;
  /** Model-space basis vectors transformed into the bone parent's local frame */
  axisRight: THREE.Vector3;
  axisUp: THREE.Vector3;
  axisFwd: THREE.Vector3;
}

interface CustomBoneRig {
  pelvis?: BoundBone;
  pelvisRestPos?: THREE.Vector3;
  spine?: BoundBone;
  spine1?: BoundBone;
  head?: BoundBone;
  collarL?: BoundBone;
  collarR?: BoundBone;
  upperArmL?: BoundBone;
  upperArmR?: BoundBone;
  lowerArmL?: BoundBone;
  lowerArmR?: BoundBone;
  handL?: BoundBone;
  handR?: BoundBone;
  hipL?: BoundBone;
  hipR?: BoundBone;
  kneeL?: BoundBone;
  kneeR?: BoundBone;
  footL?: BoundBone;
  footR?: BoundBone;
  tail0?: BoundBone;
}

const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatB = new THREE.Quaternion();
const _tmpQuatC = new THREE.Quaternion();
const _tmpQuatParent = new THREE.Quaternion();
const _tmpMatModelInv = new THREE.Quaternion();
const _tmpAxisX = new THREE.Vector3(1, 0, 0);
const _tmpAxisY = new THREE.Vector3(0, 1, 0);
const _tmpAxisZ = new THREE.Vector3(0, 0, 1);

function bindBoneInModelSpace(
  root: THREE.Object3D,
  node: THREE.Object3D | undefined,
): BoundBone | undefined {
  if (!node) return undefined;
  root.getWorldQuaternion(_tmpMatModelInv).invert();
  const parent = node.parent ?? root;
  parent.getWorldQuaternion(_tmpQuatParent);
  // Transform model-space axes into bone parent's local space so rotations work on any Blender/Sketchfab rig!
  const modelToParent = _tmpQuatParent.clone().invert().multiply(root.getWorldQuaternion(_tmpQuatA));
  return {
    node,
    restQuat: node.quaternion.clone(),
    axisRight: _tmpAxisX.clone().applyQuaternion(modelToParent).normalize(),
    axisUp: _tmpAxisY.clone().applyQuaternion(modelToParent).normalize(),
    axisFwd: _tmpAxisZ.clone().applyQuaternion(modelToParent).normalize(),
  };
}

function applyBoneEuler(bone: BoundBone | undefined, pitchRight: number, yawUp: number, rollFwd: number): void {
  if (!bone) return;
  _tmpQuatA.setFromAxisAngle(bone.axisRight, pitchRight);
  _tmpQuatB.setFromAxisAngle(bone.axisUp, yawUp);
  _tmpQuatC.setFromAxisAngle(bone.axisFwd, rollFwd);
  bone.node.quaternion.copy(_tmpQuatB).multiply(_tmpQuatA).multiply(_tmpQuatC).multiply(bone.restQuat);
}

function findCustomBoneRig(model: THREE.Object3D): CustomBoneRig | null {
  let pelvis: THREE.Object3D | undefined;
  let spine: THREE.Object3D | undefined;
  let spine1: THREE.Object3D | undefined;
  let head: THREE.Object3D | undefined;
  let collarL: THREE.Object3D | undefined;
  let collarR: THREE.Object3D | undefined;
  let upperArmL: THREE.Object3D | undefined;
  let upperArmR: THREE.Object3D | undefined;
  let lowerArmL: THREE.Object3D | undefined;
  let lowerArmR: THREE.Object3D | undefined;
  let handL: THREE.Object3D | undefined;
  let handR: THREE.Object3D | undefined;
  let hipL: THREE.Object3D | undefined;
  let hipR: THREE.Object3D | undefined;
  let kneeL: THREE.Object3D | undefined;
  let kneeR: THREE.Object3D | undefined;
  let footL: THREE.Object3D | undefined;
  let footR: THREE.Object3D | undefined;
  let tail0: THREE.Object3D | undefined;

  model.traverse((obj) => {
    const n = obj.name.toLowerCase();
    if (!pelvis && /pelvis|hips/.test(n)) pelvis = obj;
    else if (!spine && /spine_0|^spine$/.test(n)) spine = obj;
    else if (!spine1 && /spine_1|spine1|spine2/.test(n)) spine1 = obj;
    else if (!head && /bip_head|^head$|^head_/.test(n)) head = obj;
    else if (!collarL && /collar_l|clavicle_l/.test(n)) collarL = obj;
    else if (!collarR && /collar_r|clavicle_r/.test(n)) collarR = obj;
    else if (!upperArmL && /upperarm_l|leftarm|leftupperarm/.test(n)) upperArmL = obj;
    else if (!upperArmR && /upperarm_r|rightarm|rightupperarm/.test(n)) upperArmR = obj;
    else if (!lowerArmL && /lowerarm_l|leftforearm/.test(n)) lowerArmL = obj;
    else if (!lowerArmR && /lowerarm_r|rightforearm/.test(n)) lowerArmR = obj;
    else if (!handL && /bip_hand_l|lefthand/.test(n)) handL = obj;
    else if (!handR && /bip_hand_r|righthand/.test(n)) handR = obj;
    else if (!hipL && /bip_hip_l|leftupleg/.test(n)) hipL = obj;
    else if (!hipR && /bip_hip_r|rightupleg/.test(n)) hipR = obj;
    else if (!kneeL && /bip_knee_l|leftleg/.test(n)) kneeL = obj;
    else if (!kneeR && /bip_knee_r|rightleg/.test(n)) kneeR = obj;
    else if (!footL && /bip_foot_l|leftfoot/.test(n)) footL = obj;
    else if (!footR && /bip_foot_r|rightfoot/.test(n)) footR = obj;
    else if (!tail0 && /^tail_0/.test(n)) tail0 = obj;
  });

  if (!pelvis && !hipL && !upperArmL) return null;
  model.updateMatrixWorld(true);
  const rig: CustomBoneRig = {
    pelvis: bindBoneInModelSpace(model, pelvis),
    pelvisRestPos: pelvis ? pelvis.position.clone() : undefined,
    spine: bindBoneInModelSpace(model, spine),
    spine1: bindBoneInModelSpace(model, spine1),
    head: bindBoneInModelSpace(model, head),
    collarL: bindBoneInModelSpace(model, collarL),
    collarR: bindBoneInModelSpace(model, collarR),
    upperArmL: bindBoneInModelSpace(model, upperArmL),
    upperArmR: bindBoneInModelSpace(model, upperArmR),
    lowerArmL: bindBoneInModelSpace(model, lowerArmL),
    lowerArmR: bindBoneInModelSpace(model, lowerArmR),
    handL: bindBoneInModelSpace(model, handL),
    handR: bindBoneInModelSpace(model, handR),
    hipL: bindBoneInModelSpace(model, hipL),
    hipR: bindBoneInModelSpace(model, hipR),
    kneeL: bindBoneInModelSpace(model, kneeL),
    kneeR: bindBoneInModelSpace(model, kneeR),
    footL: bindBoneInModelSpace(model, footL),
    footR: bindBoneInModelSpace(model, footR),
    tail0: bindBoneInModelSpace(model, tail0),
  };
  return rig;
}

const TARGET_CHARACTER_HEIGHT = 1.8;

function enableShadowCascade(object: THREE.Object3D): void {
  object.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Builds a realistic-proportioned (1.80m tall, feet flush at Y=0) articulated humanoid
 * placeholder model with distinct silhouette parts and varied PBR materials.
 */
function buildDefaultHumanoidRig(): ProceduralRig {
  const root = new THREE.Group();
  root.name = 'DefaultHumanoidCharacter';

  // Varied PBR materials (roughness diff >= 0.25 between adjacent armor/fabric/visor)
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfb18b, roughness: 0.65, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.82, metalness: 0.0 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.78, metalness: 0.05 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x273240, roughness: 0.52, metalness: 0.22 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.35 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.86, metalness: 0.0 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.74, metalness: 0.1 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.12,
    metalness: 0.78,
    emissive: 0x0369a1,
    emissiveIntensity: 0.35,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.82 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x3f4c5e, roughness: 0.68, metalness: 0.15 });
  const blueprintMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.28,
    metalness: 0.1,
    emissive: 0x0284c7,
    emissiveIntensity: 0.4,
  });

  // Grounding math (total = 1.80m, boot bottom sits cleanly at Y = 0)
  // Hips pivot at Y = 0.96
  const hips = new THREE.Group();
  hips.position.set(0, 0.96, 0);
  root.add(hips);

  // Pelvis & Utility Belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), pantsMat);
  pelvis.position.set(0, 0.02, 0);
  hips.add(pelvis);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.055, 0.22), bootMat);
  belt.position.set(0, 0.09, 0);
  hips.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.03), metalMat);
  buckle.position.set(0, 0.09, -0.115); // facing -Z (forward)
  hips.add(buckle);

  // Torso group pivoted at waist (relative to hips)
  const torso = new THREE.Group();
  torso.position.set(0, 0.11, 0);
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.22), jacketMat);
  chest.position.set(0, 0.24, 0);
  torso.add(chest);

  // Tactical Vest overlay
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.32, 0.25), vestMat);
  vest.position.set(0, 0.25, 0);
  torso.add(vest);

  // Amber Shoulder Stripes & Chest Trim (distinct athletic silhouette)
  const shoulderGuardL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.23), accentMat);
  shoulderGuardL.position.set(-0.22, 0.42, 0);
  torso.add(shoulderGuardL);

  const shoulderGuardR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.23), accentMat);
  shoulderGuardR.position.set(0.22, 0.42, 0);
  torso.add(shoulderGuardR);

  const chestAccent = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.025), accentMat);
  chestAccent.position.set(0, 0.33, -0.13);
  torso.add(chestAccent);

  // Creative Builder Backpack (visible from TPS camera behind character)
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.14), packMat);
  backpack.position.set(0, 0.27, 0.18);
  torso.add(backpack);

  const packLatch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.03), accentMat);
  packLatch.position.set(0, 0.31, 0.255);
  torso.add(packLatch);

  // Blueprint glowing tube strapped diagonally onto pack
  const blueprintRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.4, 12), blueprintMat);
  blueprintRoll.position.set(0.02, 0.33, 0.26);
  blueprintRoll.rotation.z = 0.68;
  torso.add(blueprintRoll);

  // Collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.07, 12), vestMat);
  collar.position.set(0, 0.48, 0);
  torso.add(collar);

  // Head group (top of head ~ 1.80m world Y: 0.96 + 0.11 + 0.51 + 0.22 = 1.80m)
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.09, 10), skinMat);
  neck.position.set(0, 0.02, 0);
  head.add(neck);

  const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.22, 0.22), skinMat);
  cranium.position.set(0, 0.15, 0);
  head.add(cranium);

  // Styled Hair / Headband
  const hairCap = new THREE.Mesh(new THREE.BoxGeometry(0.228, 0.1, 0.24), hairMat);
  hairCap.position.set(0, 0.23, 0.01);
  head.add(hairCap);

  const hairSweep = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.06, 0.11), hairMat);
  hairSweep.position.set(0, 0.255, -0.08);
  hairSweep.rotation.x = -0.25;
  head.add(hairSweep);

  const headband = new THREE.Mesh(new THREE.BoxGeometry(0.224, 0.032, 0.236), accentMat);
  headband.position.set(0, 0.205, 0);
  head.add(headband);

  // Tactical Visor Glasses (faces -Z)
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.058, 0.035), visorMat);
  visor.position.set(0, 0.155, -0.112);
  head.add(visor);

  // Articulated Arms
  const makeArm = (side: -1 | 1): { arm: THREE.Group; forearm: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.24, 0.41, 0);
    torso.add(arm);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.24, 6, 12), jacketMat);
    upper.position.set(0, -0.15, 0);
    arm.add(upper);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), jacketMat);
    elbowCap.position.set(0, -0.29, 0);
    arm.add(elbowCap);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.29, 0);
    arm.add(forearm);

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.21, 6, 12), skinMat);
    lower.position.set(0, -0.13, 0);
    forearm.add(lower);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.055, 0.05, 10), vestMat);
    cuff.position.set(0, -0.02, 0);
    forearm.add(cuff);

    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.095, 0.088), bootMat);
    glove.position.set(0, -0.26, 0);
    forearm.add(glove);

    return { arm, forearm };
  };

  const { arm: leftArm, forearm: leftForearm } = makeArm(-1);
  const { arm: rightArm, forearm: rightForearm } = makeArm(1);

  // Articulated Legs (total length from hips Y=0.96 down to Y=0.0)
  const makeLeg = (side: -1 | 1): { leg: THREE.Group; shin: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.105, -0.04, 0); // Y = 0.92 world
    hips.add(leg);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.084, 0.3, 6, 12), pantsMat);
    thigh.position.set(0, -0.21, 0);
    leg.add(thigh);

    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.074, 10, 8), pantsMat);
    kneeJoint.position.set(0, -0.43, 0);
    leg.add(kneeJoint);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.105, 0.055), vestMat);
    kneePad.position.set(0, -0.43, -0.068);
    leg.add(kneePad);

    const shin = new THREE.Group();
    shin.position.set(0, -0.43, 0); // Y = 0.49 world
    leg.add(shin);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.27, 6, 12), pantsMat);
    calf.position.set(0, -0.18, 0);
    shin.add(calf);

    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.142, 0.14, 0.168), bootMat);
    bootUpper.position.set(0, -0.37, 0.01);
    shin.add(bootUpper);

    // Boot sole rests flush at world Y = 0 (0.92 - 0.43 - 0.49 = 0.00)
    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.06, 0.248), bootMat);
    bootSole.position.set(0, -0.46, -0.04);
    shin.add(bootSole);

    const bootAccent = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.025, 0.082), accentMat);
    bootAccent.position.set(0, -0.42, -0.112);
    shin.add(bootAccent);

    return { leg, shin };
  };

  const { leg: leftLeg, shin: leftShin } = makeLeg(-1);
  const { leg: rightLeg, shin: rightShin } = makeLeg(1);

  enableShadowCascade(root);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftForearm,
    rightForearm,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    blueprintRoll,
    jacketMat,
    vestMat,
    accentMat,
    pantsMat,
    visorMat,
  };
}

function disposeHierarchy(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material?.dispose();
      }
    }
  });
}

/**
 * Creates the independent character controller managing `playerModelGroup`
 * and `loadCustomCharacterModel(url)` for future GLB/GLTF drop-in replacement.
 */
export function createCharacterController(): CharacterController {
  const playerModelGroup = new THREE.Group();
  playerModelGroup.name = 'playerModelGroup';

  const gltfLoader = new GLTFLoader();
  let defaultRig: ProceduralRig | null = buildDefaultHumanoidRig();
  let customBoneRig: CustomBoneRig | null = null;
  let customRigNeedsSnap = false;
  let customAnimState = {
    hipDrop: 0,
    hipRoll: 0,
    hipYaw: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    torsoRoll: 0,
    headPitch: 0,
    headYaw: 0,
    collarRoll: 0,
    legPitchL: 0,
    legPitchR: 0,
    kneeL: 0,
    kneeR: 0,
    footL: 0,
    footR: 0,
    armPitchL: 0,
    armPitchR: 0,
    armRollL: -0.58,
    armRollR: 0.58,
    elbowL: -0.34,
    elbowR: -0.34,
    tailSway: 0,
  };
  let activeModel: THREE.Object3D = defaultRig.root;
  let mixer: THREE.AnimationMixer | null = null;
  let actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    jump?: THREE.AnimationAction;
    fallback?: THREE.AnimationAction;
  } = {};
  let gaitPhase = 0;

  playerModelGroup.add(activeModel);

  const clearCurrentModel = (): void => {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(activeModel);
      mixer = null;
    }
    actions = {};
    customBoneRig = null;
    playerModelGroup.remove(activeModel);
    disposeHierarchy(activeModel);
    defaultRig = null;
  };

  /**
   * Loads an external .glb / .gltf character model, automatically scales it to
   * ~1.8m height, grounds its feet at Y=0, applies castShadow/receiveShadow to
   * all meshes, and initializes AnimationMixer playback (or procedural bone animation).
   */
  const loadCustomCharacterModel = async (
    url: string,
    options?: LoadCustomModelOptions,
  ): Promise<void> => {
    const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
      (resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      },
    );

    const model = gltf.scene;
    const pivot = new THREE.Group();
    pivot.name = 'CustomCharacterPivot';
    if (options?.yawOffset) {
      model.rotation.y = options.yawOffset;
    }
    pivot.add(model);
    pivot.updateMatrixWorld(true);

    // 1. Measure raw bounds and auto-scale to TARGET_CHARACTER_HEIGHT (~1.8m)
    const rawBox = new THREE.Box3().setFromObject(pivot);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const height = Math.max(rawSize.y, 0.001);
    const scaleFactor = TARGET_CHARACTER_HEIGHT / height;
    pivot.scale.setScalar(scaleFactor);

    // 2. Recompute scaled bounds to center X/Z and ground feet flush at Y = 0
    pivot.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(pivot);
    const center = scaledBox.getCenter(new THREE.Vector3());
    pivot.position.x -= center.x;
    pivot.position.z -= center.z;
    pivot.position.y -= scaledBox.min.y;

    // 3. Apply castShadow / receiveShadow to every mesh inside the loaded model
    enableShadowCascade(pivot);

    // 4. Swap into playerModelGroup
    clearCurrentModel();
    activeModel = pivot;
    playerModelGroup.add(pivot);

    // 5. Initialize AnimationMixer if embedded animation clips exist, else bind procedural humanoid rig
    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) {
        const name = clip.name.toLowerCase();
        const action = mixer.clipAction(clip);
        if (!actions.idle && /idle|stand|breath/.test(name)) {
          actions.idle = action;
        } else if (!actions.run && /run|sprint|jog/.test(name)) {
          actions.run = action;
        } else if (!actions.walk && /walk|move/.test(name)) {
          actions.walk = action;
        } else if (!actions.jump && /jump|air|fall/.test(name)) {
          actions.jump = action;
        }
      }
      if (!actions.idle && !actions.walk && !actions.run) {
        actions.fallback = mixer.clipAction(gltf.animations[0]);
        actions.fallback.play();
      } else {
        actions.idle?.play();
        actions.walk?.play();
        actions.run?.play();
        actions.jump?.play();
      }
    } else {
      customBoneRig = findCustomBoneRig(model);
      customRigNeedsSnap = true;
    }
  };

  const update = (dt: number, elapsed: number, state: CharacterAnimationState): void => {
    // Custom GLTF AnimationMixer update & speed-based cross-weighting
    if (mixer) {
      mixer.update(dt);
      if (!actions.fallback) {
        const speed = state.moveSpeed;
        const wJump = !state.isGrounded && actions.jump ? 1 : 0;
        const wRun = wJump ? 0 : speed > 5.8 && actions.run ? 1 : 0;
        const wWalk = wJump || wRun ? 0 : speed > 0.35 && actions.walk ? 1 : 0;
        const wIdle = wJump || wRun || wWalk ? 0 : actions.idle ? 1 : 0;
        actions.idle?.setEffectiveWeight(wIdle);
        actions.walk?.setEffectiveWeight(wWalk);
        actions.run?.setEffectiveWeight(wRun);
        actions.jump?.setEffectiveWeight(wJump);
      }
      return;
    }

    // Smooth Fortnite-authentic procedural skeletal animation for rigged GLB models (ZERO T-pose feel!)
    if (customBoneRig) {
      const moving = state.moveSpeed > 0.25;
      if (moving && state.isGrounded) {
        gaitPhase += dt * state.moveSpeed * (state.isSprinting ? 1.85 : 2.15);
      }
      const amp = moving ? Math.min(1, state.moveSpeed / (state.isSprinting ? 9.2 : 5.8)) : 0;
      const swing = Math.sin(gaitPhase) * amp;
      const swingCos = Math.cos(gaitPhase) * amp;
      const doubleBob = Math.cos(gaitPhase * 2) * amp;
      const liftL = Math.max(0, -swingCos);
      const liftR = Math.max(0, swingCos);
      const strafeLean = (state.moveRight ?? 0) * -0.09 * amp;
      const fwdDir = state.moveForward ?? 1;
      const dampK = customRigNeedsSnap ? 1 : 1 - Math.exp(-15 * dt);
      customRigNeedsSnap = false;

      let tHipDrop = 0;
      let tHipRoll = 0;
      let tHipYaw = 0;
      let tTorsoPitch = 0;
      let tTorsoYaw = 0;
      let tTorsoRoll = strafeLean;
      let tHeadPitch = 0;
      let tHeadYaw = 0;
      let tCollarRoll = -0.09;
      let tLegL = 0;
      let tLegR = 0;
      let tKneeL = -0.04;
      let tKneeR = -0.04;
      let tFootL = 0.04;
      let tFootR = 0.04;
      let tArmL = 0.06;
      let tArmR = 0.06;
      let tArmRollL = -0.6;
      let tArmRollR = 0.6;
      let tElbowL = -0.34;
      let tElbowR = -0.34;
      let tTailSway = Math.sin(elapsed * 2.1) * 0.12;

      if (state.isLobby) {
        const breath = Math.sin(elapsed * 1.9);
        const shift = Math.sin(elapsed * 0.65);
        tHipDrop = -breath * 0.008;
        tHipRoll = shift * 0.035;
        tTorsoPitch = breath * 0.018;
        tTorsoYaw = shift * 0.06;
        tTorsoRoll = -shift * 0.025;
        tHeadYaw = Math.sin(elapsed * 0.5) * 0.11;
        tHeadPitch = -0.02 + breath * 0.018;
        tCollarRoll = -0.11;
        // Completely eliminate A/T-pose flare — relaxed arms right beside hips with natural elbow bend!
        tArmRollL = -0.62;
        tArmRollR = 0.62;
        tArmL = 0.08 + breath * 0.025;
        tArmR = 0.04 + breath * 0.02;
        tElbowL = -0.38;
        tElbowR = -0.46;
        tKneeL = -0.05;
        tKneeR = -0.03;
      } else if (state.isSliding && state.isGrounded) {
        tHipDrop = 0.34;
        tHipRoll = 0.08;
        tTorsoPitch = 0.34;
        tTorsoYaw = 0.16;
        tHeadPitch = -0.26;
        tCollarRoll = -0.06;
        tLegL = 0.98;
        tKneeL = -0.18;
        tFootL = -0.25;
        tLegR = -0.28;
        tKneeR = -1.08;
        tFootR = 0.32;
        tArmL = 0.25;
        tArmR = -0.2;
        tArmRollL = -0.35;
        tArmRollR = 0.35;
        tElbowL = -0.48;
        tElbowR = -0.58;
        tTailSway = 0.22;
      } else if (!state.isGrounded) {
        tHipDrop = -0.03;
        tTorsoPitch = -0.14;
        tCollarRoll = -0.05;
        tLegL = 0.52;
        tKneeL = -0.78;
        tFootL = 0.28;
        tLegR = -0.24;
        tKneeR = -0.56;
        tFootR = 0.36;
        tArmL = 0.52;
        tArmR = 0.34;
        tArmRollL = -0.36;
        tArmRollR = 0.36;
        tElbowL = -0.68;
        tElbowR = -0.58;
        tTailSway = Math.sin(elapsed * 5.0) * 0.24;
      } else if (state.isCrouching) {
        const cs = moving ? swing * 0.36 : 0;
        tHipDrop = 0.22 + (moving ? Math.abs(doubleBob) * 0.015 : 0);
        tHipRoll = swing * 0.04;
        tTorsoPitch = -0.32;
        tTorsoYaw = swing * 0.09;
        tHeadPitch = 0.24;
        tCollarRoll = -0.1;
        tLegL = 0.56 - cs;
        tLegR = 0.56 + cs;
        tKneeL = -0.9 - liftL * 0.25;
        tKneeR = -0.9 - liftR * 0.25;
        tFootL = 0.36;
        tFootR = 0.36;
        tArmRollL = -0.56;
        tArmRollR = 0.56;
        tArmL = state.isAimingWeapon ? 0.68 : state.isBuilding ? 0.52 : 0.26 + cs * 0.5;
        tArmR = state.isAimingWeapon ? 0.92 : state.isBuilding ? 0.72 : 0.26 - cs * 0.5;
        tElbowL = state.isAimingWeapon ? -0.95 : -0.62;
        tElbowR = state.isAimingWeapon ? -0.82 : -0.65;
      } else if (moving) {
        // Authentic Fortnite elastic stride with hip drop on contact, counter-twist, knee drive & bent elbows!
        const dirSign = fwdDir < -0.2 ? -1 : 1;
        const stride = state.isSprinting ? 0.74 : 0.54;
        const hipDropWalk = (1 - Math.abs(swing)) * 0.032 * amp;
        tHipDrop = -0.01 + hipDropWalk;
        tHipRoll = swing * 0.055;
        tHipYaw = -swing * 0.1 * dirSign;
        tTorsoPitch = state.isSprinting ? -0.2 : -0.07;
        tTorsoYaw = swing * 0.13 * dirSign;
        tHeadPitch = state.isSprinting ? 0.13 : 0.04;
        tHeadYaw = -swing * 0.06;
        tCollarRoll = -0.1;

        tLegL = -swing * stride * dirSign;
        tLegR = swing * stride * dirSign;
        // Crisp bent knee lift on forward swing and trailing push-off on back swing
        tKneeL = -(liftL * (state.isSprinting ? 0.92 : 0.64) + Math.max(0, swing * dirSign) * 0.28);
        tKneeR = -(liftR * (state.isSprinting ? 0.92 : 0.64) + Math.max(0, -swing * dirSign) * 0.28);
        tFootL = liftL * 0.28 - Math.max(0, swing * dirSign) * 0.22;
        tFootR = liftR * 0.28 - Math.max(0, -swing * dirSign) * 0.22;

        if (state.isAimingWeapon) {
          // Tactical rifle combat stance while running (arms tucked cleanly beside torso, zero flare!)
          tArmRollL = -0.65;
          tArmRollR = 0.63;
          tArmL = 0.22 + swing * 0.12;
          tArmR = 0.3 - swing * 0.1;
          tElbowL = -0.72;
          tElbowR = -0.78;
        } else if (state.isBuilding) {
          tArmRollL = -0.62;
          tArmRollR = 0.6;
          tArmL = 0.18 + swing * 0.18;
          tArmR = 0.26 + swingCos * 0.08;
          tElbowL = -0.58;
          tElbowR = -0.68;
        } else {
          // Athletic Fortnite run arm swing with bent elbows
          tArmRollL = -0.62;
          tArmRollR = 0.62;
          tArmL = swing * (state.isSprinting ? 0.72 : 0.48) * dirSign;
          tArmR = -swing * (state.isSprinting ? 0.72 : 0.48) * dirSign;
          tElbowL = -0.56 - Math.max(0, swing * dirSign) * 0.45;
          tElbowR = -0.56 - Math.max(0, -swing * dirSign) * 0.45;
        }
        tTailSway = swing * 0.28;
      } else {
        const breath = Math.sin(elapsed * 2.1);
        tHipDrop = -breath * 0.006;
        tHipRoll = Math.sin(elapsed * 0.8) * 0.015;
        tTorsoPitch = breath * 0.012;
        tCollarRoll = -0.11;
        if (state.isAimingWeapon) {
          tArmRollL = -0.65;
          tArmRollR = 0.63;
          tArmL = 0.2 + breath * 0.015;
          tArmR = 0.28 + breath * 0.015;
          tElbowL = -0.7;
          tElbowR = -0.76;
        } else if (state.isBuilding) {
          tArmRollL = -0.62;
          tArmRollR = 0.6;
          tArmL = 0.14;
          tArmR = 0.22;
          tElbowL = -0.56;
          tElbowR = -0.64;
        } else {
          tArmL = 0.06 + breath * 0.015;
          tArmR = 0.06 + breath * 0.015;
          tArmRollL = -0.64;
          tArmRollR = 0.64;
          tElbowL = -0.4;
          tElbowR = -0.4;
        }
      }

      const s = customAnimState;
      s.hipDrop = THREE.MathUtils.lerp(s.hipDrop, tHipDrop, dampK);
      s.hipRoll = THREE.MathUtils.lerp(s.hipRoll, tHipRoll, dampK);
      s.hipYaw = THREE.MathUtils.lerp(s.hipYaw, tHipYaw, dampK);
      s.torsoPitch = THREE.MathUtils.lerp(s.torsoPitch, tTorsoPitch, dampK);
      s.torsoYaw = THREE.MathUtils.lerp(s.torsoYaw, tTorsoYaw, dampK);
      s.torsoRoll = THREE.MathUtils.lerp(s.torsoRoll, tTorsoRoll, dampK);
      s.headPitch = THREE.MathUtils.lerp(s.headPitch, tHeadPitch, dampK);
      s.headYaw = THREE.MathUtils.lerp(s.headYaw, tHeadYaw, dampK);
      s.collarRoll = THREE.MathUtils.lerp(s.collarRoll, tCollarRoll, dampK);
      s.legPitchL = THREE.MathUtils.lerp(s.legPitchL, tLegL, dampK);
      s.legPitchR = THREE.MathUtils.lerp(s.legPitchR, tLegR, dampK);
      s.kneeL = THREE.MathUtils.lerp(s.kneeL, tKneeL, dampK);
      s.kneeR = THREE.MathUtils.lerp(s.kneeR, tKneeR, dampK);
      s.footL = THREE.MathUtils.lerp(s.footL, tFootL, dampK);
      s.footR = THREE.MathUtils.lerp(s.footR, tFootR, dampK);
      s.armPitchL = THREE.MathUtils.lerp(s.armPitchL, tArmL, dampK);
      s.armPitchR = THREE.MathUtils.lerp(s.armPitchR, tArmR, dampK);
      s.armRollL = THREE.MathUtils.lerp(s.armRollL, tArmRollL, dampK);
      s.armRollR = THREE.MathUtils.lerp(s.armRollR, tArmRollR, dampK);
      s.elbowL = THREE.MathUtils.lerp(s.elbowL, tElbowL, dampK);
      s.elbowR = THREE.MathUtils.lerp(s.elbowR, tElbowR, dampK);
      s.tailSway = THREE.MathUtils.lerp(s.tailSway, tTailSway, dampK);

      if (customBoneRig.pelvis && customBoneRig.pelvisRestPos) {
        customBoneRig.pelvis.node.position.y = customBoneRig.pelvisRestPos.y - s.hipDrop;
      }
      applyBoneEuler(customBoneRig.pelvis, 0, s.hipYaw, s.hipRoll);
      applyBoneEuler(customBoneRig.spine, s.torsoPitch * 0.6, s.torsoYaw * 0.6, s.torsoRoll * 0.6);
      applyBoneEuler(customBoneRig.spine1, s.torsoPitch * 0.45, s.torsoYaw * 0.45, s.torsoRoll * 0.45);
      applyBoneEuler(customBoneRig.head, s.headPitch, s.headYaw, 0);
      applyBoneEuler(customBoneRig.collarL, 0, 0, s.collarRoll);
      applyBoneEuler(customBoneRig.collarR, 0, 0, -s.collarRoll);
      applyBoneEuler(customBoneRig.hipL, s.legPitchL, 0, -0.02);
      applyBoneEuler(customBoneRig.hipR, s.legPitchR, 0, 0.02);
      applyBoneEuler(customBoneRig.kneeL, s.kneeL, 0, 0);
      applyBoneEuler(customBoneRig.kneeR, s.kneeR, 0, 0);
      applyBoneEuler(customBoneRig.footL, s.footL, 0, 0);
      applyBoneEuler(customBoneRig.footR, s.footR, 0, 0);
      applyBoneEuler(customBoneRig.upperArmL, s.armPitchL, 0, s.armRollL);
      applyBoneEuler(customBoneRig.upperArmR, s.armPitchR, 0, s.armRollR);
      applyBoneEuler(customBoneRig.lowerArmL, s.elbowL, 0, 0);
      applyBoneEuler(customBoneRig.lowerArmR, s.elbowR, 0, 0);
      applyBoneEuler(customBoneRig.handL, 0.14, 0, 0);
      applyBoneEuler(customBoneRig.handR, 0.14, 0, 0);
      applyBoneEuler(customBoneRig.tail0, 0, s.tailSway, 0);
      return;
    }

    // Default articulated procedural humanoid animation
    const rig = defaultRig;
    if (!rig) return;

    const dampK = 1 - Math.exp(-12 * dt);

    if (state.isLobby) {
      // Confident relaxed lobby stance with subtle breathing & head scan
      const breath = Math.sin(elapsed * 2.1);
      rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.96 + breath * 0.012, dampK);
      rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, 0.02 + breath * 0.018, dampK);
      rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, Math.sin(elapsed * 0.7) * 0.06, dampK);
      rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, Math.sin(elapsed * 0.55) * 0.14, dampK);
      rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, -0.02 + breath * 0.02, dampK);

      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0.08 + breath * 0.02, dampK);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.14, dampK);
      rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.32, dampK);

      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.12 + breath * 0.02, dampK);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.18, dampK);
      rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.45, dampK);

      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.04, dampK);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.06, dampK);
      rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.06, dampK);
      rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.06, dampK);
      rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, 0.05, dampK);
      rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, 0.05, dampK);
      return;
    }

    // Distance-synced gait so feet don't skate when decelerating
    const moving = state.moveSpeed > 0.25;
    if (moving && state.isGrounded) {
      gaitPhase += dt * state.moveSpeed * (state.isSprinting ? 1.8 : 2.15);
    }

    const amp = moving ? Math.min(1, state.moveSpeed / (state.isSprinting ? 9 : 6)) : 0;
    const swing = Math.sin(gaitPhase) * amp;
    const liftL = Math.max(0, -Math.cos(gaitPhase)) * amp;
    const liftR = Math.max(0, Math.cos(gaitPhase)) * amp;

    if (state.isSliding && state.isGrounded) {
      // Dynamic low Fortnite power-slide pose (back leaned, front leg extended, trailing knee tucked)
      const slideK = 1 - Math.exp(-16 * dt);
      rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.52, slideK);
      rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, -0.46, slideK);
      rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, 0.16, slideK);
      rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0.34, slideK);
      rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, -0.14, slideK);

      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -1.28, slideK);
      rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, 0.18, slideK);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.35, slideK);
      rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, 1.32, slideK);
      rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.08, slideK);
      rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.14, slideK);

      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.35, slideK);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.58, slideK);
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0.25, slideK);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.52, slideK);
      rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.42, slideK);
      rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.55, slideK);
    } else if (!state.isGrounded) {
      // Airborne jump tuck pose
      rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.99, dampK);
      rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, 0.14, dampK);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.45, dampK);
      rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, 0.65, dampK);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.28, dampK);
      rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, 0.45, dampK);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.65, dampK);
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.45, dampK);
      rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.5, dampK);
      rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.5, dampK);
    } else if (state.isCrouching) {
      // Low tactical crouch stance (knees bent, compact silhouette)
      const crouchStride = moving ? 0.36 : 0;
      const crouchSwing = Math.sin(gaitPhase) * crouchStride;
      const crouchBob = moving ? Math.abs(Math.sin(gaitPhase)) * 0.025 : Math.sin(elapsed * 2.2) * 0.006;
      rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.72 + crouchBob, dampK);
      rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, 0.34, dampK);
      rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, crouchSwing * 0.08, dampK);
      rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, -0.28, dampK);
      rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, 0, dampK);

      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.62 + crouchSwing, dampK);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.62 - crouchSwing, dampK);
      rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, 0.96, dampK);
      rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, 0.96, dampK);
      rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.08, dampK);
      rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.08, dampK);

      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, state.isBuilding ? -0.62 : -0.32, dampK);
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, state.isBuilding ? -0.82 : -0.36, dampK);
      rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.65, dampK);
      rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.68, dampK);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.1, dampK);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.1, dampK);
    } else if (moving) {
      const stride = state.isSprinting ? 0.78 : 0.56;
      const bob = Math.abs(Math.sin(gaitPhase)) * 0.048 * amp;
      rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.955 + bob, dampK);
      rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, state.isSprinting ? 0.22 : 0.09, dampK);
      rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, swing * 0.11, dampK);
      rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, state.isSprinting ? -0.14 : -0.05, dampK);
      rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, -swing * 0.08, dampK);

      rig.leftLeg.rotation.x = swing * stride;
      rig.rightLeg.rotation.x = -swing * stride;
      rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, 0, dampK);
      rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0, dampK);
      rig.leftShin.rotation.x = liftL * 0.58;
      rig.rightShin.rotation.x = liftR * 0.58;

      if (state.isBuilding) {
        // Right arm raised holding blueprint pose while running
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.82, dampK);
        rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.78, dampK);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.58 - swing * 0.2, dampK);
        rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.68, dampK);
      } else {
        rig.leftArm.rotation.x = -swing * (stride * 0.72);
        rig.rightArm.rotation.x = swing * (stride * 0.72);
        rig.leftForearm.rotation.x = -0.35 - liftR * 0.25;
        rig.rightForearm.rotation.x = -0.35 - liftL * 0.25;
      }
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.08, dampK);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.08, dampK);
    } else {
      // Idle stance in-game
      const breath = Math.sin(elapsed * 2.4);
      rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.96 + breath * 0.008, dampK);
      rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, breath * 0.014, dampK);
      rig.torso.rotation.y = THREE.MathUtils.lerp(rig.torso.rotation.y, 0, dampK);
      rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0, dampK);
      rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, 0, dampK);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, dampK);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, dampK);
      rig.leftLeg.rotation.z = THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.04, dampK);
      rig.rightLeg.rotation.z = THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.04, dampK);
      rig.leftShin.rotation.x = THREE.MathUtils.lerp(rig.leftShin.rotation.x, 0.03, dampK);
      rig.rightShin.rotation.x = THREE.MathUtils.lerp(rig.rightShin.rotation.x, 0.03, dampK);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.1, dampK);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.1, dampK);

      if (state.isBuilding) {
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.78, dampK);
        rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.82, dampK);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.52, dampK);
        rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.68, dampK);
      } else {
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0.04 + breath * 0.015, dampK);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0.04 + breath * 0.015, dampK);
        rig.leftForearm.rotation.x = THREE.MathUtils.lerp(rig.leftForearm.rotation.x, -0.22, dampK);
        rig.rightForearm.rotation.x = THREE.MathUtils.lerp(rig.rightForearm.rotation.x, -0.22, dampK);
      }
    }
  };

  // Expose globally as requested so external tools/future scripts can swap models easily
  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      playerModelGroup?: THREE.Group;
      loadCustomCharacterModel?: (url: string) => Promise<void>;
    };
    win.playerModelGroup = playerModelGroup;
    win.loadCustomCharacterModel = loadCustomCharacterModel;
  }

  const setOutfitPreset = (preset: OutfitPreset): void => {
    const rig = defaultRig;
    if (!rig) return;
    const theme = OUTFIT_PRESETS.find((p) => p.id === preset) ?? OUTFIT_PRESETS[0];
    rig.jacketMat.color.setHex(theme.jacket);
    rig.vestMat.color.setHex(theme.vest);
    rig.accentMat.color.setHex(theme.accentHex);
    rig.pantsMat.color.setHex(theme.pants);
    rig.visorMat.color.setHex(theme.visor);
    rig.visorMat.emissive.setHex(theme.visor);
  };

  return {
    playerModelGroup,
    loadCustomCharacterModel,
    setOutfitPreset,
    update,
    dispose: () => {
      clearCurrentModel();
    },
  };
}
