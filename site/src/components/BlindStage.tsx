import { useEffect, useRef, useState } from "react";
import {
  JG_COLORS,
  JG_DAY_RAMP,
  getHorizonTints,
  getPartingScale,
  getRampInk,
  getSlatGradient,
  mixHex,
} from "../theme/jalousieGloam";
import { PauseIcon, PlayIcon } from "./Icons";

const MIN_SLOT = 4;
const MAX_SLOT = 27;
const DEFAULT_SLOT = 19;
const START_MINUTES = 5 * 60;
const STEP_MINUTES = 30;
const SLAT_PITCH = 11.5;
const AUTO_STEP_MS = 1350;

const SLAT_EVENTS: Record<number, string> = {
  5: "Doctor",
  10: "Chat mode",
  17: "MCP ready",
  22: "Fallback",
};

function formatSlotTime(index: number): string {
  const total = START_MINUTES + index * STEP_MINUTES;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getSlotStatus(index: number): { status: string; detail: string } {
  if (index <= 7) {
    return { status: "Dawn check", detail: "Standby until 09:00" };
  }
  if (index <= 13) {
    return { status: "Morning chat", detail: "Chat mode ready until 12:00" };
  }
  if (index <= 18) {
    return { status: "Daylight bridge", detail: "MCP server open until 14:30" };
  }
  if (index <= 22) {
    return { status: "Golden handoff", detail: "Fallback ready until 16:30" };
  }
  return { status: "Dusk standby", detail: "Task mode until 19:00" };
}

export function BlindStage() {
  const [slotIndex, setSlotIndex] = useState(DEFAULT_SLOT);
  const [paused, setPaused] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [dragging, setDragging] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; pointerId: number }>({ active: false, pointerId: -1 });
  const dirRef = useRef<1 | -1>(1);
  const inViewRef = useRef(true);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        inViewRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (!inViewRef.current || document.hidden || hoveredRef.current || focusedRef.current) {
        return;
      }
      setSlotIndex((prev) => {
        let next = prev + dirRef.current;
        if (next >= MAX_SLOT) {
          next = MAX_SLOT;
          dirRef.current = -1;
        } else if (next <= MIN_SLOT) {
          next = MIN_SLOT;
          dirRef.current = 1;
        }
        return next;
      });
    }, AUTO_STEP_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const clamped = Math.max(MIN_SLOT, Math.min(MAX_SLOT, slotIndex));
  const activeHex = JG_DAY_RAMP[clamped];
  const openingTop = clamped === 23 ? mixHex(activeHex, JG_COLORS.haze, 0.35) : activeHex;
  const hazeRatio = clamped >= 24 ? 0.10 : clamped === 23 ? 0.65 : 0.62;
  const openingBottom = mixHex(activeHex, JG_COLORS.haze, hazeRatio);
  const openingInk = clamped >= 24 ? JG_COLORS.text : JG_COLORS.ink;
  const detailOpacity = clamped >= 23 ? 1 : 0.85;
  const { ridge, skyline } = getHorizonTints(activeHex);
  const { status, detail } = getSlotStatus(clamped);
  const clockText = formatSlotTime(clamped);

  const progress = (clamped - MIN_SLOT) / (MAX_SLOT - MIN_SLOT);
  const discLeftPct = 62 + progress * 20;
  const discTopPct = 46 - Math.sin(progress * Math.PI) * 24;

  const updateFromClientY = (clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(rect.height, 1)));
    const next = Math.round(MIN_SLOT + ratio * (MAX_SLOT - MIN_SLOT));
    setSlotIndex(Math.max(MIN_SLOT, Math.min(MAX_SLOT, next)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setPaused(true);
    setDragging(true);
    dragRef.current = { active: true, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    updateFromClientY(e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current = { active: false, pointerId: -1 };
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleRangeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPaused(true);
    setSlotIndex(Number(e.target.value));
  };

  const renderSlat = (index: number) => {
    const hex = JG_DAY_RAMP[index];
    const dist = Math.abs(index - clamped);
    const scale = getPartingScale(dist);
    const isTurned = dist < 4;
    const heightPx = Math.max(3.2, SLAT_PITCH * scale);
    const sparePx = isTurned ? SLAT_PITCH - heightPx : 0;
    const topGap = index < clamped ? sparePx * 0.2 : sparePx * 0.8;
    const bottomGap = sparePx - topGap;
    const showHour = !isTurned && index % 4 === 0;
    const eventLabel = !isTurned ? SLAT_EVENTS[index] : undefined;
    const ink = getRampInk(hex);

    return (
      <div
        key={index}
        className="blind-slat-slot"
        style={{ height: `${SLAT_PITCH}px`, paddingTop: `${topGap}px`, paddingBottom: `${bottomGap}px` }}
        aria-hidden="true"
      >
        <div
          className="blind-slat-blade"
          style={{
            height: `${heightPx}px`,
            background: getSlatGradient(hex),
          }}
        >
          {showHour && (
            <span className="blind-slat-hour tabular-nums" style={{ color: ink }}>
              {formatSlotTime(index)}
            </span>
          )}
          {eventLabel && (
            <span className="blind-slat-event" style={{ color: ink }}>
              {eventLabel}
            </span>
          )}
        </div>
      </div>
    );
  };

  const upperSlats: number[] = [];
  const lowerSlats: number[] = [];
  for (let i = 0; i < JG_DAY_RAMP.length; i += 1) {
    if (i < clamped) upperSlats.push(i);
    else if (i > clamped) lowerSlats.push(i);
  }

  return (
    <div
      ref={rootRef}
      className="blind-component"
      onMouseEnter={() => { hoveredRef.current = true; }}
      onMouseLeave={() => { hoveredRef.current = false; }}
      onFocus={() => { focusedRef.current = true; }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          focusedRef.current = false;
        }
      }}
    >
      <div
        ref={stageRef}
        className={`blind-frame${dragging ? " is-dragging" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{ backgroundColor: JG_COLORS.wall }}
        aria-label="Interactive day-ramp blind. Drag vertically or use the slider below to move the window."
      >
        <div className="blind-stack">{upperSlats.map(renderSlat)}</div>

        <div
          className="blind-opening"
          style={{
            background: `linear-gradient(180deg, ${openingTop} 0%, ${openingBottom} 100%)`,
          }}
        >
          <div
            className="blind-solar-halo"
            aria-hidden="true"
            style={{
              left: `${discLeftPct}%`,
              top: `${discTopPct}%`,
              background: `radial-gradient(circle, ${JG_COLORS.glowCore}F2 0%, ${JG_COLORS.glowHalo}8C 28%, ${JG_COLORS.glowHalo}00 70%)`,
            }}
          >
            <span className="blind-solar-disc" style={{ backgroundColor: JG_COLORS.glowCore }} />
          </div>

          <svg
            className="blind-horizon"
            viewBox="0 0 600 120"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 98 C90 78, 175 94, 270 82 C360 70, 460 90, 600 74 L600 120 L0 120 Z"
              fill={ridge}
              opacity="0.72"
            />
            <path
              d="M0 112 L42 112 L42 96 L78 96 L78 106 L112 106 L112 90 L134 90 L134 104 L182 104 L182 88 L224 88 L224 108 L268 108 L268 94 L310 94 L310 105 L368 105 L368 92 L396 92 L396 102 L444 102 L444 86 L490 86 L490 106 L536 106 L536 94 L574 94 L574 110 L600 110 L600 120 L0 120 Z"
              fill={skyline}
              opacity="0.92"
            />
          </svg>

          <div className="blind-opening-copy" style={{ color: openingInk }}>
            <div className="blind-clock tabular-nums" data-blind-clock>{clockText}</div>
            <div className="blind-status" data-blind-status>{status}</div>
            <div className="blind-detail" style={{ opacity: detailOpacity }}>{detail}</div>
          </div>
        </div>

        <div className="blind-stack">{lowerSlats.map(renderSlat)}</div>

        <span className="blind-cord blind-cord-mid" aria-hidden="true" />
        <span className="blind-cord blind-cord-edge" aria-hidden="true" />
      </div>

      <div className="blind-scrubber-bar">
        <label className="blind-scrubber-label" htmlFor="blind-window-range">
          Day window
        </label>
        <input
          id="blind-window-range"
          type="range"
          min={MIN_SLOT}
          max={MAX_SLOT}
          step={1}
          value={clamped}
          onChange={handleRangeChange}
          className="jg-range blind-range"
          aria-label="Scrub half-hour day window"
          aria-valuetext={`${clockText}, ${status}`}
          data-blind-scrubber
        />
        <span className="blind-scrubber-readout tabular-nums">{clockText}</span>
        <button
          type="button"
          className="ctrl-btn capsule-btn blind-toggle-btn"
          data-blind-toggle
          aria-pressed={paused}
          aria-label={paused ? "Resume automatic blind motion" : "Pause automatic blind motion"}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <PlayIcon size={16} /> : <PauseIcon size={16} />}
        </button>
      </div>
    </div>
  );
}
