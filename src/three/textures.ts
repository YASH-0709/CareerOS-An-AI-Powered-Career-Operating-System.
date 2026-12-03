import * as THREE from "three";

export interface StudioTextures {
  woodAlbedo: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  compassDial: THREE.CanvasTexture;
  blueprintGrid: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  disposeAll: () => void;
}

export function createStudioTextures(maxAnisotropy: number): StudioTextures {
  const anisotropy = Math.max(1, Math.min(8, maxAnisotropy || 1));

  // 1. Warm architectural oak albedo & paired roughness
  const woodCanvas = document.createElement("canvas");
  woodCanvas.width = 512;
  woodCanvas.height = 512;
  const wCtx = woodCanvas.getContext("2d")!;
  wCtx.fillStyle = "#8a6745";
  wCtx.fillRect(0, 0, 512, 512);

  const woodRoughCanvas = document.createElement("canvas");
  woodRoughCanvas.width = 512;
  woodRoughCanvas.height = 512;
  const wrCtx = woodRoughCanvas.getContext("2d")!;
  wrCtx.fillStyle = "#b0b0b0";
  wrCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 220; i++) {
    const y = (i / 220) * 512;
    const wave = Math.sin(i * 0.27) * 8;
    const tone = i % 3 === 0 ? "rgba(62, 41, 24, 0.16)" : "rgba(176, 138, 96, 0.12)";
    wCtx.strokeStyle = tone;
    wCtx.lineWidth = 1.5 + (i % 4) * 0.6;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.bezierCurveTo(170, y + wave, 340, y - wave, 512, y);
    wCtx.stroke();

    wrCtx.strokeStyle = i % 2 === 0 ? "rgba(130, 130, 130, 0.25)" : "rgba(215, 215, 215, 0.2)";
    wrCtx.lineWidth = 2;
    wrCtx.beginPath();
    wrCtx.moveTo(0, y);
    wrCtx.bezierCurveTo(170, y + wave, 340, y - wave, 512, y);
    wrCtx.stroke();
  }

  const woodAlbedo = new THREE.CanvasTexture(woodCanvas);
  woodAlbedo.colorSpace = THREE.SRGBColorSpace;
  woodAlbedo.wrapS = THREE.RepeatWrapping;
  woodAlbedo.wrapT = THREE.RepeatWrapping;
  woodAlbedo.repeat.set(2, 2);
  woodAlbedo.anisotropy = anisotropy;

  const woodRoughness = new THREE.CanvasTexture(woodRoughCanvas);
  woodRoughness.wrapS = THREE.RepeatWrapping;
  woodRoughness.wrapT = THREE.RepeatWrapping;
  woodRoughness.repeat.set(2, 2);
  woodRoughness.anisotropy = anisotropy;

  // 2. Brushed anodized metal roughness map
  const metalCanvas = document.createElement("canvas");
  metalCanvas.width = 512;
  metalCanvas.height = 512;
  const mCtx = metalCanvas.getContext("2d")!;
  mCtx.fillStyle = "#969696";
  mCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 640; i++) {
    const y = (i / 640) * 512;
    const alpha = 0.06 + ((i * 19) % 10) * 0.015;
    mCtx.strokeStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(40,40,40,${alpha})`;
    mCtx.lineWidth = 1;
    mCtx.beginPath();
    mCtx.moveTo(0, y);
    mCtx.lineTo(512, y);
    mCtx.stroke();
  }
  const metalRoughness = new THREE.CanvasTexture(metalCanvas);
  metalRoughness.wrapS = THREE.RepeatWrapping;
  metalRoughness.wrapT = THREE.RepeatWrapping;
  metalRoughness.anisotropy = anisotropy;

  // 3. Calibrated radial compass dial (1024x1024 crisp drafting instrument surface)
  const dialCanvas = document.createElement("canvas");
  dialCanvas.width = 1024;
  dialCanvas.height = 1024;
  const dCtx = dialCanvas.getContext("2d")!;
  const cx = 512;
  const cy = 512;

  dCtx.clearRect(0, 0, 1024, 1024);
  const dialGrad = dCtx.createRadialGradient(cx, cy, 40, cx, cy, 488);
  dialGrad.addColorStop(0, "rgba(248, 244, 236, 0.92)");
  dialGrad.addColorStop(0.72, "rgba(236, 229, 215, 0.9)");
  dialGrad.addColorStop(1, "rgba(216, 206, 189, 0.85)");
  dCtx.fillStyle = dialGrad;
  dCtx.beginPath();
  dCtx.arc(cx, cy, 488, 0, Math.PI * 2);
  dCtx.fill();

  const rings = [476, 444, 355, 250, 130];
  rings.forEach((r, idx) => {
    dCtx.strokeStyle = idx === 0 ? "#8a7657" : "rgba(74, 65, 52, 0.34)";
    dCtx.lineWidth = idx === 0 ? 4 : 2;
    dCtx.beginPath();
    dCtx.arc(cx, cy, r, 0, Math.PI * 2);
    dCtx.stroke();
  });

  // Degree tick marks
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isMedium = deg % 15 === 0;
    const inner = isMajor ? 426 : isMedium ? 436 : 444;
    const outer = 468;
    dCtx.strokeStyle = isMajor ? "#2e2820" : "rgba(56, 48, 38, 0.52)";
    dCtx.lineWidth = isMajor ? 3 : 1.5;
    dCtx.beginPath();
    dCtx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
    dCtx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer);
    dCtx.stroke();
  }

  // Cardinal axis crosshairs
  dCtx.strokeStyle = "rgba(46, 86, 132, 0.28)";
  dCtx.lineWidth = 2;
  dCtx.beginPath();
  dCtx.moveTo(cx - 430, cy);
  dCtx.lineTo(cx + 430, cy);
  dCtx.moveTo(cx, cy - 430);
  dCtx.lineTo(cx, cy + 430);
  dCtx.stroke();

  dCtx.fillStyle = "#3f362a";
  dCtx.font = "600 22px monospace";
  dCtx.textAlign = "center";
  dCtx.textBaseline = "middle";
  dCtx.fillText("SKILLS", cx, cy - 392);
  dCtx.fillText("PROJECTS", cx, cy + 392);
  dCtx.fillText("DEPTH", cx + 388, cy - 18);
  dCtx.fillText("IMPACT", cx - 388, cy - 18);

  const compassDial = new THREE.CanvasTexture(dialCanvas);
  compassDial.colorSpace = THREE.SRGBColorSpace;
  compassDial.anisotropy = anisotropy;

  // 4. Fine studio drafting mat grid
  const gridCanvas = document.createElement("canvas");
  gridCanvas.width = 512;
  gridCanvas.height = 512;
  const gCtx = gridCanvas.getContext("2d")!;
  gCtx.fillStyle = "#e8e2d6";
  gCtx.fillRect(0, 0, 512, 512);
  gCtx.strokeStyle = "rgba(65, 60, 52, 0.11)";
  gCtx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 512);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(512, i);
    gCtx.stroke();
  }
  gCtx.strokeStyle = "rgba(44, 82, 130, 0.16)";
  gCtx.lineWidth = 1.5;
  for (let i = 0; i <= 512; i += 128) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 512);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(512, i);
    gCtx.stroke();
  }
  const blueprintGrid = new THREE.CanvasTexture(gridCanvas);
  blueprintGrid.colorSpace = THREE.SRGBColorSpace;
  blueprintGrid.wrapS = THREE.RepeatWrapping;
  blueprintGrid.wrapT = THREE.RepeatWrapping;
  blueprintGrid.repeat.set(3, 3);
  blueprintGrid.anisotropy = anisotropy;

  // 5. Soft radial contact shadow
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext("2d")!;
  const sGrad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  sGrad.addColorStop(0, "rgba(22, 18, 14, 0.42)");
  sGrad.addColorStop(0.55, "rgba(22, 18, 14, 0.16)");
  sGrad.addColorStop(1, "rgba(22, 18, 14, 0)");
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    woodAlbedo,
    woodRoughness,
    metalRoughness,
    compassDial,
    blueprintGrid,
    contactShadow,
    disposeAll: () => {
      woodAlbedo.dispose();
      woodRoughness.dispose();
      metalRoughness.dispose();
      compassDial.dispose();
      blueprintGrid.dispose();
      contactShadow.dispose();
    },
  };
}
