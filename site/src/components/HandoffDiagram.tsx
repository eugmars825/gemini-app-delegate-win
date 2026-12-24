import { useEffect, useRef } from "react";
import { createTimeline, stagger, svg } from "animejs";

export function HandoffDiagram() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = createTimeline({ defaults: { ease: "outQuart" } });
    tl.add(svg.createDrawable(el.querySelectorAll(".bridge-wire")), { draw: "0 1", duration: 640, delay: stagger(90) })
      .add(el.querySelectorAll(".bridge-node"), { opacity: [0.4, 1], translateY: [6, 0], duration: 360, delay: stagger(70) }, "-=420");
    return () => { tl.pause(); };
  }, []);
  return (
    <div ref={ref} className="diagram-wrap">
      <svg viewBox="0 0 880 128" className="diagram-svg" role="img" aria-label="CLI or MCP call through cua-driver OS accessibility into native Gemini desktop app, capturing Markdown into result.md">
        <path className="bridge-wire" d="M 176 64 L 244 64" stroke="var(--action-primary)" strokeWidth="2.4" fill="none" />
        <path className="bridge-wire" d="M 412 64 L 480 64" stroke="var(--action-primary)" strokeWidth="2.4" fill="none" />
        <path className="bridge-wire" d="M 656 64 L 716 64" stroke="var(--action-primary)" strokeWidth="2.4" fill="none" />
        <g className="bridge-node"><rect x="12" y="34" width="164" height="60" rx="10" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.5" /><text x="94" y="60" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">CLI / MCP Call</text><text x="94" y="79" textAnchor="middle" fill="var(--text-muted)" fontSize="11">7 stdio JSON-RPC tools</text></g>
        <g className="bridge-node"><rect x="244" y="34" width="168" height="60" rx="10" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.5" /><text x="328" y="60" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">cua-driver UIA</text><text x="328" y="79" textAnchor="middle" fill="var(--text-muted)" fontSize="11">No tokens or cookies</text></g>
        <g className="bridge-node"><rect x="480" y="34" width="176" height="60" rx="10" fill="var(--surface-elevated)" stroke="var(--action-primary)" strokeWidth="1.5" /><text x="568" y="60" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">Gemini Desktop</text><text x="568" y="79" textAnchor="middle" fill="var(--text-muted)" fontSize="11">Gemini.exe / Gemini.app</text></g>
        <g className="bridge-node"><rect x="716" y="34" width="152" height="60" rx="10" fill="var(--action-primary)" /><text x="792" y="60" textAnchor="middle" fill="var(--action-primary-text)" fontSize="13" fontWeight="700">result.md</text><text x="792" y="79" textAnchor="middle" fill="var(--action-primary-text)" fontSize="11">Sentinel handoff</text></g>
      </svg>
    </div>
  );
}
