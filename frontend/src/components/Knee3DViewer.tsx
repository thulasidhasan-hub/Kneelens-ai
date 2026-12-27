"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface Knee3DViewerProps {
  femurWidthMm: number;
  tibiaWidthMm: number;
  medialMeniscusMm: number;
  lateralMeniscusMm: number;
  recommendedImplant?: string;
}

export default function Knee3DViewer({
  femurWidthMm,
  tibiaWidthMm,
  medialMeniscusMm,
  lateralMeniscusMm,
  recommendedImplant = "Size 3 (M)",
}: Knee3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [showFemur, setShowFemur] = useState(true);
  const [showTibia, setShowTibia] = useState(true);
  const [showMeniscus, setShowMeniscus] = useState(true);
  const [showImplant, setShowImplant] = useState(false);

  const groupsRef = useRef<{
    femur?: THREE.Group;
    tibia?: THREE.Group;
    meniscus?: THREE.Group;
    implant?: THREE.Group;
  }>({});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 500;
    const height = 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#020617");

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 1.2, 6.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;

    // Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight1.position.set(5, 8, 6);
    scene.add(dirLight1);
    const dirLight2 = new THREE.DirectionalLight(0x38bdf8, 0.6);
    dirLight2.position.set(-5, -4, -4);
    scene.add(dirLight2);

    // Scale factors derived from calibrated DICOM mm measurements
    const femurScale = Math.max(0.7, Math.min(1.4, femurWidthMm / 35));
    const tibiaScale = Math.max(0.7, Math.min(1.4, tibiaWidthMm / 37));
    const medScale = Math.max(0.5, Math.min(1.8, medialMeniscusMm / 6));
    const latScale = Math.max(0.5, Math.min(1.8, lateralMeniscusMm / 6));

    // 1. Femur Group (Sky Blue bone)
    const femurGroup = new THREE.Group();
    const femurMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.35,
      metalness: 0.1,
    });
    const femurShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 2.0, 24), femurMat);
    femurShaft.position.y = 1.65;
    femurGroup.add(femurShaft);

    const condyleGeo = new THREE.SphereGeometry(0.52, 24, 24);
    const leftCondyle = new THREE.Mesh(condyleGeo, femurMat);
    leftCondyle.position.set(-0.46, 0.58, 0);
    leftCondyle.scale.set(0.95, 1.05, 1.15);
    const rightCondyle = new THREE.Mesh(condyleGeo, femurMat);
    rightCondyle.position.set(0.46, 0.58, 0);
    rightCondyle.scale.set(0.95, 1.05, 1.15);
    femurGroup.add(leftCondyle, rightCondyle);
    femurGroup.scale.set(femurScale, 1, femurScale);
    scene.add(femurGroup);

    // 2. Tibia Group (Emerald bone)
    const tibiaGroup = new THREE.Group();
    const tibiaMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      roughness: 0.4,
      metalness: 0.1,
    });
    const plateau = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 0.42, 28), tibiaMat);
    plateau.position.y = -0.58;
    const tibiaShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.36, 1.9, 24), tibiaMat);
    tibiaShaft.position.y = -1.72;
    tibiaGroup.add(plateau, tibiaShaft);
    tibiaGroup.scale.set(tibiaScale, 1, tibiaScale);
    scene.add(tibiaGroup);

    // 3. Meniscus Group (Amber C-shaped cushions)
    const meniscusGroup = new THREE.Group();
    const meniscusMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.3,
      metalness: 0.05,
    });
    const medialRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.11 * medScale, 14, 28, Math.PI * 1.45),
      meniscusMat
    );
    medialRing.rotation.x = Math.PI / 2;
    medialRing.rotation.z = Math.PI * 0.25;
    medialRing.position.set(-0.46, -0.18, 0);

    const lateralRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.11 * latScale, 14, 28, Math.PI * 1.45),
      meniscusMat
    );
    lateralRing.rotation.x = Math.PI / 2;
    lateralRing.rotation.z = -Math.PI * 0.75;
    lateralRing.position.set(0.46, -0.18, 0);

    meniscusGroup.add(medialRing, lateralRing);
    scene.add(meniscusGroup);

    // 4. Implant Component Preview (Metallic Titanium-style tray & femoral cap)
    const implantGroup = new THREE.Group();
    const implantMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.85,
      transparent: true,
      opacity: 0.9,
    });
    const tibialTray = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.14, 28), implantMat);
    tibialTray.position.y = -0.34;
    const femoralCap = new THREE.Mesh(
      new THREE.BoxGeometry(1.75 * femurScale, 0.22, 1.05 * femurScale),
      implantMat
    );
    femoralCap.position.y = 0.14;
    implantGroup.add(tibialTray, femoralCap);
    implantGroup.visible = showImplant;
    scene.add(implantGroup);

    groupsRef.current = {
      femur: femurGroup,
      tibia: tibiaGroup,
      meniscus: meniscusGroup,
      implant: implantGroup,
    };

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      controls.dispose();
      renderer.dispose();
    };
  }, [femurWidthMm, tibiaWidthMm, medialMeniscusMm, lateralMeniscusMm]);

  useEffect(() => {
    if (groupsRef.current.femur) groupsRef.current.femur.visible = showFemur;
    if (groupsRef.current.tibia) groupsRef.current.tibia.visible = showTibia;
    if (groupsRef.current.meniscus) groupsRef.current.meniscus.visible = showMeniscus;
    if (groupsRef.current.implant) groupsRef.current.implant.visible = showImplant;
  }, [showFemur, showTibia, showMeniscus, showImplant]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-100">
            Interactive 3D Knee Workspace
          </h4>
          <p className="text-[11px] text-slate-400">
            Drag to rotate 360° · Scroll to zoom · Scaled to patient DICOM measurements
          </p>
        </div>
        <span className="text-[11px] px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-sky-400">
          Implant Preview: {recommendedImplant}
        </span>
      </div>

      {/* Layer Toggles */}
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => setShowFemur((v) => !v)}
          className={`px-2.5 py-1 rounded border ${
            showFemur
              ? "bg-sky-950 border-sky-500 text-sky-300"
              : "bg-slate-950 border-slate-700 text-slate-500"
          }`}
        >
          ● Femur ({femurWidthMm} mm)
        </button>
        <button
          type="button"
          onClick={() => setShowTibia((v) => !v)}
          className={`px-2.5 py-1 rounded border ${
            showTibia
              ? "bg-emerald-950 border-emerald-500 text-emerald-300"
              : "bg-slate-950 border-slate-700 text-slate-500"
          }`}
        >
          ● Tibia ({tibiaWidthMm} mm)
        </button>
        <button
          type="button"
          onClick={() => setShowMeniscus((v) => !v)}
          className={`px-2.5 py-1 rounded border ${
            showMeniscus
              ? "bg-amber-950 border-amber-500 text-amber-300"
              : "bg-slate-950 border-slate-700 text-slate-500"
          }`}
        >
          ● Meniscus ({medialMeniscusMm}/{lateralMeniscusMm} mm)
        </button>
        <button
          type="button"
          onClick={() => setShowImplant((v) => !v)}
          className={`px-2.5 py-1 rounded border ${
            showImplant
              ? "bg-slate-200 border-white text-slate-950 font-medium"
              : "bg-slate-950 border-slate-700 text-slate-400"
          }`}
        >
          ● Implant Overlay
        </button>
      </div>

      {/* 3D Canvas */}
      <div
        ref={mountRef}
        className="w-full h-[360px] rounded-lg overflow-hidden border border-slate-800 cursor-grab active:cursor-grabbing"
      />
    </div>
  );
}