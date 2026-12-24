import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Ola from "ola";
import { PauseIcon, PlayIcon } from "./Icons";

interface HeroCanvasProps { theme: "dark" | "light"; mode: "chat" | "task"; }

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
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
    catch { setFailed(true); return; }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const w = wrap.clientWidth || 480;
    const h = wrap.clientHeight || 340;
    renderer.setSize(w, h, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 60);
    camera.position.set(0, 2.2, 8.8);
    camera.lookAt(0, 0, 0);

    const ambient = new THREE.AmbientLight(0xffffff, theme === "dark" ? 0.65 : 1.0);
    const key = new THREE.DirectionalLight(0x99f6e4, 1.3);
    key.position.set(5, 7, 6);
    const rim = new THREE.DirectionalLight(0x14b8b6, 0.85);
    rim.position.set(-5, -2, 3);
    scene.add(ambient, key, rim);

    const rig = new THREE.Group();
    scene.add(rig);

    const winMat = new THREE.MeshStandardMaterial({ color: 0x14b8b6, metalness: 0.35, roughness: 0.3, transparent: true, opacity: 0.42 });
    const winPlane = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.14), winMat);
    winPlane.position.set(-2.05, 0.15, 0.3);
    const winEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.14, 1.39, 0.16)),
      new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.85 })
    );
    winEdge.position.copy(winPlane.position);

    const macMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.35, roughness: 0.3, transparent: true, opacity: 0.34 });
    const macPlane = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.14), macMat);
    macPlane.position.set(2.05, 0.15, -0.3);
    const macEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.14, 1.39, 0.16)),
      new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.85 })
    );
    macEdge.position.copy(macPlane.position);

    const railA = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.2, 12), new THREE.MeshStandardMaterial({ color: 0x14b8b6, metalness: 0.5, roughness: 0.3 }));
    railA.rotation.z = Math.PI / 2;
    railA.position.set(0, 0.55, 0);
    const railB = railA.clone();
    railB.position.set(0, -0.25, 0);

    const pulseA = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 20), new THREE.MeshStandardMaterial({ color: 0x2dd4bf, metalness: 0.4, roughness: 0.2 }));
    pulseA.name = "pulseA";
    const pulseB = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 20), new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.3, roughness: 0.2 }));
    pulseB.name = "pulseB";

    rig.add(winPlane, winEdge, macPlane, macEdge, railA, railB, pulseA, pulseB);

    const tA = new THREE.VectorKeyframeTrack("pulseA.position", [0, 1.5, 3], [-1.9, 0.55, 0, 0, 0.55, 0.2, 1.9, 0.55, 0]);
    tA.setInterpolation(THREE.InterpolateSmooth);
    const tB = new THREE.VectorKeyframeTrack("pulseB.position", [0, 1.5, 3], [1.9, -0.25, 0, 0, -0.25, -0.2, -1.9, -0.25, 0]);
    tB.setInterpolation(THREE.InterpolateSmooth);

    const mixer = new THREE.AnimationMixer(rig);
    mixer.clipAction(new THREE.AnimationClip("gad-bridge", 3, [tA, tB])).play();
    mixer.update(0.5);

    const pointer = Ola({ x: 0, y: 0 }, 240);
    const onMove = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      pointer.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1));
      pointer.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / Math.max(r.height, 1)) * 2 - 1));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    let inView = true;
    const io = new IntersectionObserver((es) => { inView = es[0]?.isIntersecting ?? true; }, { threshold: 0.05 });
    io.observe(wrap);

    const clock = new THREE.Clock();
    const renderLoop = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      ambient.intensity = themeRef.current === "dark" ? 0.65 : 1.05;
      winMat.opacity = modeRef.current === "chat" ? 0.5 : 0.22;
      macMat.opacity = modeRef.current === "task" ? 0.5 : 0.22;
      if (!pausedRef.current && inView && !document.hidden) {
        mixer.update(dt);
        rig.rotation.y = pointer.x * 0.22;
        rig.rotation.x = pointer.y * -0.1;
      }
      renderer.render(scene, camera);
    };
    renderer.render(scene, camera);
    if (!document.hidden) renderer.setAnimationLoop(renderLoop);
    const onVis = () => {
      if (document.hidden) renderer.setAnimationLoop(null);
      else { clock.getDelta(); renderer.setAnimationLoop(renderLoop); }
    };
    document.addEventListener("visibilitychange", onVis);
    const fitCamera = (cw: number, ch: number) => {
      const aspect = cw / Math.max(ch, 1);
      camera.aspect = aspect;
      camera.position.z = aspect < 1.3 ? 8.8 * (1.3 / Math.max(aspect, 0.82)) : 8.8;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);
    };
    fitCamera(w, h);
    const ro = new ResizeObserver(() => {
      const nw = wrap.clientWidth || 480; const nh = wrap.clientHeight || 340;
      fitCamera(nw, nh); renderer.render(scene, camera);
    });
    ro.observe(wrap);
    return () => {
      renderer.setAnimationLoop(null); document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove); io.disconnect(); ro.disconnect();
      mixer.stopAllAction(); renderer.dispose();
    };
  }, []);

  return (
    <div ref={wrapRef} className="scene-stage" aria-label="3D dual-rail bridge connecting Windows Chat Mode and macOS Task Mode">
      {failed ? <div className="scene-fallback"><p>3D preview unavailable.</p></div> : <canvas ref={canvasRef} className="scene-canvas" />}
      <div className="scene-controls">
        <span className="scene-legend tabular-nums">Win Chat Mode / macOS Task Mode</span>
        <button type="button" className="scene-toggle-btn" data-scene-toggle aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          {paused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
          <span>{paused ? "Play 3D scene" : "Pause 3D scene"}</span>
        </button>
      </div>
    </div>
  );
}
