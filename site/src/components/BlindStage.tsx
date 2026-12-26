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

export interface BlindState {
  slotIndex: number;
  clockText: string;
  status: string;
  progress: number;
}

interface BlindStageProps {
  onStateChange?: (state: BlindState) => void;
}

const MIN_SLOT = 8;
const MAX_SLOT = 26;
const REDUCED_SLOT = 9;
const START_MINUTES = 5 * 60;
const STEP_MINUTES = 30;

const SLAT_EVENTS: Record<number, string> = {
  4: "Doctor",
  12: "Chat mode",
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

function getScrollProgress(): number {
  const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
  return Math.max(0, Math.min(1, window.scrollY / maxScroll));
}

export function BlindStage({ onStateChange }: BlindStageProps) {
  const [slotFloat, setSlotFloat] = useState<number>(REDUCED_SLOT);
  const [copyFade, setCopyFade] = useState<number>(1);
  const currentRef = useRef<number>(0);
  const targetRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastReportRef = useRef<{ slot: number; pct: number }>({ slot: -1, pct: -1 });
  const lastFadeRef = useRef<number>(1);
  const onChangeRef = useRef(onStateChange);
  onChangeRef.current = onStateChange;

  useEffect(() => {
    const emit = (slotIdx: number, progress: number) => {
      const pct = Math.round(progress * 100);
      if (lastReportRef.current.slot === slotIdx && lastReportRef.current.pct === pct) return;
      lastReportRef.current = { slot: slotIdx, pct };
      onChangeRef.current?.({
        slotIndex: slotIdx,
        clockText: formatSlotTime(slotIdx),
        status: getSlotStatus(slotIdx).status,
        progress,
      });
    };

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setSlotFloat(REDUCED_SLOT);
      emit(REDUCED_SLOT, 0);
      return;
    }

    const syncFromProgress = (p: number) => {
      const val = MIN_SLOT + p * (MAX_SLOT - MIN_SLOT);
      setSlotFloat(val);
      emit(Math.round(val), p);
    };

    const syncCopyFade = () => {
      const fade = Math.max(0, Math.min(1, 1 - (window.scrollY - 80) / 220));
      if (Math.abs(fade - lastFadeRef.current) > 0.008 || fade === 0 || fade === 1) {
        if (fade !== lastFadeRef.current) {
          lastFadeRef.current = fade;
          setCopyFade(fade);
        }
      }
    };

    const initProgress = getScrollProgress();
    currentRef.current = initProgress;
    targetRef.current = initProgress;
    syncFromProgress(initProgress);
    syncCopyFade();

    const step = () => {
      const diff = targetRef.current - currentRef.current;
      if (Math.abs(diff) < 0.0008) {
        currentRef.current = targetRef.current;
        syncFromProgress(currentRef.current);
        rafRef.current = null;
        return;
      }
      currentRef.current += diff * 0.14;
      syncFromProgress(currentRef.current);
      rafRef.current = window.requestAnimationFrame(step);
    };

    const onScrollOrResize = () => {
      targetRef.current = getScrollProgress();
      syncCopyFade();
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(step);
      }
    };

    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const clamped = Math.max(MIN_SLOT, Math.min(MAX_SLOT, Math.round(slotFloat)));
  const activeHex = JG_DAY_RAMP[clamped];
  const openingTop = clamped === 23 ? mixHex(activeHex, JG_COLORS.haze, 0.35) : activeHex;
  const hazeRatio = clamped >= 24 ? 0.10 : clamped === 23 ? 0.65 : 0.62;
  const openingBottom = mixHex(activeHex, JG_COLORS.haze, hazeRatio);
  const openingInk = clamped >= 24 ? JG_COLORS.text : JG_COLORS.ink;
  const detailOpacity = clamped >= 23 ? 1 : 0.85;
  const { ridge, skyline } = getHorizonTints(activeHex);
  const { status, detail } = getSlotStatus(clamped);
  const clockText = formatSlotTime(clamped);

  const progress = Math.max(0, Math.min(1, (slotFloat - MIN_SLOT) / (MAX_SLOT - MIN_SLOT)));
  const discTopPct = 44 - Math.sin(progress * Math.PI) * 20;

  const renderSlat = (index: number) => {
    const hex = JG_DAY_RAMP[index];
    const dist = Math.abs(index - clamped);
    const scale = getPartingScale(dist);
    const isTurned = dist < 4;
    const heightPct = Math.round(scale * 100);
    const showHour = !isTurned && index % 4 === 0;
    const eventLabel = !isTurned ? SLAT_EVENTS[index] : undefined;
    const ink = getRampInk(hex);
    const alignClass = !isTurned ? "is-flat" : index < clamped ? "is-upper" : "is-lower";

    return (
      <div key={index} className={`blind-bg-slat-slot ${alignClass}`}>
        <div
          className="blind-bg-slat-blade"
          style={{
            height: `${heightPct}%`,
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
      className="blind-bg"
      aria-hidden="true"
      data-blind-bg
      data-slot={clamped}
      style={{ backgroundColor: JG_COLORS.wall }}
    >
      <div className="blind-bg-stack" style={{ flexGrow: upperSlats.length }}>
        {upperSlats.map(renderSlat)}
      </div>

      <div
        className="blind-bg-opening"
        style={{
          background: `linear-gradient(180deg, ${openingTop} 0%, ${openingBottom} 100%)`,
        }}
      >
        <div
          className="blind-solar-halo"
          style={{
            left: `calc(var(--blind-disc-start, 78%) + ${progress * 10}%)`,
            top: `${discTopPct}%`,
            background: `radial-gradient(circle, ${JG_COLORS.glowCore}F2 0%, ${JG_COLORS.glowHalo}8C 28%, ${JG_COLORS.glowHalo}00 70%)`,
          }}
        >
          <span className="blind-solar-disc" style={{ backgroundColor: JG_COLORS.glowCore }} />
        </div>

        <svg
          className="blind-horizon"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
        >
          <path
            d="M0 96 C220 72, 420 96, 660 80 C880 64, 1140 92, 1440 70 L1440 120 L0 120 Z"
            fill={ridge}
            opacity="0.72"
          />
          <path
            d="M0 112 L92 112 L92 94 L164 94 L164 106 L248 106 L248 88 L308 88 L308 104 L412 104 L412 86 L496 86 L496 108 L612 108 L612 92 L716 92 L716 106 L844 106 L844 88 L932 88 L932 102 L1068 102 L1068 84 L1176 84 L1176 106 L1288 106 L1288 92 L1376 92 L1376 110 L1440 110 L1440 120 L0 120 Z"
            fill={skyline}
            opacity="0.92"
          />
        </svg>

        <div className="blind-opening-copy" style={{ color: openingInk, opacity: Number(copyFade.toFixed(3)) }}>
          <div className="blind-clock tabular-nums" data-blind-clock>{clockText}</div>
          <div className="blind-status" data-blind-status>{status}</div>
          <div className="blind-detail" style={{ opacity: detailOpacity }}>{detail}</div>
        </div>
      </div>

      <div className="blind-bg-stack" style={{ flexGrow: lowerSlats.length }}>
        {lowerSlats.map(renderSlat)}
      </div>

      <span className="blind-cord blind-cord-mid" />
      <span className="blind-cord blind-cord-edge" />
      <div className="blind-light-veil" />
    </div>
  );
}
