import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Ola from "ola";
import { JG_COLORS, JG_DAY_RAMP } from "../theme/jalousieGloam";
import { PauseIcon, PlayIcon } from "./Icons";

interface HeroCanvasProps {
  theme: "dark" | "light";
  mode: "chat" | "task";
}

const SLAT_INDICES = [3, 5, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 24];

export function HeroCanvas({ theme, mode }: HeroCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [failed, setFailed] = useState(false);
  const pausedRef = useRef(paused);
  const themeRef = useRef(theme);
  const modeRef = useRef(mode);
  pausedRef.current = paused;
  themeRef.current = theme;
  modeRef.current = mode;

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const w = wrap.clientWidth || 480;
    const h = wrap.clientHeight || 340;
    renderer.setSize(w, h, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 60);
    camera.position.set(0, 1.9, 8.6);
    camera.lookAt(0, 0, 0);

    const ambient = new THREE.AmbientLight(new THREE.Color(JG_COLORS.text), theme === "dark" ? 0.62 : 0.98);
    const key = new THREE.DirectionalLight(new THREE.Color(JG_COLORS.glowHalo), 1.35);
    key.position.set(4.5, 6.5, 6);
    const rim = new THREE.DirectionalLight(new THREE.Color(JG_COLORS.sun), 0.95);
    rim.position.set(-5, -1.5, 3.5);
    scene.add(ambient, key, rim);

    const rig = new THREE.Group();
    scene.add(rig);

    const slatGeo = new THREE.BoxGeometry(6.8, 0.12, 0.34);
    const slatMats: THREE.MeshStandardMaterial[] = [];
    SLAT_INDICES.forEach((rampIdx, i) => {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(JG_DAY_RAMP[rampIdx]),
        metalness: 0.18,
        roughness: 0.42,
        transparent: true,
        opacity: 0.86,
      });
      slatMats.push(mat);
      const slat = new THREE.Mesh(slatGeo, mat);
      slat.position.set(0, 1.65 - i * 0.25, -1.35);
      slat.rotation.x = 0.56;
      rig.add(slat);
    });

    const planeGeo = new THREE.BoxGeometry(2.15, 1.38, 0.14);
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.19, 1.42, 0.16));

    const winMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(JG_COLORS.sectionWall),
      emissive: new THREE.Color(JG_COLORS.wallHigh),
      emissiveIntensity: 0.5,
      metalness: 0.3,
      roughness: 0.32,
      transparent: true,
      opacity: 0.88,
    });
    const winPlane = new THREE.Mesh(planeGeo, winMat);
    winPlane.position.set(-2.05, 0.12, 0.32);
    const winEdgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(JG_COLORS.sun),
      transparent: true,
      opacity: 0.95,
    });
    const winEdge = new THREE.LineSegments(edgeGeo, winEdgeMat);
    winEdge.position.copy(winPlane.position);

    const macMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(JG_COLORS.sectionWall),
      emissive: new THREE.Color(JG_COLORS.wall),
      emissiveIntensity: 0.4,
      metalness: 0.3,
      roughness: 0.32,
      transparent: true,
      opacity: 0.68,
    });
    const macPlane = new THREE.Mesh(planeGeo, macMat);
    macPlane.position.set(2.05, 0.12, -0.24);
    const macEdgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(JG_DAY_RAMP[13]),
      transparent: true,
      opacity: 0.85,
    });
    const macEdge = new THREE.LineSegments(edgeGeo, macEdgeMat);
    macEdge.position.copy(macPlane.position);

    const railGeo = new THREE.CylinderGeometry(0.045, 0.045, 4.3, 14);
    const railMatA = new THREE.MeshStandardMaterial({
      color: new THREE.Color(JG_COLORS.sun),
      emissive: new THREE.Color(JG_COLORS.beamFar),
      emissiveIntensity: 0.25,
      metalness: 0.5,
      roughness: 0.28,
    });
    const railMatB = new THREE.MeshStandardMaterial({
      color: new THREE.Color(JG_COLORS.frame),
      metalness: 0.45,
      roughness: 0.3,
    });
    const railA = new THREE.Mesh(railGeo, railMatA);
    railA.rotation.z = Math.PI / 2;
    railA.position.set(0, 0.52, 0.06);
    const railB = new THREE.Mesh(railGeo, railMatB);
    railB.rotation.z = Math.PI / 2;
    railB.position.set(0, -0.28, 0.06);

    const pulseGeoA = new THREE.SphereGeometry(0.18, 20, 20);
    const pulseMatA = new THREE.MeshStandardMaterial({
      color: new THREE.Color(JG_COLORS.sun),
      emissive: new THREE.Color(JG_COLORS.beamNear),
      emissiveIntensity: 0.85,
      metalness: 0.25,
      roughness: 0.18,
    });
    const pulseA = new THREE.Mesh(pulseGeoA, pulseMatA);
    pulseA.name = "pulseA";

    const pulseGeoB = new THREE.SphereGeometry(0.145, 20, 20);
    const pulseMatB = new THREE.MeshStandardMaterial({
      color: new THREE.Color(JG_COLORS.glowCore),
      emissive: new THREE.Color(JG_COLORS.glowHalo),
      emissiveIntensity: 0.65,
      metalness: 0.2,
      roughness: 0.18,
    });
    const pulseB = new THREE.Mesh(pulseGeoB, pulseMatB);
    pulseB.name = "pulseB";

    rig.add(winPlane, winEdge, macPlane, macEdge, railA, railB, pulseA, pulseB);

    const trackA = new THREE.VectorKeyframeTrack("pulseA.position", [0, 1.5, 3], [-1.9, 0.52, 0.06, 0, 0.52, 0.26, 1.9, 0.52, 0.06]);
    trackA.setInterpolation(THREE.InterpolateSmooth);
    const trackB = new THREE.VectorKeyframeTrack("pulseB.position", [0, 1.5, 3], [1.9, -0.28, 0.06, 0, -0.28, -0.14, -1.9, -0.28, 0.06]);
    trackB.setInterpolation(THREE.InterpolateSmooth);

    const mixer = new THREE.AnimationMixer(rig);
    mixer.clipAction(new THREE.AnimationClip("gad-bridge", 3, [trackA, trackB])).play();
    mixer.update(0.45);

    const sunColor = new THREE.Color(JG_COLORS.sun);
    const idleEdgeColor = new THREE.Color(JG_COLORS.soft);

    const pointer = Ola({ x: 0, y: 0 }, 240);
    const onMove = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      pointer.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1));
      pointer.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / Math.max(r.height, 1)) * 2 - 1));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    let inView = true;
    const io = new IntersectionObserver((es) => {
      inView = es[0]?.isIntersecting ?? true;
    }, { threshold: 0.05 });
    io.observe(wrap);

    const clock = new THREE.Clock();
    const renderLoop = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const isChat = modeRef.current === "chat";
      ambient.intensity = themeRef.current === "dark" ? 0.62 : 0.98;
      winMat.opacity = isChat ? 0.92 : 0.56;
      macMat.opacity = isChat ? 0.56 : 0.92;
      winEdgeMat.color.copy(isChat ? sunColor : idleEdgeColor);
      macEdgeMat.color.copy(isChat ? idleEdgeColor : sunColor);

      if (!pausedRef.current && inView && !document.hidden) {
        mixer.update(dt);
        rig.rotation.y = pointer.x * 0.2;
        rig.rotation.x = pointer.y * -0.09;
      }
      renderer.render(scene, camera);
    };

    renderer.render(scene, camera);
    if (!document.hidden) renderer.setAnimationLoop(renderLoop);

    const onVis = () => {
      if (document.hidden) renderer.setAnimationLoop(null);
      else {
        clock.getDelta();
        renderer.setAnimationLoop(renderLoop);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    const fitCamera = (cw: number, ch: number) => {
      const aspect = cw / Math.max(ch, 1);
      camera.aspect = aspect;
      camera.position.z = aspect < 1.3 ? 8.6 * (1.3 / Math.max(aspect, 0.82)) : 8.6;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);
    };
    fitCamera(w, h);

    const ro = new ResizeObserver(() => {
      const nw = wrap.clientWidth || 480;
      const nh = wrap.clientHeight || 340;
      fitCamera(nw, nh);
      renderer.render(scene, camera);
    });
    ro.observe(wrap);

    return () => {
      renderer.setAnimationLoop(null);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      io.disconnect();
      ro.disconnect();
      mixer.stopAllAction();
      slatGeo.dispose();
      slatMats.forEach((m) => m.dispose());
      planeGeo.dispose();
      edgeGeo.dispose();
      winMat.dispose();
      winEdgeMat.dispose();
      macMat.dispose();
      macEdgeMat.dispose();
      railGeo.dispose();
      railMatA.dispose();
      railMatB.dispose();
      pulseGeoA.dispose();
      pulseMatA.dispose();
      pulseGeoB.dispose();
      pulseMatB.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div ref={wrapRef} className="scene-stage" aria-label="3D dual-rail louvred bridge connecting Windows Chat Mode and macOS Task Mode">
      {failed ? (
        <div className="scene-fallback"><p>3D bridge preview unavailable.</p></div>
      ) : (
        <canvas ref={canvasRef} className="scene-canvas" />
      )}
      <div className="scene-controls">
        <span className="scene-legend tabular-nums">
          {mode === "chat" ? "Active: Windows Chat Mode" : "Active: macOS Task Mode"}
        </span>
        <button
          type="button"
          className="scene-toggle-btn capsule-btn"
          data-scene-toggle
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
          <span>{paused ? "Play 3D scene" : "Pause 3D scene"}</span>
        </button>
      </div>
    </div>
  );
}
