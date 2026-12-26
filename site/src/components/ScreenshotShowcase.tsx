import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { JG_SPRING } from "../theme/jalousieGloam";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, ExpandIcon } from "./Icons";

export interface ShotItem {
  id: string;
  tabLabel: string;
  title: string;
  status: string;
  caption: string;
  src: string;
  alt: string;
  tall?: boolean;
}

const SHOTS: ShotItem[] = [
  {
    id: "doctor",
    tabLabel: "CLI Doctor",
    title: "CLI Doctor",
    status: "Active check",
    caption: "Environment check, Gemini.exe window binding, and example job status output.",
    src: "./media/01-cli-doctor.png",
    alt: "Rounded screenshot of gemini-app-delegate doctor verifying cua-driver and Windows Chat Mode",
    tall: true,
  },
  {
    id: "fallback",
    tabLabel: "Quota Fallback",
    title: "Quota Fallback",
    status: "30-minute window",
    caption: "Inline Antigravity chat commands during an active 30-minute quota fallback window.",
    src: "./media/02-quota-fallback.png",
    alt: "Rounded screenshot showing Antigravity quota fallback hook commands and inline reply flow",
    tall: false,
  },
  {
    id: "mcp",
    tabLabel: "Dual-Mode MCP",
    title: "Dual-Mode MCP",
    status: "7 stdio tools",
    caption: "Windows Chat Mode, macOS Task Mode, and the 7 stdio JSON-RPC MCP tools side by side.",
    src: "./media/03-dual-mode-mcp.png",
    alt: "Rounded screenshot comparing Windows Chat Mode and macOS Task Mode with 7 stdio MCP tools",
    tall: false,
  },
  {
    id: "release",
    tabLabel: "Release v0.2.2",
    title: "Release v0.2.2",
    status: "Verified v0.2.2",
    caption: "Checksums, GitHub Packages npm install command, and Windows and macOS release bundles.",
    src: "./media/04-release-install.png",
    alt: "Rounded screenshot of verified v0.2.2 release archives and install commands",
    tall: true,
  },
];

const LEFT_COLUMN = [SHOTS[0], SHOTS[2]];
const RIGHT_COLUMN = [SHOTS[1], SHOTS[3]];

export function ScreenshotShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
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

  const stepShot = useCallback((delta: number) => {
    setActiveIndex((idx) => (idx + delta + SHOTS.length) % SHOTS.length);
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

  const renderTile = (shot: ShotItem) => {
    const idx = SHOTS.findIndex((s) => s.id === shot.id);
    const isActive = idx === activeIndex;
    return (
      <button
        key={shot.id}
        type="button"
        className={`shot-tile${shot.tall ? " shot-tile-tall" : " shot-tile-compact"}${isActive ? " is-active" : ""}`}
        aria-pressed={isActive}
        onClick={() => setActiveIndex(idx)}
      >
        <div className="shot-tile-media">
          <img
            src={shot.src}
            alt={shot.alt}
            width={1200}
            height={750}
            loading="lazy"
            className="shot-tile-img"
          />
        </div>
        <div className="shot-tile-meta">
          <span className="shot-tile-title">{shot.title}</span>
          <span className={`shot-tile-status${isActive ? " is-live" : ""}`}>{shot.status}</span>
        </div>
      </button>
    );
  };

  return (
    <section id="screenshots" className="band band-alt">
      <div className="f2-container">
        <div className="section-head">
          <h2 className="section-title">Product screenshots</h2>
          <p className="section-desc">
            Four views of the Windows and macOS desktop bridge. Only the selected tile casts the sunlit highlight.
          </p>
        </div>

        <div className="tab-track" role="tablist" aria-label="Screenshot views">
          {SHOTS.map((shot, idx) => (
            <button
              key={shot.id}
              type="button"
              role="tab"
              aria-selected={activeIndex === idx}
              className="tab-btn"
              onClick={() => setActiveIndex(idx)}
            >
              {activeIndex === idx && (
                <motion.span layoutId="gad-shot-pill" className="tab-pill" transition={JG_SPRING} />
              )}
              <span className="tab-label">{shot.tabLabel}</span>
            </button>
          ))}
        </div>

        <div className="showcase-layout">
          <div className="showcase-stage">
            <button
              ref={openerRef}
              type="button"
              data-open-lightbox
              className="showcase-media-btn"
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
                  className="showcase-img"
                  initial={{ opacity: 0, filter: "blur(6px)", scale: 0.992 }}
                  animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
                  exit={{ opacity: 0, filter: "blur(4px)", scale: 0.992 }}
                  transition={{ duration: 0.24, ease: "easeOut" }}
                />
              </AnimatePresence>
            </button>

            <div className="showcase-caption-bar">
              <div>
                <div className="showcase-title">{active.title}</div>
                <p className="showcase-caption">{active.caption}</p>
              </div>
              <button
                type="button"
                className="btn-secondary capsule-btn"
                onClick={() => openLightbox(openerRef.current)}
              >
                <ExpandIcon size={16} />
                <span>Inspect Full Size</span>
              </button>
            </div>
          </div>

          <div className="shot-stagger-grid" aria-label="All screenshot previews">
            <div className="shot-col">{LEFT_COLUMN.map(renderTile)}</div>
            <div className="shot-col shot-col-offset">{RIGHT_COLUMN.map(renderTile)}</div>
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
