"use client";

import { useRef, useState, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { motion, useMotionValue, useTransform } from "framer-motion";
import useScrollScrubVideo from "@/hooks/useScrollScrubVideo";

/* ─── Tunables ─── */
// The film is made for scrubbing by scripts/encode-hero-scrub.sh. Its name carries a version
// because browsers are told to keep it for a year (next.config.js): a new film needs a new name.
const VIDEO_SRC = "/redesign/hero-scrub-v2.mp4";
const VIDEO_DURATION = 10; // seconds
const VIDEO_FPS = 24; // frames per second, 240 frames in all
// Two frames of the film as pictures, made by the same script and kept for a year like it:
// the first (lid on), and frame 220 (lid off, the look the scroll comes to rest on).
const STILL_CLOSED = "/redesign/hero-still-closed-v1.webp";
const STILL_OPEN = "/redesign/hero-still-open-v1.webp";
const NO_PICTURE = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const LANDING_DIM = 0.62; // how dark the veil over the footage is on arrival (0..1)

// Asks for the film while the page's scripts are still on their way. It runs from the HTML, straight
// after the <video>, on the screens that scrub the film and on no others: a phone, a visitor who asked
// for reduced motion and one whose browser saves data get no film from here. After an in-app
// navigation it does not run (React inserts it inert), and the effect below asks instead.
const START_FILM = `(function(){var v=document.currentScript.previousElementSibling,c=navigator.connection;if(v&&matchMedia("(min-width: 768px) and (prefers-reduced-motion: no-preference)").matches&&!(c&&c.saveData)){v.preload="auto";v.src="${VIDEO_SRC}"}})()`;

/**
 * ScrollVideoHero — the cinematic opening act for desktop/tablet (≥768px).
 *
 * A tall wrapper pins a full-screen <video>; scroll progress scrubs the video
 * so the user physically "lifts the sarposh" off the Wazwan traami. Text
 * choreographs with the reveal. On phones this is display:none (the phone hero
 * lives in the swipe rig) and neither the film nor its stills are fetched.
 *
 * The server's HTML already has all of it but the movement: the full scroll
 * length, the pinned stage (sticky, until the hook takes over) and the film's
 * first frame as a picture. A first visit waits seconds for the scripts, and a
 * hero that only grew once they ran carried anyone who had started scrolling
 * straight past the film. Keep the length in CSS, never in state.
 *
 * Reduced motion: one screen tall, the lid already off, no film.
 * If the film cannot be shown at all, the scroll fades the open tray in instead.
 */
export default function ScrollVideoHero() {
  const wrapperRef = useRef(null);
  const stageRef = useRef(null);
  const videoRef = useRef(null);

  const [canEnhance, setCanEnhance] = useState(false); // ≥768px viewport (client-detected)
  const [reducedMotion, setReducedMotion] = useState(false);
  const [saveData, setSaveData] = useState(false); // the browser asks sites to use less data
  const [film, setFilm] = useState("waiting"); // "waiting" | "ready" (its first frame is in) | "failed"

  // Detect viewport + motion preference on the client to avoid SSR mismatch,
  // and to ensure the film is only ever requested on ≥768px screens.
  useEffect(() => {
    const mqDesktop = window.matchMedia("(min-width: 768px)");
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setCanEnhance(mqDesktop.matches);
      setReducedMotion(mqMotion.matches);
      setSaveData(Boolean(navigator.connection && navigator.connection.saveData));
    };
    sync();
    mqDesktop.addEventListener("change", sync);
    mqMotion.addEventListener("change", sync);
    return () => {
      mqDesktop.removeEventListener("change", sync);
      mqMotion.removeEventListener("change", sync);
    };
  }, []);

  const scrub = canEnhance && !reducedMotion;

  // The film is 1.8 MB and the scroll needs it from the first turn of the wheel, so it is asked for
  // by START_FILM, or here as soon as the hero is on a screen that scrubs it. A film fetched only at
  // the first scroll cannot keep up with that scroll. A visitor whose browser asks to save data
  // keeps the still until they scroll, press a key or touch.
  const [engaged, setEngaged] = useState(false);
  const waitForVisitor = scrub && saveData && !engaged;
  useEffect(() => {
    if (!waitForVisitor) return undefined;
    const markEngaged = () => setEngaged(true);
    const options = { capture: true, passive: true };
    const events = ["scroll", "wheel", "keydown", "pointerdown", "touchstart"];
    events.forEach((type) => window.addEventListener(type, markEngaged, options));
    return () => events.forEach((type) => window.removeEventListener(type, markEngaged, options));
  }, [waitForVisitor]);
  const wantsFilm = scrub && !waitForVisitor;
  useEffect(() => {
    const v = videoRef.current;
    if (!wantsFilm || !v || v.getAttribute("src")) return;
    v.preload = "auto";
    v.src = VIDEO_SRC;
  }, [wantsFilm]);

  // The film may have arrived, or failed, before this ran: look first, then listen.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return undefined;
    const onReady = () => setFilm((was) => (was === "failed" ? was : "ready"));
    const onError = () => setFilm("failed");
    if (v.error) onError();
    else if (v.readyState >= 2) onReady();
    v.addEventListener("loadeddata", onReady);
    v.addEventListener("error", onError);
    return () => {
      v.removeEventListener("loadeddata", onReady);
      v.removeEventListener("error", onError);
    };
  }, []);

  // Self-driven progress (0..1). The hook writes to it from rAF + layout reads,
  // so text choreography stays declarative without depending on scroll events.
  const scrollYProgress = useMotionValue(0);

  useScrollScrubVideo({
    wrapperRef,
    stageRef,
    videoRef,
    progress: scrollYProgress,
    duration: VIDEO_DURATION,
    fps: VIDEO_FPS,
    pin: scrub,
  });

  /* ─── Text choreography (the hook holds progress at 0 when nothing is pinned) ─── */
  const introOpacity = useTransform(scrollYProgress, [0, 0.1, 0.2], [1, 1, 0]);
  const introY = useTransform(scrollYProgress, [0, 0.22], [0, -50]);
  const hintOpacity = useTransform(scrollYProgress, [0, 0.06], [1, 0]);
  // Landing dim — the frame sits dark so the type is the hero on arrival, with the
  // lid still plain to see behind it, then clears as you scroll into the reveal.
  const dimOpacity = useTransform(scrollYProgress, [0, 0.32], [LANDING_DIM, 0]);
  // Without a film: the open tray comes up over the closed lid as the scroll goes on.
  const openStillOpacity = useTransform(scrollYProgress, [0.2, 0.6], [0, 1]);

  return (
    <section
      ref={wrapperRef}
      // 300vh is the scroll distance the lid-lift is spread over.
      className="relative hidden h-screen bg-[#050505] md:block motion-safe:md:h-[300vh]"
      aria-label="The Royal Table of Kashmir — Wazwan reveal"
    >
      <div
        ref={stageRef}
        className="sticky inset-x-0 top-0 h-screen w-full overflow-hidden"
      >
        {/* Ambient backdrop — paints instantly, prevents any black flash / CLS */}
        <div className="absolute inset-0 bg-[#050505]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(200,164,106,0.10),transparent_65%)]" />

        {/* The film's first frame, there from the HTML on; with reduced motion, the open tray.
            Below 768px no source matches, so a phone fetches neither. fetchPriority brings it in a
            second sooner at 1.6 Mbit/s, and leaves the first paint where it was (measured). */}
        <picture>
          <source media="(min-width: 768px) and (prefers-reduced-motion: reduce)" srcSet={STILL_OPEN} />
          <source media="(min-width: 768px)" srcSet={STILL_CLOSED} />
          <img src={NO_PICTURE} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
        </picture>

        {/* The scrubbed film, over its own first frame. It has no src in the markup: START_FILM or
            the effect above gives it one, and only where the film is scrubbed. */}
        <video
          ref={videoRef}
          muted
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          disablePictureInPicture
          suppressHydrationWarning
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out motion-reduce:hidden ${
            film === "ready" ? "opacity-100" : "opacity-0"
          }`}
        />
        <script dangerouslySetInnerHTML={{ __html: START_FILM }} />

        {film === "failed" && scrub && (
          <motion.img src={STILL_OPEN} alt="" style={{ opacity: openStillOpacity }} className="absolute inset-0 h-full w-full object-cover" />
        )}

        {/* Legibility gradients over the footage */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050505]/55 via-transparent to-[#050505]/85" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#050505] to-transparent" />

        {/* Scroll-driven landing dim — covers the footage (z below the text),
            cleared by ~⅓ scroll. With reduced motion the frame is shown undimmed. */}
        <motion.div
          style={{ opacity: dimOpacity }}
          className="pointer-events-none absolute inset-0 z-[5] bg-[#050505] motion-reduce:hidden"
        />

        {/* ─── Text layer ─── */}
        <div className="page-shell relative z-10 flex h-full flex-col items-center justify-center text-center">
          {/* Focused legibility scrim — darkens just behind the type so the headline
              stays crisp over busy footage without dimming the whole frame. */}
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{
              width: "min(92vw, 880px)",
              height: "58vh",
              background:
                "radial-gradient(ellipse at center, rgba(5,5,5,0.68) 0%, rgba(5,5,5,0.40) 46%, transparent 72%)",
            }}
          />

          {/* Intro headline — now the hero's single visible title.
              Fades as the scroll goes on; with reduced motion it stays put. */}
          <motion.div style={{ opacity: introOpacity, y: introY }} className="relative px-4">
            <span
              style={{ fontFamily: "var(--font-jetbrains-mono)" }}
              className="text-[0.68rem] font-medium uppercase tracking-[0.44em] text-[#E6C875]"
            >
              The Royal Table of Kashmir
            </span>
            <p
              style={{
                fontFamily: "var(--font-bodoni)",
                textShadow: "0 2px 40px rgba(0,0,0,0.55), 0 1px 3px rgba(0,0,0,0.5)",
              }}
              className="mt-6 text-[clamp(3.25rem,9vw,6.75rem)] font-medium leading-[1.0] tracking-[-0.01em] text-white"
            >
              {/* The gold is a background showing through clear letters, so a text shadow would lie
                  on top of it and turn it to mud; this shadow is drawn behind the finished word. */}
              Unveil the{" "}
              <span className="gold-gradient-text" style={{ textShadow: "none", filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.5))" }}>
                Wazwan.
              </span>
            </p>
            <p className="mx-auto mt-7 max-w-md font-body text-base leading-relaxed tracking-wide text-white/65">
              <span className="motion-reduce:hidden">Scroll to lift the sarposh — </span>
              Kashmir’s grandest feast, course by course.
            </p>
          </motion.div>

          {/* The homepage's single <h1> lives in HomePageHero, shared with mobile. */}
        </div>

        {/* Scroll hint */}
        <motion.div
          style={{ opacity: hintOpacity }}
          className="pointer-events-none absolute bottom-10 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2 motion-reduce:hidden"
        >
          <span className="text-[0.55rem] font-bold uppercase tracking-[0.3em] text-white/50">Scroll to unveil</span>
          <ChevronDown
            size={18}
            className="text-[#C8A46A]/70"
            style={{ animation: "scroll-bounce 2.5s ease-in-out infinite" }}
          />
        </motion.div>
      </div>
    </section>
  );
}
