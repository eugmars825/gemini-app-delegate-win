import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { JG_SPRING } from "../theme/jalousieGloam";
import { BracketCorners, RulerTrack } from "./EditorialChrome";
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

const HEADER_OFFSET = 64;
const MAX_SLIDE_INDEX = SHOTS.length - 1;

function isPinnedViewport(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.innerWidth >= 840 &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function ScreenshotShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const runwayRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLSpanElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const currentPosRef = useRef(0);
  const targetPosRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const active = SHOTS[activeIndex];

  const applySlidePos = useCallback((pos: number, progressRatio: number) => {
    const clampedPos = Math.max(0, Math.min(MAX_SLIDE_INDEX, pos));
    if (trackRef.current) {
      trackRef.current.style.transform = `translate3d(${(-clampedPos * 100).toFixed(3)}%, 0, 0)`;
    }
    slideRefs.current.forEach((el, idx) => {
      if (!el) return;
      const dist = Math.min(1, Math.abs(idx - clampedPos));
      const scale = 1 - dist * 0.12;
      const opacity = 1 - dist * 0.58;
      el.style.transform = `scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(4);
    });
    const pct = `${(Math.max(0, Math.min(1, progressRatio)) * 100).toFixed(2)}%`;
    if (progressBarRef.current) {
      progressBarRef.current.style.width = pct;
    }
    if (needleRef.current) {
      needleRef.current.style.left = pct;
    }
  }, []);

  const openLightbox = useCallback((idx: number, trigger?: HTMLButtonElement | null) => {
    setActiveIndex(idx);
    if (trigger) openerRef.current = trigger;
    setLightboxOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    window.setTimeout(() => {
      openerRef.current?.focus();
    }, 0);
  }, []);

  const scrollToChapter = useCallback(
    (idx: number) => {
      const clampedIdx = Math.max(0, Math.min(MAX_SLIDE_INDEX, idx));
      setActiveIndex(clampedIdx);
      if (!isPinnedViewport() || !runwayRef.current) {
        currentPosRef.current = clampedIdx;
        targetPosRef.current = clampedIdx;
        applySlidePos(clampedIdx, clampedIdx / MAX_SLIDE_INDEX);
        return;
      }
      const runway = runwayRef.current;
      const runwayTop = runway.getBoundingClientRect().top + window.scrollY;
      const scrollable = Math.max(runway.offsetHeight - (window.innerHeight - HEADER_OFFSET), 1);
      const targetY = runwayTop - HEADER_OFFSET + (clampedIdx / MAX_SLIDE_INDEX) * scrollable;
      window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
    },
    [applySlidePos]
  );

  const stepShot = useCallback((delta: number) => {
    setActiveIndex((idx) => (idx + delta + SHOTS.length) % SHOTS.length);
  }, []);

  useEffect(() => {
    const startTick = () => {
      if (rafRef.current !== null) return;
      const tick = () => {
        const diff = targetPosRef.current - currentPosRef.current;
        if (Math.abs(diff) < 0.0008) {
          currentPosRef.current = targetPosRef.current;
          applySlidePos(currentPosRef.current, currentPosRef.current / MAX_SLIDE_INDEX);
          const settledIdx = Math.round(currentPosRef.current);
          setActiveIndex((prev) => (prev === settledIdx ? prev : settledIdx));
          rafRef.current = null;
          return;
        }
        currentPosRef.current += diff * 0.16;
        applySlidePos(currentPosRef.current, currentPosRef.current / MAX_SLIDE_INDEX);
        const nextIdx = Math.round(currentPosRef.current);
        setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    };

    const syncFromScroll = () => {
      if (!isPinnedViewport()) {
        return;
      }
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const scrollable = Math.max(rect.height - (window.innerHeight - HEADER_OFFSET), 1);
      const progress = Math.max(0, Math.min(1, (HEADER_OFFSET - rect.top) / scrollable));
      targetPosRef.current = progress * MAX_SLIDE_INDEX;
      startTick();
    };

    if (isPinnedViewport()) {
      const runway = runwayRef.current;
      if (runway) {
        const rect = runway.getBoundingClientRect();
        const scrollable = Math.max(rect.height - (window.innerHeight - HEADER_OFFSET), 1);
        const initProgress = Math.max(0, Math.min(1, (HEADER_OFFSET - rect.top) / scrollable));
        currentPosRef.current = initProgress * MAX_SLIDE_INDEX;
        targetPosRef.current = currentPosRef.current;
        applySlidePos(currentPosRef.current, initProgress);
        setActiveIndex(Math.round(currentPosRef.current));
      }
    } else {
      applySlidePos(0, 0);
    }

    window.addEventListener("scroll", syncFromScroll, { passive: true });
    window.addEventListener("resize", syncFromScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", syncFromScroll);
      window.removeEventListener("resize", syncFromScroll);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [applySlidePos]);

  useEffect(() => {
    if (!isPinnedViewport()) {
      currentPosRef.current = activeIndex;
      targetPosRef.current = activeIndex;
      applySlidePos(activeIndex, activeIndex / MAX_SLIDE_INDEX);
    }
  }, [activeIndex, applySlidePos]);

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
                <span className="ed-kicker">[ 01 / SCREENS ]</span>
                <h2 className="section-title">Product screenshots</h2>
              </div>
              <div className="screenshot-nav-bar">
                <div className="tab-track tab-track-grid-4" role="tablist" aria-label="Screenshot chapters">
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

            <div className="shot-carousel-viewport">
              <div ref={trackRef} className="shot-carousel-track" data-showcase-track>
                {SHOTS.map((shot, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <div
                      key={shot.id}
                      ref={(el) => {
                        slideRefs.current[idx] = el;
                      }}
                      className={`shot-slide${isActive ? " is-active" : ""}`}
                      aria-hidden={!isActive}
                      data-showcase-slide={idx}
                    >
                      <div className="shot-stage-frame">
                        <button
                          ref={idx === 0 ? openerRef : undefined}
                          type="button"
                          tabIndex={isActive ? 0 : -1}
                          {...(idx === 0 ? { "data-open-lightbox": "" } : {})}
                          data-open-lightbox-slide={idx}
                          className="shot-stage-media-btn"
                          aria-label={`Inspect ${shot.title} full size`}
                          onClick={(e) => openLightbox(idx, e.currentTarget)}
                        >
                          <img
                            src={shot.src}
                            alt={shot.alt}
                            width={1200}
                            height={750}
                            fetchPriority={idx === 0 ? "high" : undefined}
                            loading={idx === 0 ? undefined : "lazy"}
                            className="shot-stage-img"
                          />
                          {isActive && (
                            <span className="shot-hover-badge" aria-hidden="true">
                              <BracketCorners />
                              <span>Inspect detail</span>
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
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
                  className="bracket-btn bracket-icon-btn"
                  aria-label="Previous screenshot"
                  onClick={() => scrollToChapter((activeIndex - 1 + SHOTS.length) % SHOTS.length)}
                >
                  <BracketCorners />
                  <ChevronLeftIcon size={18} />
                </button>
                <button
                  type="button"
                  className="bracket-btn bracket-icon-btn"
                  aria-label="Next screenshot"
                  onClick={() => scrollToChapter((activeIndex + 1) % SHOTS.length)}
                >
                  <BracketCorners />
                  <ChevronRightIcon size={18} />
                </button>
                <button
                  type="button"
                  className="bracket-btn"
                  onClick={(e) => openLightbox(activeIndex, e.currentTarget)}
                >
                  <BracketCorners />
                  <ExpandIcon size={16} />
                  <span>Inspect Full Size</span>
                </button>
              </div>
            </div>

            <RulerTrack
              fillRef={progressBarRef}
              needleRef={needleRef}
              initialPct={(activeIndex / MAX_SLIDE_INDEX) * 100}
              dataAttr="showcase"
            />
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
                  className="bracket-btn bracket-icon-btn lightbox-close"
                  aria-label="Close full-size screenshot dialog"
                  onClick={closeLightbox}
                >
                  <BracketCorners />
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
                <button type="button" className="bracket-btn" onClick={() => stepShot(-1)}>
                  <BracketCorners />
                  <ChevronLeftIcon size={18} />
                  <span>Previous</span>
                </button>
                <span className="lightbox-counter tabular-nums">
                  {activeIndex + 1} / {SHOTS.length}
                </span>
                <button type="button" className="bracket-btn" onClick={() => stepShot(1)}>
                  <BracketCorners />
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
