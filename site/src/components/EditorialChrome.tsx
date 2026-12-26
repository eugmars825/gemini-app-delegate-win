import type { RefObject } from "react";

const RULER_TICKS = Array.from({ length: 25 }, (_, i) => i);

export function BracketCorners() {
  return (
    <>
      <span className="bk bk-tl" aria-hidden="true" />
      <span className="bk bk-tr" aria-hidden="true" />
      <span className="bk bk-bl" aria-hidden="true" />
      <span className="bk bk-br" aria-hidden="true" />
    </>
  );
}

export function CrosshairMarks() {
  return (
    <>
      <span className="xh xh-tl" aria-hidden="true" />
      <span className="xh xh-tr" aria-hidden="true" />
      <span className="xh xh-bl" aria-hidden="true" />
      <span className="xh xh-br" aria-hidden="true" />
    </>
  );
}

export function DoubleRule({ className = "" }: { className?: string }) {
  return (
    <div className={`ed-double-rule${className ? ` ${className}` : ""}`} aria-hidden="true">
      <span className="ed-rule-tick ed-rule-tick-l" />
      <span className="ed-rule-tick ed-rule-tick-r" />
    </div>
  );
}

interface RulerTrackProps {
  fillRef: RefObject<HTMLDivElement | null>;
  needleRef: RefObject<HTMLSpanElement | null>;
  initialPct: number;
  dataAttr: "showcase" | "handoff";
}

export function RulerTrack({ fillRef, needleRef, initialPct, dataAttr }: RulerTrackProps) {
  const pct = `${Math.max(0, Math.min(100, initialPct)).toFixed(2)}%`;
  const fillData =
    dataAttr === "showcase"
      ? { "data-showcase-progress": "" }
      : { "data-handoff-progress": "" };

  return (
    <div className="ed-ruler" aria-hidden="true">
      <div className="ed-ruler-ticks">
        {RULER_TICKS.map((idx) => (
          <span
            key={idx}
            className={`ed-ruler-tick${idx % 8 === 0 ? " is-major" : ""}`}
            style={{ left: `${(idx / 24) * 100}%` }}
          />
        ))}
      </div>
      <div className="ed-ruler-baseline">
        <div ref={fillRef} className="ed-ruler-fill" style={{ width: pct }} {...fillData} />
      </div>
      <span ref={needleRef} className="ed-ruler-needle" style={{ left: pct }} />
    </div>
  );
}
