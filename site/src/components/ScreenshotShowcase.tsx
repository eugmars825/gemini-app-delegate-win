import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { JG_SPRING } from "../theme/jalousieGloam";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, ExpandIcon } from "./Icons";

export interface ShotItem {
  id: string;
  step: string;
  tabLabel: string;
  title: string;
  status: string;
  caption: string;
  src: string;
  alt: string;
}

const SHOTS: ShotItem[] = [
  {
    id: "doctor",
    step: "01",
    tabLabel: "01 CLI Doctor",
    title: "CLI Doctor",
    status: "Active check",
    caption: "Environment check, Gemini.exe window binding, and example job status output.",
    src: "./media/01-cli-doctor.png",
    alt: "Rounded screenshot of gemini-app-delegate doctor verifying cua-driver and Windows Chat Mode",
  },
  {
    id: "fallback",
    step: "02",
    tabLabel: "02 Quota Fallback",
    title: "Quota Fallback",
    status: "30-minute window",
    caption: "Inline Antigravity chat commands during an active 30-minute quota fallback window.",
    src: "./media/02-quota-fallback.png",
    alt: "Rounded screenshot showing Antigravity quota fallback hook commands and inline reply flow",
  },
  {
    id: "mcp",
    step: "03",
    tabLabel: "03 Dual-Mode MCP",
    title: "Dual-Mode MCP",
    status: "7 stdio tools",
    caption: "Windows Chat Mode, macOS Task Mode, and the 7 stdio JSON-RPC MCP tools side by side.",
    src: "./media/03-dual-mode-mcp.png",
    alt: "Rounded screenshot comparing Windows Chat Mode and macOS Task Mode with 7 stdio MCP tools",
  },
  {
    id: "release",
    step: "04",
    tabLabel: "04 Release v0.2.2",
    title: "Release v0.2.2",
    status: "Verified v0.2.2",
    caption: "Checksums, GitHub Packages npm install command, and Windows and macOS release bundles.",
    src: "./media/04-release-install.png",
    alt: "Rounded screenshot of verified v0.2.2 release archives and install commands",
  },
];

const HEADER_OFFSET = 72;

function isPinnedViewport(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.innerWidth >= 768 &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function ScreenshotShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const runwayRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const active = SHOTS[activeIndex];

  const openLightbox = useCallback((trigger?: HTMLButtonElement | null) => {
    if (trigger) openerRef.current = trigger;
    setLightboxOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    window.setTimeout(() => {
      openerRef.current?.focus();
    }, 0);
  }, []);

  const scrollToChapter = useCallback((idx: number) => {
    const clampedIdx = Math.max(0, Math.min(SHOTS.length - 1, idx));
    setActiveIndex(clampedIdx);
    if (!isPinnedViewport() || !runwayRef.current) {
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${((clampedIdx + 1) / SHOTS.length) * 100}%`;
      }
      return;
    }
    const runway = runwayRef.current;
    const runwayTop = runway.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(runway.offsetHeight - (window.innerHeight - HEADER_OFFSET), 1);
    const targetY = runwayTop - HEADER_OFFSET + ((clampedIdx + 0.5) / SHOTS.length) * scrollable;
    window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
  }, []);

  const stepShot = useCallback((delta: number) => {
    setActiveIndex((idx) => (idx + delta + SHOTS.length) % SHOTS.length);
  }, []);

  useEffect(() => {
    const syncProgress = () => {
      if (!isPinnedViewport()) {
        return;
      }
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const scrollable = Math.max(rect.height - (window.innerHeight - HEADER_OFFSET), 1);
      const progress = Math.max(0, Math.min(1, (HEADER_OFFSET - rect.top) / scrollable));
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${(progress * 100).toFixed(2)}%`;
      }
      const nextIdx = Math.min(SHOTS.length - 1, Math.floor(progress * SHOTS.length));
      setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
    };

    syncProgress();
    window.addEventListener("scroll", syncProgress, { passive: true });
    window.addEventListener("resize", syncProgress, { passive: true });
    return () => {
      window.removeEventListener("scroll", syncProgress);
      window.removeEventListener("resize", syncProgress);
    };
  }, []);

  useEffect(() => {
    if (!isPinnedViewport() && progressBarRef.current) {
      progressBarRef.current.style.width = `${((activeIndex + 1) / SHOTS.length) * 100}%`;
    }
  }, [activeIndex]);

  useEffect(() => {
    if (!lightboxOpen) return;
    closeBtnRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeLightbox();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepShot(-1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        stepShot(1);
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [lightboxOpen, closeLightbox, stepShot]);

  return (
    <section id="screenshots" className="band band-alt showcase-band">
      <div ref={runwayRef} className="showcase-runway">
        <div className="showcase-sticky">
          <div className="f2-container showcase-inner">
            <div className="showcase-header-row">
              <div className="section-head showcase-head">
                <h2 className="section-title">Product screenshots</h2>
                <p className="section-desc">
                  Scroll through four bridge views, or jump by chapter.
                </p>
              </div>
              <div className="screenshot-nav-bar">
                <div className="tab-track" role="tablist" aria-label="Screenshot chapters">
                  {SHOTS.map((shot, idx) => (
                    <button
                      key={shot.id}
                      type="button"
                      role="tab"
                      aria-selected={activeIndex === idx}
                      className="tab-btn"
                      onClick={() => scrollToChapter(idx)}
                    >
                      {activeIndex === idx && (
                        <motion.span layoutId="gad-shot-pill" className="tab-pill" transition={JG_SPRING} />
                      )}
                      <span className="tab-label">{shot.tabLabel}</span>
                    </button>
                  ))}
                </div>
                <span className="shot-nav-counter tabular-nums">
                  {active.step} / 0{SHOTS.length}
                </span>
              </div>
            </div>

            <div className="shot-stage-frame">
              <button
                ref={openerRef}
                type="button"
                data-open-lightbox
                className="shot-stage-media-btn"
                aria-label={`Inspect ${active.title} full size`}
                onClick={(e) => openLightbox(e.currentTarget)}
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={active.id}
                    src={active.src}
                    alt={active.alt}
                    width={1200}
                    height={750}
                    fetchPriority={activeIndex === 0 ? "high" : "auto"}
                    className="shot-stage-img"
                    initial={{ opacity: 0, filter: "blur(5px)", y: 10, scale: 0.99 }}
                    animate={{ opacity: 1, filter: "blur(0px)", y: 0, scale: 1 }}
                    exit={{ opacity: 0, filter: "blur(4px)", y: -6, scale: 0.99 }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                  />
                </AnimatePresence>
              </button>
            </div>

            <div className="shot-stage-foot">
              <div className="shot-stage-copy">
                <span className="shot-stage-step tabular-nums">
                  {active.step} / 0{SHOTS.length} · {active.status}
                </span>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={active.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <h3 className="shot-stage-title">{active.title}</h3>
                    <p className="shot-stage-caption">{active.caption}</p>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="shot-stage-actions">
                <button
                  type="button"
                  className="ctrl-btn capsule-btn shot-step-btn"
                  aria-label="Previous screenshot"
                  onClick={() => scrollToChapter((activeIndex - 1 + SHOTS.length) % SHOTS.length)}
                >
                  <ChevronLeftIcon size={18} />
                </button>
                <button
                  type="button"
                  className="ctrl-btn capsule-btn shot-step-btn"
                  aria-label="Next screenshot"
                  onClick={() => scrollToChapter((activeIndex + 1) % SHOTS.length)}
                >
                  <ChevronRightIcon size={18} />
                </button>
                <button
                  type="button"
                  className="btn-secondary capsule-btn"
                  onClick={(e) => openLightbox(e.currentTarget)}
                >
                  <ExpandIcon size={16} />
                  <span>Inspect Full Size</span>
                </button>
              </div>
            </div>

            <div className="shot-progress-track" aria-hidden="true">
              <div
                ref={progressBarRef}
                className="shot-progress-fill"
                data-showcase-progress
                style={{ width: `${((activeIndex + 1) / SHOTS.length) * 100}%` }}
              />
              <span className="shot-progress-tick" style={{ left: "25%" }} />
              <span className="shot-progress-tick" style={{ left: "50%" }} />
              <span className="shot-progress-tick" style={{ left: "75%" }} />
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {lightboxOpen && (
          <motion.div
            className="lightbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeLightbox();
            }}
          >
            <motion.div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="lightbox-title"
              className="lightbox-dialog"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <div className="lightbox-head">
                <div>
                  <h3 id="lightbox-title" className="lightbox-title">{active.title}</h3>
                  <p className="lightbox-sub">{active.caption}</p>
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  className="ctrl-btn lightbox-close"
                  aria-label="Close full-size screenshot dialog"
                  onClick={closeLightbox}
                >
                  <CloseIcon size={20} />
                </button>
              </div>

              <div className="lightbox-media-wrap">
                <img
                  src={active.src}
                  alt={active.alt}
                  width={1200}
                  height={750}
                  className="lightbox-img"
                />
              </div>

              <div className="lightbox-foot">
                <button type="button" className="ctrl-btn capsule-btn" onClick={() => stepShot(-1)}>
                  <ChevronLeftIcon size={18} />
                  <span>Previous</span>
                </button>
                <span className="lightbox-counter tabular-nums">
                  {activeIndex + 1} / {SHOTS.length}
                </span>
                <button type="button" className="ctrl-btn capsule-btn" onClick={() => stepShot(1)}>
                  <span>Next</span>
                  <ChevronRightIcon size={18} />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
