import * as THREE from "three";
import type { Profile, Project } from "../types";
import type { StudioTextures } from "./textures";

export type StudioPaletteId = "warm_atelier" | "obsidian_studio" | "botanical_brass";

export interface StudioPalette {
  id: StudioPaletteId;
  label: string;
  skyHex: number;
  floorHex: number;
  woodTintHex: number;
  metalHex: number;
  brassHex: number;
  accentHex: number;
  completedHex: number;
  inProgressHex: number;
  plannedHex: number;
}

export const STUDIO_PALETTES: Record<StudioPaletteId, StudioPalette> = {
  warm_atelier: {
    id: "warm_atelier",
    label: "Warm Atelier",
    skyHex: 0xede7dc,
    floorHex: 0xe3dbce,
    woodTintHex: 0xfff3e2,
    metalHex: 0x3b4859,
    brassHex: 0xc2934b,
    accentHex: 0x2c5c8f,
    completedHex: 0x2b7a5b,
    inProgressHex: 0x2c5c8f,
    plannedHex: 0x8b6f47,
  },
  obsidian_studio: {
    id: "obsidian_studio",
    label: "Obsidian Studio",
    skyHex: 0x1a1f28,
    floorHex: 0x151a22,
    woodTintHex: 0x746455,
    metalHex: 0x8d9eb5,
    brassHex: 0xd4a957,
    accentHex: 0x5c9ce6,
    completedHex: 0x45b884,
    inProgressHex: 0x5c9ce6,
    plannedHex: 0x9aa3b2,
  },
  botanical_brass: {
    id: "botanical_brass",
    label: "Botanical Brass",
    skyHex: 0xe4ebe4,
    floorHex: 0xd8e2d8,
    woodTintHex: 0xf4e8d3,
    metalHex: 0x27473a,
    brassHex: 0xb98b3e,
    accentHex: 0x2f6b55,
    completedHex: 0x2f6b55,
    inProgressHex: 0xb98b3e,
    plannedHex: 0x5a7068,
  },
};

export interface StudioInspectItem {
  kind: "project" | "skill" | "orrery";
  title: string;
  subtitle: string;
  status: string;
  detail: string;
}

export interface ExplodablePart {
  object: THREE.Object3D;
  baseY: number;
  explodeDeltaY: number;
}

export interface AnimatedSkillNode {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  coreMesh: THREE.Mesh;
  baseAngle: number;
  radius: number;
  baseY: number;
  phase: number;
}

export interface StudioSceneHandles {
  root: THREE.Group;
  orreryGimbalOuter: THREE.Mesh;
  orreryGimbalInner: THREE.Mesh;
  orreryCore: THREE.Mesh;
  explodables: ExplodablePart[];
  skillNodes: AnimatedSkillNode[];
  dispose: () => void;
}

export const DESK_TOP_Y = 0.88;

function enableRaycastLayer(obj: THREE.Object3D, inspect: StudioInspectItem) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.layers.enable(1);
      child.userData.inspect = inspect;
    }
  });
}

function setShadowFlags(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

export function buildStudioScene(
  profile: Profile,
  projects: Project[],
  completedTaskCount: number,
  totalTaskCount: number,
  textures: StudioTextures,
  palette: StudioPalette
): StudioSceneHandles {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const explodables: ExplodablePart[] = [];
  const skillNodes: AnimatedSkillNode[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Shared calibrated studio materials (roughness strictly >= 0.25)
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.woodTintHex,
      map: textures.woodAlbedo,
      roughnessMap: textures.woodRoughness,
      roughness: 0.62,
      metalness: 0.04,
    })
  );

  const darkAlloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.metalHex,
      roughnessMap: textures.metalRoughness,
      roughness: 0.36,
      metalness: 0.78,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.brassHex,
      roughnessMap: textures.metalRoughness,
      roughness: 0.3,
      metalness: 0.86,
    })
  );

  const draftingMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.blueprintGrid,
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const dialMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.compassDial,
      transparent: true,
      roughness: 0.58,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // 1. Studio Floor + Contact Shadow Disc
  const floorGeo = trackGeo(new THREE.CircleGeometry(18, 64));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.floorHex,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const deskShadowGeo = trackGeo(new THREE.PlaneGeometry(5.6, 5.6));
  deskShadowGeo.rotateX(-Math.PI / 2);
  const deskShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.7,
    })
  );
  const deskShadow = new THREE.Mesh(deskShadowGeo, deskShadowMat);
  deskShadow.position.y = 0.004;
  root.add(deskShadow);

  // 2. Architectural Pedestal Observatory Desk (Multi-part Group, bottom at y = 0)
  const deskGroup = new THREE.Group();
  root.add(deskGroup);

  // Part A: Stepped base plinth
  const baseDisc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.18, 1.32, 0.08, 48)),
    darkAlloyMat
  );
  baseDisc.position.y = 0.04;
  deskGroup.add(baseDisc);

  const baseBrassTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.18, 0.024, 16, 48)),
    brassMat
  );
  baseBrassTrim.rotation.x = Math.PI / 2;
  baseBrassTrim.position.y = 0.085;
  deskGroup.add(baseBrassTrim);

  // Part B: Sculpted Lathe pedestal column
  const lathePoints = [
    new THREE.Vector2(0.0, 0.08),
    new THREE.Vector2(0.56, 0.08),
    new THREE.Vector2(0.42, 0.24),
    new THREE.Vector2(0.32, 0.56),
    new THREE.Vector2(0.46, 0.74),
    new THREE.Vector2(0.68, 0.78),
    new THREE.Vector2(0.0, 0.78),
  ];
  const pedestalCol = new THREE.Mesh(
    trackGeo(new THREE.LatheGeometry(lathePoints, 40)),
    darkAlloyMat
  );
  deskGroup.add(pedestalCol);
  explodables.push({ object: pedestalCol, baseY: 0, explodeDeltaY: 0.16 });

  // Part C: Mid-column brass calibration collar
  const collar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.35, 0.025, 16, 40)),
    brassMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.45;
  deskGroup.add(collar);
  explodables.push({ object: collar, baseY: 0.45, explodeDeltaY: 0.24 });

  // Part D: Tabletop Assembly (wood rim + recessed drafting mat + compass dial)
  const tabletopGroup = new THREE.Group();
  tabletopGroup.position.y = 0.78;
  deskGroup.add(tabletopGroup);
  explodables.push({ object: tabletopGroup, baseY: 0.78, explodeDeltaY: 0.46 });

  const tableMain = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.38, 2.3, 0.1, 64)),
    woodMat
  );
  tableMain.position.y = 0.05;
  tabletopGroup.add(tableMain);

  const tableRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.38, 0.032, 18, 64)),
    brassMat
  );
  tableRim.rotation.x = Math.PI / 2;
  tableRim.position.y = 0.095;
  tabletopGroup.add(tableRim);

  const draftingSurface = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.22, 2.22, 0.008, 64)),
    draftingMat
  );
  draftingSurface.position.y = 0.101;
  tabletopGroup.add(draftingSurface);

  // Part E: Calibrated Compass Dial Plate (explodes independently above drafting mat)
  const dialGroup = new THREE.Group();
  dialGroup.position.y = DESK_TOP_Y + 0.006;
  deskGroup.add(dialGroup);
  explodables.push({ object: dialGroup, baseY: DESK_TOP_Y + 0.006, explodeDeltaY: 0.68 });

  const dialPlate = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(2.02, 64)),
    dialMat
  );
  dialPlate.rotation.x = -Math.PI / 2;
  dialGroup.add(dialPlate);

  setShadowFlags(deskGroup, true, true);

  // 3. Central Career Orrery Core (on tabletop center)
  const orreryGroup = new THREE.Group();
  orreryGroup.position.set(0, DESK_TOP_Y + 0.01, 0);
  root.add(orreryGroup);
  explodables.push({ object: orreryGroup, baseY: DESK_TOP_Y + 0.01, explodeDeltaY: 1.05 });

  const orreryBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 0.07, 32)),
    darkAlloyMat
  );
  orreryBase.position.y = 0.035;
  orreryGroup.add(orreryBase);

  const orreryStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 0.34, 20)),
    brassMat
  );
  orreryStem.position.y = 0.24;
  orreryGroup.add(orreryStem);

  const orreryGimbalOuter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.38, 0.018, 16, 48)),
    brassMat
  );
  orreryGimbalOuter.position.y = 0.68;
  orreryGroup.add(orreryGimbalOuter);

  const orreryGimbalInner = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.29, 0.015, 16, 48)),
    darkAlloyMat
  );
  orreryGimbalInner.position.y = 0.68;
  orreryGimbalInner.rotation.x = Math.PI / 3;
  orreryGroup.add(orreryGimbalInner);

  const readinessRatio =
    totalTaskCount > 0 ? Math.round((completedTaskCount / totalTaskCount) * 100) : 0;
  const coreMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: palette.accentHex,
      emissive: palette.accentHex,
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.26,
    })
  );
  const orreryCore = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.16, 1)),
    coreMat
  );
  orreryCore.position.y = 0.68;
  orreryGroup.add(orreryCore);

  setShadowFlags(orreryGroup, true, true);
  enableRaycastLayer(orreryGroup, {
    kind: "orrery",
    title: profile.headline || "Career Observatory Core",
    subtitle: `${profile.skills.length} skills · ${projects.length} projects`,
    status: `${completedTaskCount}/${totalTaskCount} roadmap tasks done (${readinessRatio}%)`,
    detail:
      profile.bio ||
      "Central synthesis of your skills, project architecture, and milestone completion.",
  });

  // 4. Multi-part Project Monuments Ring (radius 1.18m on the drafting deck)
  const displayProjects: Project[] =
    projects.length > 0
      ? projects.slice(0, 8)
      : [
          {
            id: 0,
            title: "Starter Portfolio Architecture",
            description: "Add your first project in Build & Showcase to materialize a custom monument.",
            tech_stack: "TypeScript, React, API",
            link: "",
            status: "Planned",
          },
        ];

  displayProjects.forEach((project, idx) => {
    const angle = (idx / displayProjects.length) * Math.PI * 2 + Math.PI / 6;
    const radius = 1.18;
    const px = Math.cos(angle) * radius;
    const pz = Math.sin(angle) * radius;

    const statusLower = (project.status || "").toLowerCase();
    const statusColor =
      statusLower === "completed"
        ? palette.completedHex
        : statusLower === "in progress"
        ? palette.inProgressHex
        : palette.plannedHex;

    const towerHeight =
      statusLower === "completed"
        ? 0.56
        : statusLower === "in progress"
        ? 0.4
        : 0.28;

    const monumentGroup = new THREE.Group();
    monumentGroup.position.set(px, DESK_TOP_Y + 0.008, pz);
    monumentGroup.rotation.y = -angle;
    root.add(monumentGroup);
    explodables.push({
      object: monumentGroup,
      baseY: DESK_TOP_Y + 0.008,
      explodeDeltaY: 0.88 + (idx % 2) * 0.14,
    });

    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: statusColor,
        roughness: 0.34,
        metalness: 0.42,
      })
    );

    // Part 1: Stepped pedestal block
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.05, 0.32)),
      darkAlloyMat
    );
    plinth.position.y = 0.025;
    monumentGroup.add(plinth);

    // Part 2: Brass collar frame
    const collarBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.25, 0.03, 0.25)),
      brassMat
    );
    collarBox.position.y = 0.065;
    monumentGroup.add(collarBox);

    // Part 3: Faceted structural shaft
    const shaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.085, 0.11, towerHeight, 6)),
      accentMat
    );
    shaft.position.y = 0.08 + towerHeight / 2;
    monumentGroup.add(shaft);

    // Part 4: Architectural crown ring
    const crown = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.095, 0.014, 12, 24)),
      brassMat
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.09 + towerHeight;
    monumentGroup.add(crown);

    // Part 5: Beacon finial
    const finial = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.055, 0.11, 6)),
      darkAlloyMat
    );
    finial.position.y = 0.155 + towerHeight;
    monumentGroup.add(finial);

    setShadowFlags(monumentGroup, true, true);
    enableRaycastLayer(monumentGroup, {
      kind: "project",
      title: project.title,
      subtitle: project.tech_stack || "Project Milestone",
      status: project.status || "Planned",
      detail:
        project.description ||
        "Click Build & Showcase in the sidebar to edit stack details and links.",
    });
  });

  // 5. Gyroscopic Skill Nodes Orbiting Outer Ring (radius 1.88m)
  const skillsList =
    profile.skills.length > 0 ? profile.skills.slice(0, 12) : ["Problem Solving", "Architecture"];

  skillsList.forEach((skill, idx) => {
    const proficiency = Math.max(
      15,
      Math.min(100, profile.skillProficiencies?.[skill] ?? 60)
    );
    const angle = (idx / skillsList.length) * Math.PI * 2;
    const radius = 1.84;
    const baseY = DESK_TOP_Y + 0.16 + (proficiency / 100) * 0.42;

    // Ground anchor pin on desk edge
    const anchor = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.025, 18)),
      darkAlloyMat
    );
    anchor.position.set(
      Math.cos(angle) * radius,
      DESK_TOP_Y + 0.02,
      Math.sin(angle) * radius
    );
    root.add(anchor);
    explodables.push({
      object: anchor,
      baseY: DESK_TOP_Y + 0.02,
      explodeDeltaY: 0.72,
    });

    const nodeGroup = new THREE.Group();
    nodeGroup.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
    root.add(nodeGroup);
    explodables.push({
      object: nodeGroup,
      baseY,
      explodeDeltaY: 1.15 + (proficiency / 100) * 0.35,
    });

    const scale = 0.75 + (proficiency / 100) * 0.45;
    nodeGroup.scale.setScalar(scale);

    const outerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.115, 0.012, 12, 32)),
      brassMat
    );
    outerRing.rotation.x = Math.PI / 3;
    nodeGroup.add(outerRing);

    const nodeTone =
      proficiency >= 75
        ? palette.completedHex
        : proficiency >= 45
        ? palette.accentHex
        : palette.plannedHex;
    const coreNodeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: nodeTone,
        roughness: 0.3,
        metalness: 0.58,
      })
    );
    const coreMesh = new THREE.Mesh(
      trackGeo(new THREE.IcosahedronGeometry(0.068, 0)),
      coreNodeMat
    );
    nodeGroup.add(coreMesh);

    const haloCap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 14)),
      darkAlloyMat
    );
    haloCap.position.y = 0.115;
    nodeGroup.add(haloCap);

    setShadowFlags(nodeGroup, true, true);
    const evidenceCount = profile.skillEvidence?.[skill]?.length ?? 0;
    enableRaycastLayer(nodeGroup, {
      kind: "skill",
      title: skill,
      subtitle: `Proficiency ${proficiency}%`,
      status:
        proficiency >= 80
          ? "Advanced"
          : proficiency >= 50
          ? "Proficient"
          : "Developing",
      detail:
        evidenceCount > 0
          ? `${evidenceCount} attached certification or project artifact${evidenceCount > 1 ? "s" : ""}.`
          : "Attach project artifacts or certifications inside Professional Identity.",
    });

    skillNodes.push({
      group: nodeGroup,
      outerRing,
      coreMesh,
      baseAngle: angle,
      radius,
      baseY,
      phase: idx * 0.75,
    });
  });

  // 6. Instanced Calibration Markers Ring around Observatory Floor
  const markerCount = 48;
  const markerGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.06, 0.12));
  const markerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.brassHex,
      roughness: 0.42,
      metalness: 0.72,
    })
  );
  const instancedMarkers = new THREE.InstancedMesh(markerGeo, markerMat, markerCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < markerCount; i++) {
    const theta = (i / markerCount) * Math.PI * 2;
    const dist = i % 4 === 0 ? 3.25 : 3.1;
    dummy.position.set(Math.cos(theta) * dist, 0.03, Math.sin(theta) * dist);
    dummy.rotation.set(0, -theta + Math.PI / 2, 0);
    dummy.scale.set(1, i % 4 === 0 ? 1.5 : 0.85, i % 4 === 0 ? 1.35 : 0.85);
    dummy.updateMatrix();
    instancedMarkers.setMatrixAt(i, dummy.matrix);
  }
  instancedMarkers.instanceMatrix.needsUpdate = true;
  instancedMarkers.computeBoundingSphere();
  instancedMarkers.receiveShadow = true;
  root.add(instancedMarkers);

  return {
    root,
    orreryGimbalOuter,
    orreryGimbalInner,
    orreryCore,
    explodables,
    skillNodes,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
