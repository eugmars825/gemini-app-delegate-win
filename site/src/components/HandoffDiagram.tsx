import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { JG_COLORS, JG_DAY_RAMP, JG_SPRING, mixHex } from "../theme/jalousieGloam";
import { RulerTrack } from "./EditorialChrome";

const RECOMMENDED_ANGLE = 38;
const MIN_ANGLE = 0;
const MAX_ANGLE = 72;
const SLAT_COUNT = 8;
const SLAT_PITCH = 40;
const SLAT_START_Y = 46;
const SLAT_LENGTH = 46;
const BOUNDARY_X = 316;
const HEADER_OFFSET = 64;

const CUTAWAY_RAMP = [18, 19, 20, 21, 22, 23, 24, 25];

const WIRES = [
  { x1: 196, x2: 236, start: 0.15, end: 0.34 },
  { x1: 412, x2: 452, start: 0.44, end: 0.62 },
  { x1: 628, x2: 668, start: 0.72, end: 0.90 },
];

const NODES = [
  { x: 28, w: 168, title: "CLI / MCP Call", sub: "7 stdio tools", tabLabel: "01 CLI / MCP", start: 0.0, end: 0.18, variant: "default" as const },
  { x: 236, w: 176, title: "cua-driver UIA", sub: "No tokens or cookies", tabLabel: "02 cua-driver", start: 0.30, end: 0.46, variant: "default" as const },
  { x: 452, w: 176, title: "Gemini Desktop", sub: "Gemini.exe / Gemini.app", tabLabel: "03 Gemini App", start: 0.58, end: 0.74, variant: "accent" as const },
  { x: 668, w: 184, title: "result.md", sub: "Sentinel handoff", tabLabel: "04 result.md", start: 0.84, end: 1.0, variant: "sun" as const },
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function segmentProgress(pipeT: number, start: number, end: number): number {
  return clamp01((pipeT - start) / Math.max(end - start, 0.01));
}

function angleFromProgress(p: number): number {
  if (p <= 0.5) {
    return Math.round(12 + (p / 0.5) * (RECOMMENDED_ANGLE - 12));
  }
  return Math.round(RECOMMENDED_ANGLE + ((p - 0.5) / 0.5) * (58 - RECOMMENDED_ANGLE));
}

function isPinnedViewport(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.innerWidth >= 840 &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function getFinding(angle: number): { heading: string; note: string } {
  if (angle < 24) {
    return {
      heading: `Wide open at ${angle}°: fast foreground path, higher focus use.`,
      note: "Low louvre tilt lets full clipboard copy run immediately when Gemini.exe holds focus.",
    };
  }
  if (angle <= 48) {
    return {
      heading: `Balanced at ${angle}°: background-first handoff with clean capture.`,
      note: "The 38° recommended angle keeps UIA background calls steady and falls back briefly only for Copy.",
    };
  }
  return {
    heading: `Shielded at ${angle}°: strict background lock, narrower capture path.`,
    note: "Steep tilt minimizes window switches while relying on filtered UIA text extraction.",
  };
}

export function HandoffDiagram() {
  const runwayRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLSpanElement>(null);
  const resetRafRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const currentProgRef = useRef(1);
  const targetProgRef = useRef(1);
  const manualOverrideRef = useRef(false);

  const [angle, setAngle] = useState(RECOMMENDED_ANGLE);
  const [scrollProg, setScrollProg] = useState(1);

  const applyProgress = useCallback((p: number) => {
    const clamped = clamp01(p);
    setScrollProg(clamped);
    const pct = `${(clamped * 100).toFixed(2)}%`;
    if (progressBarRef.current) {
      progressBarRef.current.style.width = pct;
    }
    if (needleRef.current) {
      needleRef.current.style.left = pct;
    }
    if (!manualOverrideRef.current) {
      const nextAngle = angleFromProgress(clamped);
      setAngle((prev) => (prev === nextAngle ? prev : nextAngle));
    }
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      currentProgRef.current = 1;
      targetProgRef.current = 1;
      applyProgress(1);
      setAngle(RECOMMENDED_ANGLE);
      return;
    }

    const computeProgress = () => {
      const runway = runwayRef.current;
      if (!runway) return 0;
      const rect = runway.getBoundingClientRect();
      const scrollable = Math.max(rect.height - (window.innerHeight - HEADER_OFFSET), 1);
      return clamp01((HEADER_OFFSET - rect.top) / scrollable);
    };

    const startTick = () => {
      if (scrollRafRef.current !== null) return;
      const tick = () => {
        const diff = targetProgRef.current - currentProgRef.current;
        if (Math.abs(diff) < 0.0008) {
          currentProgRef.current = targetProgRef.current;
          applyProgress(currentProgRef.current);
          scrollRafRef.current = null;
          return;
        }
        currentProgRef.current += diff * 0.14;
        applyProgress(currentProgRef.current);
        scrollRafRef.current = window.requestAnimationFrame(tick);
      };
      scrollRafRef.current = window.requestAnimationFrame(tick);
    };

    const onScrollOrResize = () => {
      if (!isPinnedViewport()) {
        return;
      }
      targetProgRef.current = computeProgress();
      startTick();
    };

    if (isPinnedViewport()) {
      const init = computeProgress();
      currentProgRef.current = init;
      targetProgRef.current = init;
      applyProgress(init);
    } else {
      currentProgRef.current = 1;
      targetProgRef.current = 1;
      applyProgress(1);
    }

    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [applyProgress]);

  useEffect(() => {
    return () => {
      if (resetRafRef.current !== null) cancelAnimationFrame(resetRafRef.current);
    };
  }, []);

  const jumpToStep = useCallback(
    (idx: number) => {
      const clampedIdx = Math.max(0, Math.min(NODES.length - 1, idx));
      const ratio = clampedIdx / (NODES.length - 1);
      if (!isPinnedViewport() || !runwayRef.current) {
        currentProgRef.current = ratio;
        targetProgRef.current = ratio;
        applyProgress(ratio);
        return;
      }
      const runway = runwayRef.current;
      const runwayTop = runway.getBoundingClientRect().top + window.scrollY;
      const scrollable = Math.max(runway.offsetHeight - (window.innerHeight - HEADER_OFFSET), 1);
      const targetY = runwayTop - HEADER_OFFSET + ratio * scrollable;
      window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
    },
    [applyProgress]
  );

  const resetToRecommended = () => {
    manualOverrideRef.current = true;
    if (resetRafRef.current !== null) cancelAnimationFrame(resetRafRef.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || angle === RECOMMENDED_ANGLE) {
      setAngle(RECOMMENDED_ANGLE);
      return;
    }
    const startVal = angle;
    const startTime = performance.now();
    const duration = 360;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAngle(Math.round(startVal + (RECOMMENDED_ANGLE - startVal) * eased));
      if (t < 1) {
        resetRafRef.current = requestAnimationFrame(tick);
      } else {
        resetRafRef.current = null;
      }
    };
    resetRafRef.current = requestAnimationFrame(tick);
  };

  const activeStep = Math.min(NODES.length - 1, Math.floor(scrollProg * NODES.length));
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * (SLAT_LENGTH / 2);
  const dy = Math.sin(rad) * (SLAT_LENGTH / 2);
  const openness = Math.max(0.08, 1 - angle / 84);
  const beamHalf = 14 * openness;
  const beamDrop = Math.tan(Math.min(rad, 1.05)) * 180 + 44;
  const { heading, note } = getFinding(angle);

  const zoomNorm = clamp01(scrollProg / 0.25);
  const zoomEased = 1 - Math.pow(1 - zoomNorm, 2);
  const frameScale = 0.94 + zoomEased * 0.06;
  const frameOpacity = 0.78 + zoomEased * 0.22;
  const pipeT = scrollProg;

  return (
    <div ref={runwayRef} className="handoff-runway" data-handoff-runway>
      <div className="handoff-sticky">
        <div className="handoff-inner">
          <div className="handoff-header-row">
            <div className="section-head handoff-head">
              <span className="ed-kicker">[ 03 / BRIDGE ]</span>
              <h3 className="handoff-heading">Handoff bridge</h3>
              <span className="handoff-telemetry tabular-nums">
                Angle {angle}° · Stage 0{activeStep + 1} / 0{NODES.length}
              </span>
            </div>
            <div className="screenshot-nav-bar">
              <div className="tab-track tab-track-grid-4" role="tablist" aria-label="Handoff pipeline steps">
                {NODES.map((node, idx) => (
                  <button
                    key={node.title}
                    type="button"
                    role="tab"
                    aria-selected={activeStep === idx}
                    className="tab-btn"
                    onClick={() => jumpToStep(idx)}
                  >
                    {activeStep === idx && (
                      <motion.span layoutId="gad-handoff-pill" className="tab-pill" transition={JG_SPRING} />
                    )}
                    <span className="tab-label">{node.tabLabel}</span>
                  </button>
                ))}
              </div>
              <span className="shot-nav-counter tabular-nums" data-handoff-counter>
                0{activeStep + 1} / 0{NODES.length}
              </span>
            </div>
          </div>

          <div
            className="cutaway-frame"
            data-handoff-frame
            style={{
              background: `linear-gradient(180deg, ${JG_DAY_RAMP[18]} 0%, ${JG_DAY_RAMP[19]} 56%, ${JG_COLORS.haze} 100%) left / 40% 100% no-repeat, ${JG_COLORS.sectionWall}`,
              transform: `scale(${frameScale.toFixed(4)})`,
              opacity: frameOpacity.toFixed(4),
            }}
          >
            <svg
              viewBox="0 0 880 392"
              className="cutaway-svg"
              role="img"
              aria-label="Cut-away louvre diagram showing sunlight beams entering the blue-green room wall across a four-step CLI to result.md bridge"
            >
              <defs>
                <linearGradient id="jg-cutaway-sky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={JG_DAY_RAMP[18]} />
                  <stop offset="56%" stopColor={JG_DAY_RAMP[19]} />
                  <stop offset="100%" stopColor={JG_COLORS.haze} />
                </linearGradient>
                <radialGradient id="jg-cutaway-halo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={JG_COLORS.glowCore} stopOpacity="0.95" />
                  <stop offset="38%" stopColor={JG_COLORS.glowHalo} stopOpacity="0.55" />
                  <stop offset="100%" stopColor={JG_COLORS.glowHalo} stopOpacity="0" />
                </radialGradient>
                <linearGradient id="jg-beam-grad" x1="0" y1="0" x2="1" y2="0.45">
                  <stop offset="0%" stopColor={JG_COLORS.beamNear} stopOpacity={0.95 * openness} />
                  <stop offset="100%" stopColor={JG_COLORS.beamFar} stopOpacity={0.28 * openness} />
                </linearGradient>
                <clipPath id="jg-room-clip">
                  <rect x={BOUNDARY_X} y="0" width={880 - BOUNDARY_X} height="392" />
                </clipPath>
              </defs>

              <rect x="0" y="0" width={BOUNDARY_X} height="392" fill="url(#jg-cutaway-sky)" />
              <rect x={BOUNDARY_X} y="0" width={880 - BOUNDARY_X} height="392" fill={JG_COLORS.sectionWall} />

              <circle cx="152" cy="126" r="102" fill="url(#jg-cutaway-halo)" />
              <circle cx="152" cy="126" r="17" fill={JG_COLORS.glowCore} />

              <g clipPath="url(#jg-room-clip)">
                {Array.from({ length: SLAT_COUNT - 1 }).map((_, idx) => {
                  const yMid = SLAT_START_Y + idx * SLAT_PITCH + SLAT_PITCH / 2;
                  const p1 = `${BOUNDARY_X},${yMid - beamHalf}`;
                  const p2 = `${BOUNDARY_X + 410},${yMid + beamDrop - beamHalf * 1.4}`;
                  const p3 = `${BOUNDARY_X + 410},${yMid + beamDrop + beamHalf * 1.4}`;
                  const p4 = `${BOUNDARY_X},${yMid + beamHalf}`;
                  return <polygon key={idx} points={`${p1} ${p2} ${p3} ${p4}`} fill="url(#jg-beam-grad)" />;
                })}

                <path
                  d="M 624 276 L 624 196 L 780 196 L 780 276 Z"
                  fill={JG_COLORS.silhouette}
                  opacity="0.88"
                />
                <rect x="688" y="276" width="28" height="22" fill={JG_COLORS.silhouette} opacity="0.88" />
                <rect x="596" y="298" width="224" height="14" rx="4" fill={JG_COLORS.silhouette} />
                <rect x="616" y="312" width="16" height="80" fill={JG_COLORS.silhouette} />
                <rect x="784" y="312" width="16" height="80" fill={JG_COLORS.silhouette} />
              </g>

              <line
                x1={BOUNDARY_X}
                y1="0"
                x2={BOUNDARY_X}
                y2="392"
                stroke={JG_COLORS.silhouette}
                strokeOpacity="0.24"
                strokeWidth="2"
              />

              {CUTAWAY_RAMP.map((rampIdx, idx) => {
                const cy = SLAT_START_Y + idx * SLAT_PITCH;
                const x1 = BOUNDARY_X - dx;
                const y1 = cy - dy;
                const x2 = BOUNDARY_X + dx;
                const y2 = cy + dy;
                const slatHex = mixHex(JG_DAY_RAMP[rampIdx], JG_COLORS.glowCore, 0.25);
                return (
                  <g key={idx}>
                    <line
                      x1={x1}
                      y1={y1 + 2}
                      x2={x2}
                      y2={y2 + 2}
                      stroke={JG_COLORS.silhouette}
                      strokeOpacity="0.35"
                      strokeWidth="9"
                      strokeLinecap="round"
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={slatHex}
                      strokeWidth="6.5"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}

              <g className="bridge-pipeline">
                {WIRES.map((wire, idx) => {
                  const wp = segmentProgress(pipeT, wire.start, wire.end);
                  const dotX = wire.x1 + (wire.x2 - wire.x1) * wp;
                  return (
                    <g key={idx}>
                      <path
                        className="bridge-wire"
                        d={`M ${wire.x1} 318 L ${wire.x2} 318`}
                        pathLength={1}
                        stroke={JG_COLORS.sun}
                        strokeWidth="2.6"
                        strokeDasharray="1"
                        strokeDashoffset={(1 - wp).toFixed(4)}
                        fill="none"
                      />
                      {wp > 0 && wp < 1 && (
                        <circle cx={dotX} cy={318} r="4.5" fill={JG_COLORS.sun} />
                      )}
                    </g>
                  );
                })}

                {NODES.map((node, idx) => {
                  const np = segmentProgress(pipeT, node.start, node.end);
                  const nodeOpacity = 0.42 + np * 0.58;
                  const nodeScale = 0.96 + np * 0.04;
                  const isSun = node.variant === "sun";
                  const isAccent = node.variant === "accent";
                  const cx = node.x + node.w / 2;
                  return (
                    <g
                      key={idx}
                      className="bridge-node"
                      data-bridge-node={idx}
                      style={{
                        opacity: nodeOpacity.toFixed(3),
                        transform: `scale(${nodeScale.toFixed(4)})`,
                        transformBox: "fill-box",
                        transformOrigin: "center",
                      }}
                    >
                      <rect
                        x={node.x}
                        y="284"
                        width={node.w}
                        height="68"
                        rx="14"
                        fill={isSun ? JG_COLORS.sun : JG_COLORS.wallHigh}
                        stroke={isSun ? undefined : isAccent ? JG_COLORS.sun : JG_COLORS.soft}
                        strokeOpacity={isSun || isAccent ? undefined : 0.45}
                        strokeWidth={isSun ? undefined : isAccent ? 1.5 : 1.4}
                      />
                      <text
                        x={cx}
                        y="313"
                        textAnchor="middle"
                        fill={isSun ? JG_COLORS.ink : JG_COLORS.text}
                        fontSize="14"
                        fontWeight={isSun ? "700" : "600"}
                      >
                        {node.title}
                      </text>
                      <text
                        x={cx}
                        y="334"
                        textAnchor="middle"
                        fill={isSun ? JG_COLORS.ink : JG_COLORS.soft}
                        fontSize="12"
                      >
                        {node.sub}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          <ol className="handoff-mobile-steps" aria-label="Four-step handoff pipeline">
            {NODES.map((node, idx) => {
              const np = segmentProgress(pipeT, node.start, node.end);
              const isLit = np > 0.25 || activeStep >= idx;
              const isSun = node.variant === "sun" && (np > 0.6 || activeStep === idx);
              return (
                <li
                  key={node.title}
                  className={`handoff-step-card${isLit ? " is-active" : ""}${isSun ? " is-final" : ""}`}
                >
                  <span className="handoff-step-index tabular-nums">0{idx + 1}</span>
                  <strong className="handoff-step-title">{node.title}</strong>
                  <span className="handoff-step-sub">{node.sub}</span>
                </li>
              );
            })}
          </ol>

          <div className="cutaway-controls">
            <div className="cutaway-copy">
              <h4 className="cutaway-finding" data-handoff-finding>{heading}</h4>
              <p className="cutaway-note">{note}</p>
            </div>

            <div className="cutaway-slider-row">
              <label className="cutaway-slider-label" htmlFor="handoff-angle-slider">
                Louvre angle
              </label>
              <input
                id="handoff-angle-slider"
                type="range"
                min={MIN_ANGLE}
                max={MAX_ANGLE}
                step={1}
                value={angle}
                onChange={(e) => {
                  manualOverrideRef.current = true;
                  if (resetRafRef.current !== null) cancelAnimationFrame(resetRafRef.current);
                  setAngle(Number(e.target.value));
                }}
                className="jg-range cutaway-range"
                aria-valuetext={`${angle} degrees`}
                data-handoff-slider
              />
              <span className="cutaway-degree tabular-nums" data-handoff-readout>
                {angle}°
              </span>
            </div>

            <button
              type="button"
              className="sun-capsule-btn"
              data-handoff-reset
              onClick={resetToRecommended}
            >
              Set to {RECOMMENDED_ANGLE}° Recommended
            </button>
          </div>

          <RulerTrack
            fillRef={progressBarRef}
            needleRef={needleRef}
            initialPct={scrollProg * 100}
            dataAttr="handoff"
          />
        </div>
      </div>
    </div>
  );
}
