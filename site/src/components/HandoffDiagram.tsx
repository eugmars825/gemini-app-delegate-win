import { useEffect, useRef, useState } from "react";
import { createTimeline, stagger, svg } from "animejs";
import { JG_COLORS, JG_DAY_RAMP, mixHex } from "../theme/jalousieGloam";

const RECOMMENDED_ANGLE = 38;
const MIN_ANGLE = 0;
const MAX_ANGLE = 72;
const SLAT_COUNT = 8;
const SLAT_PITCH = 40;
const SLAT_START_Y = 46;
const SLAT_LENGTH = 46;
const BOUNDARY_X = 316;

const CUTAWAY_RAMP = [18, 19, 20, 21, 22, 23, 24, 25];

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
  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [angle, setAngle] = useState(RECOMMENDED_ANGLE);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = createTimeline({ defaults: { ease: "outQuart" } });
    tl.add(svg.createDrawable(el.querySelectorAll(".bridge-wire")), {
      draw: "0 1",
      duration: 640,
      delay: stagger(90),
    }).add(
      el.querySelectorAll(".bridge-node"),
      { opacity: [0.45, 1], translateY: [6, 0], duration: 360, delay: stagger(70) },
      "-=420"
    );
    return () => {
      tl.pause();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const resetToRecommended = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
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
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * (SLAT_LENGTH / 2);
  const dy = Math.sin(rad) * (SLAT_LENGTH / 2);
  const openness = Math.max(0.08, 1 - angle / 84);
  const beamHalf = 14 * openness;
  const beamDrop = Math.tan(Math.min(rad, 1.05)) * 180 + 44;
  const { heading, note } = getFinding(angle);

  return (
    <div ref={wrapRef} className="handoff-section">
      <div className="cutaway-frame" style={{ backgroundColor: JG_COLORS.sectionWall }}>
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

          <path className="bridge-wire" d="M 196 318 L 236 318" stroke={JG_COLORS.sun} strokeWidth="2.6" fill="none" />
          <path className="bridge-wire" d="M 412 318 L 452 318" stroke={JG_COLORS.sun} strokeWidth="2.6" fill="none" />
          <path className="bridge-wire" d="M 628 318 L 668 318" stroke={JG_COLORS.sun} strokeWidth="2.6" fill="none" />

          <g className="bridge-node">
            <rect x="28" y="284" width="168" height="68" rx="14" fill={JG_COLORS.wallHigh} stroke={JG_COLORS.soft} strokeOpacity="0.45" strokeWidth="1.4" />
            <text x="112" y="313" textAnchor="middle" fill={JG_COLORS.text} fontSize="14" fontWeight="600">CLI / MCP Call</text>
            <text x="112" y="334" textAnchor="middle" fill={JG_COLORS.soft} fontSize="12">7 stdio tools</text>
          </g>
          <g className="bridge-node">
            <rect x="236" y="284" width="176" height="68" rx="14" fill={JG_COLORS.wallHigh} stroke={JG_COLORS.soft} strokeOpacity="0.45" strokeWidth="1.4" />
            <text x="324" y="313" textAnchor="middle" fill={JG_COLORS.text} fontSize="14" fontWeight="600">cua-driver UIA</text>
            <text x="324" y="334" textAnchor="middle" fill={JG_COLORS.soft} fontSize="12">No tokens or cookies</text>
          </g>
          <g className="bridge-node">
            <rect x="452" y="284" width="176" height="68" rx="14" fill={JG_COLORS.wallHigh} stroke={JG_COLORS.sun} strokeWidth="1.5" />
            <text x="540" y="313" textAnchor="middle" fill={JG_COLORS.text} fontSize="14" fontWeight="600">Gemini Desktop</text>
            <text x="540" y="334" textAnchor="middle" fill={JG_COLORS.soft} fontSize="12">Gemini.exe / Gemini.app</text>
          </g>
          <g className="bridge-node">
            <rect x="668" y="284" width="184" height="68" rx="14" fill={JG_COLORS.sun} />
            <text x="760" y="313" textAnchor="middle" fill={JG_COLORS.ink} fontSize="14" fontWeight="700">result.md</text>
            <text x="760" y="334" textAnchor="middle" fill={JG_COLORS.ink} fontSize="12">Sentinel handoff</text>
          </g>
        </svg>
      </div>

      <div className="cutaway-controls">
        <div className="cutaway-copy">
          <h3 className="cutaway-finding" data-handoff-finding>{heading}</h3>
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
              if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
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
    </div>
  );
}
