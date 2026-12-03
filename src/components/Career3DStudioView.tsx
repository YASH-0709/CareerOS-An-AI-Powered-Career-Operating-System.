import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import {
  ChevronDown,
  ChevronUp,
  Compass,
  FolderKanban,
  Layers,
  RotateCw,
  UserRound,
} from "lucide-react";
import type { ModuleId, Profile, Project, Task } from "../types";
import { createStudioTextures, type StudioTextures } from "../three/textures";
import {
  buildStudioScene,
  STUDIO_PALETTES,
  type StudioInspectItem,
  type StudioPaletteId,
  type StudioSceneHandles,
} from "../three/builders";

interface Career3DStudioViewProps {
  profile: Profile;
  projects: Project[];
  tasks: Task[];
  onNavigate: (page: ModuleId) => void;
}

type CameraPresetId = "observatory" | "top_plan" | "monuments" | "orrery";

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  observatory: {
    label: "Observatory",
    pos: [4.6, 3.35, 4.9],
    target: [0, 1.05, 0],
  },
  top_plan: {
    label: "Top Plan",
    pos: [0.01, 6.2, 1.85],
    target: [0, 0.85, 0],
  },
  monuments: {
    label: "Project Ring",
    pos: [2.85, 2.05, 3.05],
    target: [0, 1.1, 0],
  },
  orrery: {
    label: "Core Close-up",
    pos: [1.65, 1.95, 1.75],
    target: [0, 1.42, 0],
  },
};

// Reusable math helpers allocated once outside animation loop
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

function afterDraw(fn: () => void) {
  requestAnimationFrame(() => {
    setTimeout(fn, 0);
  });
}

export function Career3DStudioView({
  profile,
  projects,
  tasks,
  onNavigate,
}: Career3DStudioViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  const [paletteId, setPaletteId] = useState<StudioPaletteId>("warm_atelier");
  const [explodedAmount, setExplodedAmount] = useState<number>(0);
  const [autoOrbit, setAutoOrbit] = useState<boolean>(true);
  const [activePreset, setActivePreset] = useState<CameraPresetId>("observatory");
  const [controlsOpen, setControlsOpen] = useState<boolean>(true);
  const [selectedItem, setSelectedItem] = useState<StudioInspectItem | null>(null);
  const [hoveredTitle, setHoveredTitle] = useState<string>("");

  const paletteRef = useRef<StudioPaletteId>(paletteId);
  const explodedRef = useRef<number>(explodedAmount);
  const autoOrbitRef = useRef<boolean>(autoOrbit);
  const dataRef = useRef({ profile, projects, tasks });
  const rebuildSceneRef = useRef<(() => void) | null>(null);
  const camTransitionRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: CAMERA_PRESETS.observatory.pos,
    target: CAMERA_PRESETS.observatory.target,
  });

  paletteRef.current = paletteId;
  explodedRef.current = explodedAmount;
  autoOrbitRef.current = autoOrbit;
  dataRef.current = { profile, projects, tasks };

  // Keyboard shortcut 'H' toggles the control dock
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key.toLowerCase() === "h") {
        setControlsOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Trigger scene rebuild whenever workspace data or palette preset updates
  useEffect(() => {
    rebuildSceneRef.current?.();
  }, [profile, projects, tasks, paletteId]);

  // Isolated Three.js mount (runs once)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Probe WebGL renderer capabilities cleanly
    const probeCanvas = document.createElement("canvas");
    const probeGl =
      probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
    let rendererName = "";
    if (probeGl) {
      const dbg = probeGl.getExtension("WEBGL_debug_renderer_info");
      rendererName = dbg
        ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "")
        : String(probeGl.getParameter(probeGl.RENDERER) || "");
    }
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererName);

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(420, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialPalette = STUDIO_PALETTES[paletteRef.current];
    scene.background = new THREE.Color(initialPalette.skyHex);
    scene.fog = new THREE.FogExp2(initialPalette.skyHex, 0.042);

    // Environment map (PMREM RoomEnvironment on all devices)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;

    // Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.observatory.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.observatory.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.autoRotate = !isSoftwareGl && autoOrbitRef.current;
    controls.autoRotateSpeed = 0.65;
    controls.update();

    controls.addEventListener("start", () => {
      // Cancel preset transitions immediately on user drag
      camTransitionRef.current.active = false;
    });

    // Studio Lighting Rig: Warm Directional Key + Cool Sky/Ground Fill + Rim
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    keyLight.position.set(5.5, 7.5, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const hemiFill = new THREE.HemisphereLight(0xc7dcff, 0x5c4f42, 0.78);
    scene.add(hemiFill);

    const rimLight = new THREE.DirectionalLight(0xd9e8ff, 0.85);
    rimLight.position.set(-5.0, 4.2, -4.5);
    scene.add(rimLight);

    let rectFill: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      rectFill = new THREE.RectAreaLight(0xfff8ee, 1.35, 5.2, 3.6);
      rectFill.position.set(0, 5.4, 2.4);
      rectFill.lookAt(0, 1.0, 0);
      scene.add(rectFill);
    }

    const textures: StudioTextures = createStudioTextures(
      renderer.capabilities.getMaxAnisotropy()
    );
    let sceneHandles: StudioSceneHandles | null = null;

    function rebuildScene() {
      if (sceneHandles) {
        scene.remove(sceneHandles.root);
        sceneHandles.dispose();
        sceneHandles = null;
      }

      const pal = STUDIO_PALETTES[paletteRef.current];
      scene.background = new THREE.Color(pal.skyHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(pal.skyHex);
      }

      const { profile: p, projects: projs, tasks: tks } = dataRef.current;
      const doneCount = tks.filter(
        (t) => t.status.toLowerCase() === "completed"
      ).length;

      sceneHandles = buildStudioScene(
        p,
        projs,
        doneCount,
        tks.length,
        textures,
        pal
      );
      scene.add(sceneHandles.root);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    }

    rebuildSceneRef.current = rebuildScene;
    rebuildScene();

    // Raycaster strictly targeting Layer 1 interactive objects
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    let pointerDownXY = { x: 0, y: 0 };
    let lastHoverTime = 0;

    function getHitInspect(clientX: number, clientY: number): StudioInspectItem | null {
      if (!sceneHandles) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(sceneHandles.root.children, true);
      for (const hit of hits) {
        const info = hit.object.userData?.inspect as StudioInspectItem | undefined;
        if (info) return info;
      }
      return null;
    }

    function onPointerDown(e: PointerEvent) {
      pointerDownXY = { x: e.clientX, y: e.clientY };
    }

    function onPointerUp(e: PointerEvent) {
      const dist = Math.hypot(
        e.clientX - pointerDownXY.x,
        e.clientY - pointerDownXY.y
      );
      if (dist > 6) return;
      const hit = getHitInspect(e.clientX, e.clientY);
      if (hit) {
        setSelectedItem(hit);
      }
    }

    function onPointerMove(e: PointerEvent) {
      const now = performance.now();
      if (now - lastHoverTime < 48) return;
      lastHoverTime = now;
      const hit = getHitInspect(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      setHoveredTitle(hit ? hit.title : "");
    }

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointermove", onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(360, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop with delta clamping & smooth damping
    let disposed = false;
    let rafId = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let smoothExplode = 0;

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;
      elapsed += dt;

      // Sync auto-rotate cleanly (forced off on software WebGL)
      controls.autoRotate = !isSoftwareGl && autoOrbitRef.current;

      // Smoothly damp camera preset transitions
      if (camTransitionRef.current.active) {
        _camGoalPos.set(...camTransitionRef.current.pos);
        _camGoalTarget.set(...camTransitionRef.current.target);
        const lambda = 6.5;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _camGoalPos.x,
          lambda,
          dt
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _camGoalPos.y,
          lambda,
          dt
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _camGoalPos.z,
          lambda,
          dt
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          _camGoalTarget.x,
          lambda,
          dt
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          _camGoalTarget.y,
          lambda,
          dt
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          _camGoalTarget.z,
          lambda,
          dt
        );

        if (
          camera.position.distanceTo(_camGoalPos) < 0.015 &&
          controls.target.distanceTo(_camGoalTarget) < 0.015
        ) {
          camTransitionRef.current.active = false;
        }
      }

      // Smoothly damp exploded assembly & animate orrery/skill gyroscopes
      smoothExplode = THREE.MathUtils.damp(
        smoothExplode,
        explodedRef.current,
        8,
        dt
      );

      if (sceneHandles) {
        sceneHandles.orreryGimbalOuter.rotation.y += dt * 0.45;
        sceneHandles.orreryGimbalOuter.rotation.x = Math.sin(elapsed * 0.5) * 0.25;
        sceneHandles.orreryGimbalInner.rotation.z -= dt * 0.62;
        sceneHandles.orreryCore.rotation.y += dt * 0.75;

        for (const item of sceneHandles.explodables) {
          item.object.position.y = item.baseY + item.explodeDeltaY * smoothExplode;
        }

        for (const sk of sceneHandles.skillNodes) {
          sk.outerRing.rotation.y += dt * 0.9;
          sk.coreMesh.rotation.y -= dt * 0.65;
          sk.group.position.y += Math.sin(elapsed * 1.4 + sk.phase) * 0.018;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controls.dispose();
      if (sceneHandles) {
        sceneHandles.dispose();
      }
      textures.disposeAll();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  function selectCameraPreset(presetId: CameraPresetId) {
    setActivePreset(presetId);
    const targetPreset = CAMERA_PRESETS[presetId];
    camTransitionRef.current = {
      active: true,
      pos: targetPreset.pos,
      target: targetPreset.target,
    };
  }

  return (
    <div className="space-y-4">
      <div className="relative w-full h-[640px] rounded-lg border border-outline overflow-hidden bg-surface">
        {/* Isolated WebGL Mount */}
        <div
          ref={mountRef}
          className="w-full h-full"
          aria-label="Interactive 3D Career Observatory Scene"
        />

        {/* Subtle Hover Tooltip Label (no backdrop-blur, no pulsing dots) */}
        {hoveredTitle && (
          <div className="pointer-events-none absolute top-4 left-4 px-3 py-1.5 rounded-md bg-surface border border-outline text-xs font-medium text-ink shadow-sm">
            {hoveredTitle} — Click to inspect
          </div>
        )}

        {/* Single Collapsible Bottom Control Dock (Zero Backdrop Filter, Zero Pulsing Dots) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(94%,780px)] rounded-lg border border-outline bg-surface shadow-lg">
          <div className="px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Compass size={15} className="text-electric-text shrink-0" />
              <span className="text-xs font-semibold text-ink truncate">
                {selectedItem
                  ? `${selectedItem.title} (${selectedItem.status})`
                  : "Career Observatory — Click any 3D monument or skill node"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setControlsOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink transition-colors shrink-0 cursor-pointer"
              title="Toggle studio controls (H)"
            >
              {controlsOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              <span>{controlsOpen ? "Hide Controls" : "Show Controls"}</span>
            </button>
          </div>

          {controlsOpen && (
            <div className="px-4 pb-3.5 pt-2 border-t border-divider space-y-3">
              {selectedItem && (
                <div className="rounded-md border border-outline bg-surface-low px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-ink truncate">
                      {selectedItem.title} ·{" "}
                      <span className="text-electric-text">{selectedItem.subtitle}</span>
                    </p>
                    <p className="text-[11px] text-ink-secondary line-clamp-1 mt-0.5">
                      {selectedItem.detail}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedItem.kind === "project" && (
                      <button
                        type="button"
                        onClick={() => onNavigate("Build & Showcase")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer"
                      >
                        <FolderKanban size={12} />
                        Open Projects
                      </button>
                    )}
                    {selectedItem.kind === "skill" && (
                      <button
                        type="button"
                        onClick={() => onNavigate("Professional Identity")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer"
                      >
                        <UserRound size={12} />
                        Edit Skill
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                {/* Camera Presets */}
                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-ink-secondary">
                    Camera View
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => selectCameraPreset(id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                          activePreset === id
                            ? "border-ocean bg-electric-soft text-electric-text"
                            : "border-outline bg-surface-low text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {CAMERA_PRESETS[id].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Exploded View Slider */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-ink-secondary inline-flex items-center gap-1">
                      <Layers size={12} />
                      Exploded Assembly
                    </span>
                    <span className="font-mono text-ink tabular-nums">
                      {Math.round(explodedAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={explodedAmount}
                    onChange={(e) => setExplodedAmount(Number(e.target.value))}
                    className="w-full accent-ocean cursor-pointer"
                  />
                </div>

                {/* Material Preset & Auto-Orbit */}
                <div className="flex items-end justify-between gap-2">
                  <div className="flex-1 space-y-1">
                    <span className="block text-[11px] font-semibold text-ink-secondary">
                      Studio Finish
                    </span>
                    <select
                      value={paletteId}
                      onChange={(e) =>
                        setPaletteId(e.target.value as StudioPaletteId)
                      }
                      className="w-full px-2.5 py-1 text-xs rounded-md border border-outline bg-surface-low text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                    >
                      {(Object.keys(STUDIO_PALETTES) as StudioPaletteId[]).map(
                        (pid) => (
                          <option key={pid} value={pid}>
                            {STUDIO_PALETTES[pid].label}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoOrbit((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer shrink-0 ${
                      autoOrbit
                        ? "border-ocean bg-electric-soft text-electric-text"
                        : "border-outline bg-surface-low text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <RotateCw size={12} />
                    <span>Orbit</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
