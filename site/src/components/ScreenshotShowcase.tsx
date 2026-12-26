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

export function ScreenshotShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const active = SHOTS[activeIndex];

  const openLightbox = useCallback((index: number, trigger?: HTMLButtonElement | null) => {
    setActiveIndex(index);
    if (trigger) openerRef.current = trigger;
    setLightboxOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    window.setTimeout(() => {
      openerRef.current?.focus();
    }, 0);
  }, []);

  const stepShot = useCallback((delta: number) => {
    setActiveIndex((idx) => (idx + delta + SHOTS.length) % SHOTS.length);
  }, []);

  const jumpToShot = useCallback((idx: number) => {
    setActiveIndex(idx);
    const target = document.getElementById(`shot-page-${SHOTS[idx].id}`);
    if (!target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = SHOTS.map((s) => document.getElementById(`shot-page-${s.id}`)).filter(
      (el): el is HTMLElement => el !== null
    );
    if (elements.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const topId = visible[0]?.target.id;
        if (!topId) return;
        const idx = SHOTS.findIndex((s) => `shot-page-${s.id}` === topId);
        if (idx >= 0) setActiveIndex(idx);
      },
      { rootMargin: "-30% 0px -45% 0px", threshold: [0.05, 0.25, 0.5] }
    );
    elements.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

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
    <section id="screenshots" className="band band-alt">
      <div className="f2-container">
        <div className="section-head">
          <h2 className="section-title">Product screenshots</h2>
          <p className="section-desc">
            Four full-width views of the Windows and macOS desktop bridge. Scroll through each page or jump using the tabs below.
          </p>
        </div>

        <div className="screenshot-nav-bar">
          <div className="tab-track" role="tablist" aria-label="Screenshot pages">
            {SHOTS.map((shot, idx) => (
              <button
                key={shot.id}
                type="button"
                role="tab"
                aria-selected={activeIndex === idx}
                className="tab-btn"
                onClick={() => jumpToShot(idx)}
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

        <div className="shot-pages-stack">
          {SHOTS.map((shot, idx) => {
            const isActive = idx === activeIndex;
            return (
              <motion.article
                key={shot.id}
                id={`shot-page-${shot.id}`}
                className={`shot-page${isActive ? " is-active" : ""}`}
                initial={{ opacity: 0, y: 24, filter: "blur(5px)" }}
                whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                animate={isActive ? { opacity: 1, y: 0, filter: "blur(0px)" } : undefined}
                viewport={{ once: true, amount: 0.16 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="shot-page-frame">
                  <button
                    type="button"
                    {...(idx === 0 ? { "data-open-lightbox": "" } : {})}
                    data-open-lightbox-page={shot.id}
                    className="shot-page-media-btn"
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
                      className="shot-page-img"
                    />
                  </button>
                </div>

                <div className="shot-page-foot">
                  <div className="shot-page-copy">
                    <span className={`shot-page-step tabular-nums${isActive ? " is-live" : ""}`}>
                      {shot.step} / 0{SHOTS.length} · {shot.status}
                    </span>
                    <h3 className="shot-page-title">{shot.title}</h3>
                    <p className="shot-page-caption">{shot.caption}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary capsule-btn"
                    onClick={(e) => openLightbox(idx, e.currentTarget)}
                  >
                    <ExpandIcon size={16} />
                    <span>Inspect Full Size</span>
                  </button>
                </div>
              </motion.article>
            );
          })}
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
