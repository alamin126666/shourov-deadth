import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { motion, AnimatePresence, useAnimationControls } from 'motion/react';
import { AnimatedBlueFlames } from './AnimatedBlueFlames';
import { removeOuterBlackBackground } from '../utils/cutoutImage';
import {
  computeWinGoPrediction,
  getLivePeriodInfo,
  LivePeriodInfo,
  PredictionResult,
  WinGoHistoryItem,
} from '../utils/predictionEngine';

const LOGIN_PANEL_IMAGE_SRC = '/assets/aistudio/image_f39e8469.png';
const PREDICT_PANEL_IMAGE_SRC = '/assets/aistudio/image_cb2d7baa.png';
const LOGO_SRC = '/assets/logo-512.png';

/** Panel access key (client-side gate). */
const PANEL_ACCESS_KEY = 'SHOUROV-DEADTH-0806753E4W3';
const CONTACT_TELEGRAM_URL = 'https://t.me/SOUROV_OWNER_77';

const ORB_SIZE = 76;

const BALL_IMAGES: Record<number, string> = {
  0: '/assets/aistudio/0_4df7a1a1.png',
  1: '/assets/aistudio/1_49176bf8.png',
  2: '/assets/aistudio/2_f01dfc7b.png',
  3: '/assets/aistudio/3_4222b83e.png',
  4: '/assets/aistudio/4_d2fd005e.png',
  5: '/assets/aistudio/5_a3bed5e3.png',
  6: '/assets/aistudio/6_d0758045.png',
  7: '/assets/aistudio/7_4e868eee.png',
  8: '/assets/aistudio/8_7023c2d1.png',
  9: '/assets/aistudio/9_697126e4.png',
};

interface InjectorOverlayProps {
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  onDraggingChange: (dragging: boolean) => void;
}

export const InjectorOverlay: React.FC<InjectorOverlayProps> = ({
  isOpen,
  onToggleOpen,
  onDraggingChange,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);

  const shakeControls = useAnimationControls();

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [loginCutoutSrc, setLoginCutoutSrc] = useState<string>(LOGIN_PANEL_IMAGE_SRC);
  const [predictCutoutSrc, setPredictCutoutSrc] = useState<string>(PREDICT_PANEL_IMAGE_SRC);
  const [loginImgFailed, setLoginImgFailed] = useState<boolean>(false);
  const [predictImgFailed, setPredictImgFailed] = useState<boolean>(false);

  // Login state
  const [accessKey, setAccessKey] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isKeyFocused, setIsKeyFocused] = useState<boolean>(false);

  // Live 30-second UTC Period & Timer state
  const [livePeriod, setLivePeriod] = useState<LivePeriodInfo>(() => getLivePeriodInfo());

  // 1-prediction-per-period lock map & analyzing state
  const [predictionsByPeriod, setPredictionsByPeriod] = useState<Record<string, PredictionResult>>(
    {}
  );
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const analyzingRef = useRef<boolean>(false);

  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 20, y: 90 };
    const panelW = Math.min(window.innerWidth * 0.82, 336);
    const initialX = Math.max(8, Math.round((window.innerWidth - panelW) / 2));
    const initialY = Math.max(48, Math.round(window.innerHeight * 0.16));
    return { x: initialX, y: initialY };
  });

  // Starts dead-center of the background — the logo orb is the first thing users see.
  const [orbPosition, setOrbPosition] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 20, y: 120 };
    return {
      x: Math.max(8, Math.round((window.innerWidth - ORB_SIZE) / 2)),
      y: Math.max(8, Math.round((window.innerHeight - ORB_SIZE) / 2)),
    };
  });

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    target: 'panel' | 'orb';
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
    target: 'panel',
  });

  // Live 1-second UTC tracking loop (30-second periods, 2880/day)
  useEffect(() => {
    const updateClock = () => {
      const nextInfo = getLivePeriodInfo();
      setLivePeriod((prev) => {
        if (prev.periodID !== nextInfo.periodID) {
          // Prune old periods so map stays tiny and fresh
          setPredictionsByPeriod((curr) =>
            curr[nextInfo.periodID] ? { [nextInfo.periodID]: curr[nextInfo.periodID] } : {}
          );
        }
        return nextInfo;
      });
    };

    updateClock();
    const intervalId = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Preload & process both panel cutouts once on mount
  useEffect(() => {
    let cancelled = false;
    removeOuterBlackBackground(LOGIN_PANEL_IMAGE_SRC)
      .then((processed) => {
        if (!cancelled) setLoginCutoutSrc(processed);
      })
      .catch(() => {
        if (!cancelled) setLoginImgFailed(true);
      });

    removeOuterBlackBackground(PREDICT_PANEL_IMAGE_SRC)
      .then((processed) => {
        if (!cancelled) setPredictCutoutSrc(processed);
      })
      .catch(() => {
        if (!cancelled) setPredictImgFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Window-level pointer move/up listeners ensure reliable dragging anywhere over iframes
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag.active) return;
      if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        drag.moved = true;
      }

      if (drag.target === 'panel') {
        const panelWidth = panelRef.current?.offsetWidth || 336;
        const panelHeight = panelRef.current?.offsetHeight || 187;
        const maxX = Math.max(4, window.innerWidth - panelWidth - 4);
        const maxY = Math.max(4, window.innerHeight - panelHeight - 4);
        setPosition({
          x: Math.min(Math.max(4, drag.originX + dx), maxX),
          y: Math.min(Math.max(4, drag.originY + dy), maxY),
        });
      } else {
        const maxX = Math.max(8, window.innerWidth - ORB_SIZE - 8);
        const maxY = Math.max(8, window.innerHeight - ORB_SIZE - 8);
        setOrbPosition({
          x: Math.min(Math.max(8, drag.originX + dx), maxX),
          y: Math.min(Math.max(8, drag.originY + dy), maxY),
        });
      }
    };

    const handleWindowPointerUp = () => {
      const drag = dragStateRef.current;
      if (!drag.active) return;
      drag.active = false;
      drag.pointerId = null;
      onDraggingChange(false);
      // Keep `moved` true just long enough to swallow the click that ends a
      // drag, then release it so keyboard submits / late clicks work again.
      if (drag.moved) {
        window.setTimeout(() => {
          if (!dragStateRef.current.active) {
            dragStateRef.current.moved = false;
          }
        }, 260);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [onDraggingChange]);

  useEffect(() => {
    const handleResize = () => {
      const panelWidth = panelRef.current?.offsetWidth || 336;
      const panelHeight = panelRef.current?.offsetHeight || 187;
      setPosition((prev) => ({
        x: Math.min(Math.max(4, prev.x), Math.max(4, window.innerWidth - panelWidth - 4)),
        y: Math.min(Math.max(4, prev.y), Math.max(4, window.innerHeight - panelHeight - 4)),
      }));
      setOrbPosition((prev) => ({
        x: Math.min(Math.max(8, prev.x), Math.max(8, window.innerWidth - ORB_SIZE - 8)),
        y: Math.min(Math.max(8, prev.y), Math.max(8, window.innerHeight - ORB_SIZE - 8)),
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Escape closes the panel (returns to the logo orb)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onToggleOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onToggleOpen]);

  const startPanelDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    if (
      targetEl.closest('[data-no-drag="true"]') ||
      targetEl.closest('input') ||
      targetEl.closest('a')
    ) {
      return;
    }
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: position.x,
      originY: position.y,
      moved: false,
      target: 'panel',
    };
    onDraggingChange(true);
  };

  const startOrbDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: orbPosition.x,
      originY: orbPosition.y,
      moved: false,
      target: 'orb',
    };
    onDraggingChange(true);
  };

  const handleOrbClick = () => {
    if (!dragStateRef.current.moved) {
      onToggleOpen(true);
    }
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (dragStateRef.current.moved) return;
    const cleaned = accessKey.trim().toUpperCase();
    if (cleaned === PANEL_ACCESS_KEY) {
      setErrorMsg('');
      setAccessKey('');
      setIsLoggedIn(true);
    } else {
      setErrorMsg('INVALID ACCESS KEY');
      shakeControls.start({
        x: [0, -7, 7, -5, 5, -2, 0],
        transition: { duration: 0.36, ease: 'easeInOut' },
      });
      window.setTimeout(() => {
        keyInputRef.current?.focus();
        keyInputRef.current?.select();
      }, 40);
    }
  };

  const currentPrediction = predictionsByPeriod[livePeriod.periodID] ?? null;

  const handleStartAnalysis = async () => {
    if (dragStateRef.current.moved || analyzingRef.current || currentPrediction) {
      return;
    }

    const targetPeriodID = livePeriod.periodID;
    analyzingRef.current = true;
    setIsAnalyzing(true);

    const minAnimDelay = new Promise((resolve) => window.setTimeout(resolve, 1250));

    let historyList: WinGoHistoryItem[] = [];
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 3500);
      const res = await fetch('/api/wingo-history', {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.data?.list)) {
          historyList = json.data.list;
        }
      }
    } catch {
      // Fallback handled gracefully inside computeWinGoPrediction
    }

    await minAnimDelay;

    const result = computeWinGoPrediction(historyList, targetPeriodID);
    setPredictionsByPeriod((prev) => ({
      ...prev,
      [targetPeriodID]: result,
    }));
    analyzingRef.current = false;
    setIsAnalyzing(false);
  };

  const activeCutoutSrc = isLoggedIn ? predictCutoutSrc : loginCutoutSrc;
  const activeImgFailed = isLoggedIn ? predictImgFailed : loginImgFailed;

  return (
    <>
      <AnimatePresence mode="wait">
        {isOpen ? (
          <div
            key="injector-panel-wrapper"
            ref={panelRef}
            onPointerDown={startPanelDrag}
            style={{
              transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
              touchAction: 'none',
            }}
            className="fixed top-0 left-0 z-50 aspect-[1679/937] w-[min(82vw,336px)] cursor-grab select-none active:cursor-grabbing"
          >
            <motion.div
              key={isLoggedIn ? 'predict-panel' : 'login-panel'}
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.86, filter: 'blur(6px)' }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="relative h-full w-full"
            >
              <motion.div animate={shakeControls} className="relative h-full w-full">
                {/* 60fps Live Electric-Blue Flames & Embers Burning Around All 4 Sides */}
                <AnimatedBlueFlames active={true} />

                {/* Active Panel Frame Artwork — rendered at full HD resolution */}
                {!activeImgFailed ? (
                  <img
                    src={activeCutoutSrc}
                    alt={isLoggedIn ? 'Shourov Deadth Panel' : 'Shourov Deadth Panel Login'}
                    draggable={false}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      isLoggedIn ? setPredictImgFailed(true) : setLoginImgFailed(true)
                    }
                    className="animate-electric-aura pointer-events-none relative z-10 h-full w-full object-contain"
                  />
                ) : (
                  <div className="relative z-10 h-full w-full rounded-2xl border-2 border-sky-400/80 bg-gradient-to-br from-slate-950 via-blue-950 to-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.6)]" />
                )}

                {/* Upward Scrolling Flame Surge Highlight Over Outer Fire */}
                {!activeImgFailed && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 overflow-hidden mix-blend-screen"
                    style={{
                      WebkitMaskImage: `url(${activeCutoutSrc})`,
                      maskImage: `url(${activeCutoutSrc})`,
                      WebkitMaskSize: 'contain',
                      maskSize: 'contain',
                      WebkitMaskRepeat: 'no-repeat',
                      maskRepeat: 'no-repeat',
                      WebkitMaskPosition: 'center',
                      maskPosition: 'center',
                    }}
                  >
                    <div
                      className="animate-flame-surge h-full w-full"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(56,189,248,0.02) 0%, rgba(125,211,252,0.34) 18%, rgba(56,189,248,0.06) 35%, rgba(224,242,254,0.28) 52%, rgba(37,99,235,0.02) 70%)',
                        backgroundSize: '100% 200%',
                        WebkitMaskImage:
                          'radial-gradient(ellipse 56% 58% at 62% 52%, transparent 55%, black 88%)',
                        maskImage:
                          'radial-gradient(ellipse 56% 58% at 62% 52%, transparent 55%, black 88%)',
                      }}
                    />
                  </div>
                )}

                {/* Periodic Shimmer Sweep Across Frame */}
                {!activeImgFailed && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
                    style={{
                      WebkitMaskImage: `url(${activeCutoutSrc})`,
                      maskImage: `url(${activeCutoutSrc})`,
                      WebkitMaskSize: 'contain',
                      maskSize: 'contain',
                      WebkitMaskRepeat: 'no-repeat',
                      maskRepeat: 'no-repeat',
                      WebkitMaskPosition: 'center',
                      maskPosition: 'center',
                    }}
                  >
                    <div
                      className="animate-periodic-shimmer h-full w-[38%]"
                      style={{
                        background:
                          'linear-gradient(90deg, transparent 0%, rgba(125,211,252,0.18) 32%, rgba(224,242,254,0.52) 50%, rgba(56,189,248,0.18) 68%, transparent 100%)',
                      }}
                    />
                  </div>
                )}

                {/* Animated Close / Minimize Button Centered Inside Top-Right Corner Diamond */}
                <div
                  style={{
                    left: '92.6%',
                    top: '18.4%',
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute z-30 flex h-8 w-8 items-center justify-center"
                >
                  <motion.button
                    type="button"
                    data-no-drag="true"
                    onClick={() => onToggleOpen(false)}
                    whileHover={{ scale: 1.12 }}
                    whileTap={{ scale: 0.88 }}
                    title="Minimize panel (Esc)"
                    aria-label="Minimize panel"
                    className="group relative flex h-full w-full cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-sky-300"
                  >
                    <span className="pointer-events-none absolute inset-0 rounded-full bg-sky-400/20 blur-[7px] transition-colors duration-300 group-hover:bg-rose-400/25" />

                    <svg
                      viewBox="0 0 40 40"
                      aria-hidden="true"
                      className="animate-spin-slow pointer-events-none absolute inset-0 h-full w-full drop-shadow-[0_0_6px_rgba(56,189,248,0.9)]"
                    >
                      <circle
                        cx="20"
                        cy="20"
                        r="18"
                        fill="none"
                        stroke="#7dd3fc"
                        strokeWidth="1"
                        strokeDasharray="2 5"
                        strokeLinecap="round"
                        opacity="0.75"
                      />
                    </svg>

                    <svg
                      viewBox="0 0 40 40"
                      aria-hidden="true"
                      className="animate-orb-spin-reverse pointer-events-none absolute inset-[9%] h-[82%] w-[82%] drop-shadow-[0_0_5px_rgba(125,211,252,0.85)]"
                    >
                      <circle
                        cx="20"
                        cy="20"
                        r="17"
                        fill="none"
                        stroke="#bae6fd"
                        strokeWidth="1.5"
                        strokeDasharray="17 28"
                        strokeLinecap="round"
                      />
                    </svg>

                    <span className="relative flex h-[68%] w-[68%] items-center justify-center rounded-full border border-sky-200/85 bg-[#041229]/80 shadow-[inset_0_0_8px_rgba(56,189,248,0.75),0_0_10px_rgba(56,189,248,0.9)] backdrop-blur-[1px] transition-all duration-300 group-hover:border-rose-200/90 group-hover:bg-[#28060f]/85 group-hover:shadow-[inset_0_0_8px_rgba(244,63,94,0.7),0_0_14px_rgba(244,63,94,0.9)]">
                      <X className="h-[46%] w-[46%] stroke-[2.6] text-sky-50 drop-shadow-[0_0_5px_rgba(125,211,252,1)] transition-all duration-300 group-hover:rotate-90 group-hover:text-rose-200 group-hover:drop-shadow-[0_0_6px_rgba(244,63,94,1)]" />
                    </span>
                  </motion.button>
                </div>

                {!isLoggedIn ? (
                  /* ==================== PAGE 1 INSIDE INJECTOR: LOGIN PANEL ==================== */
                  <form onSubmit={handleLoginSubmit} noValidate>
                    {/* Smooth focus / error glow that hugs the engraved input frame */}
                    <div
                      aria-hidden="true"
                      style={{
                        left: '43.3%',
                        top: '41.7%',
                        height: '12.4%',
                        width: '46.8%',
                      }}
                      className={`pointer-events-none absolute z-10 rounded-[999px] border transition-all duration-300 ease-out ${
                        errorMsg
                          ? 'border-rose-400/70 bg-rose-500/[0.07] shadow-[0_0_20px_rgba(244,63,94,0.45),inset_0_0_14px_rgba(244,63,94,0.22)]'
                          : isKeyFocused
                            ? 'border-sky-300/70 bg-sky-400/[0.06] shadow-[0_0_20px_rgba(56,189,248,0.42),inset_0_0_14px_rgba(56,189,248,0.2)]'
                            : 'border-transparent bg-transparent'
                      }`}
                    />

                    <input
                      ref={keyInputRef}
                      type="text"
                      value={accessKey}
                      onChange={(e) => {
                        setAccessKey(e.target.value.toUpperCase());
                        if (errorMsg) setErrorMsg('');
                      }}
                      onFocus={() => setIsKeyFocused(true)}
                      onBlur={() => setIsKeyFocused(false)}
                      placeholder={errorMsg ? 'INVALID KEY' : 'ENTER ACCESS KEY'}
                      aria-label="Enter access key"
                      aria-invalid={Boolean(errorMsg)}
                      aria-describedby={errorMsg ? 'login-error' : undefined}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={40}
                      className={`absolute left-[44.0%] top-[42.6%] z-20 h-[10.8%] w-[45.2%] bg-transparent px-1.5 font-hud text-[clamp(9px,2.4vw,11px)] font-bold uppercase tracking-[0.09em] caret-sky-300 transition-colors duration-300 focus:outline-none ${
                        errorMsg
                          ? 'text-rose-300 placeholder:text-rose-300/80'
                          : 'text-white placeholder:text-sky-200/45'
                      }`}
                    />

                    <button
                      type="submit"
                      aria-label="Access Your Death"
                      className="group absolute left-[37.2%] top-[61.8%] z-20 flex h-[13.0%] w-[26.8%] cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors duration-150 hover:bg-sky-400/15 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-sky-400"
                    >
                      <span className="pointer-events-none absolute inset-x-[14%] inset-y-0 rounded-full opacity-0 shadow-[0_0_18px_rgba(56,189,248,0.55)] transition-opacity duration-200 group-hover:opacity-100" />
                    </button>

                    <a
                      href={CONTACT_TELEGRAM_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Contact For Key"
                      className="group absolute left-[65.9%] top-[61.8%] z-20 block h-[13.0%] w-[27.7%] cursor-pointer rounded-full bg-transparent transition-colors duration-150 hover:bg-sky-400/15 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-sky-400"
                    >
                      <span className="pointer-events-none absolute inset-x-[14%] inset-y-0 rounded-full opacity-0 shadow-[0_0_18px_rgba(56,189,248,0.55)] transition-opacity duration-200 group-hover:opacity-100" />
                    </a>

                    {/* Smooth, animated error readout in the free engraved strip below the field */}
                    <div
                      aria-live="polite"
                      id="login-error"
                      className="pointer-events-none absolute left-[44.0%] top-[54.7%] z-20 flex h-[5.4%] w-[45.2%] items-center justify-center"
                    >
                      <AnimatePresence mode="wait">
                        {errorMsg && (
                          <motion.span
                            key={errorMsg}
                            initial={{ opacity: 0, y: -4, filter: 'blur(5px)' }}
                            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                            exit={{ opacity: 0, y: -3, filter: 'blur(5px)' }}
                            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                            className="flex items-center gap-1 whitespace-nowrap font-hud text-[clamp(6px,1.72vw,8.5px)] font-bold uppercase leading-none tracking-[0.17em] text-rose-300 text-engraved-danger"
                          >
                            <AlertTriangle className="h-[0.9em] w-[0.9em] shrink-0" strokeWidth={2.6} />
                            {errorMsg}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                  </form>
                ) : (
                  /* ==================== PAGE 2 INSIDE INJECTOR: PREDICTION PANEL ==================== */
                  <>
                    {/* SLOT 1: Circular Ball Housing (48.24%, 41.35%) */}
                    <div
                      style={{
                        left: '48.24%',
                        top: '41.35%',
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="pointer-events-none absolute z-20 flex aspect-square w-[8.6%] items-center justify-center"
                    >
                      {isAnalyzing ? (
                        /* Analyzing Animation Inside Ball Socket */
                        <div className="relative flex h-full w-full items-center justify-center">
                          <span className="absolute inset-[-18%] animate-ping-soft rounded-full bg-sky-400/25 blur-[2px]" />
                          <svg
                            viewBox="0 0 40 40"
                            className="h-full w-full animate-spin"
                            aria-hidden="true"
                          >
                            <circle
                              cx="20"
                              cy="20"
                              r="16"
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth="2.5"
                              strokeDasharray="24 14"
                              strokeLinecap="round"
                            />
                          </svg>
                          <span className="absolute h-2.5 w-2.5 animate-ping rounded-full bg-sky-300" />
                          <span className="absolute h-2 w-2 rounded-full bg-white shadow-[0_0_8px_#7dd3fc]" />
                        </div>
                      ) : currentPrediction ? (
                        /* Predicted Official Ball PNG */
                        <div className="relative flex h-full w-full items-center justify-center">
                          <span className="animate-soft-breath absolute inset-[-14%] rounded-full bg-sky-400/25 blur-md" />
                          <motion.img
                            key={`${currentPrediction.periodID}-${currentPrediction.number}`}
                            src={BALL_IMAGES[currentPrediction.number] ?? BALL_IMAGES[8]}
                            alt={`Predicted number ${currentPrediction.number}`}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            initial={{ scale: 0.65, opacity: 0.5 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                            className="relative block h-full w-full rounded-full object-contain drop-shadow-[0_0_10px_rgba(56,189,248,0.85)]"
                          />
                        </div>
                      ) : (
                        /* Idle Empty Waiting Animation (No pre-filled number) */
                        <div className="relative flex h-full w-full items-center justify-center">
                          <svg
                            viewBox="0 0 40 40"
                            className="animate-spin-slow h-[88%] w-[88%] opacity-75"
                            aria-hidden="true"
                          >
                            <circle
                              cx="20"
                              cy="20"
                              r="15"
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth="1.4"
                              strokeDasharray="6 6"
                              strokeLinecap="round"
                            />
                          </svg>
                          <motion.span
                            animate={{ scale: [0.75, 1.15, 0.75], opacity: [0.35, 0.85, 0.35] }}
                            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                            className="absolute h-2.5 w-2.5 rounded-full bg-sky-400/70 blur-[1px]"
                          />
                        </div>
                      )}
                    </div>

                    {/* SLOT 2: Right Rectangular Box (61.9%..88.9% X, 34.8%..47.0% Y) */}
                    <div className="pointer-events-none absolute left-[61.9%] top-[34.8%] z-20 flex h-[12.2%] w-[27.0%] flex-col items-center justify-center overflow-hidden">
                      {isAnalyzing ? (
                        /* Analysis Wave Animation Inside Box Center */
                        <div className="relative flex h-full w-full flex-col items-center justify-center gap-1">
                          <div className="animate-scan pointer-events-none absolute inset-y-0 left-0 w-1/2 skew-x-[-20deg] bg-gradient-to-r from-transparent via-sky-300/35 to-transparent" />
                          <div className="flex items-center gap-1">
                            {[0, 1, 2, 3, 4].map((bar) => (
                              <motion.span
                                key={bar}
                                animate={{ scaleY: [0.4, 1.35, 0.4], opacity: [0.5, 1, 0.5] }}
                                transition={{
                                  duration: 0.55,
                                  repeat: Infinity,
                                  delay: bar * 0.09,
                                  ease: 'easeInOut',
                                }}
                                className="h-2.5 w-1 rounded-full bg-sky-300 shadow-[0_0_6px_#38bdf8]"
                              />
                            ))}
                          </div>
                        </div>
                      ) : currentPrediction ? (
                        /* Locked Prediction Result for Current Period (BIG / SMALL only) */
                        <motion.span
                          key={`${currentPrediction.periodID}-${currentPrediction.size}`}
                          initial={{ opacity: 0, scale: 0.85, filter: 'blur(4px)' }}
                          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                          className="font-display-gothic text-[clamp(12px,3.6vw,19px)] font-bold leading-none tracking-[0.12em] text-white drop-shadow-[0_0_10px_rgba(56,189,248,0.95)]"
                        >
                          {currentPrediction.size}
                        </motion.span>
                      ) : (
                        /* Idle Empty Waiting Animation (No pre-filled BIG text) */
                        <div className="flex items-center justify-center gap-1.5 opacity-80">
                          {[0, 1, 2, 3].map((idx) => (
                            <motion.span
                              key={idx}
                              animate={{ opacity: [0.25, 0.95, 0.25], scale: [0.85, 1.15, 0.85] }}
                              transition={{
                                duration: 1.4,
                                repeat: Infinity,
                                delay: idx * 0.18,
                                ease: 'easeInOut',
                              }}
                              className="h-1.5 w-1.5 rotate-45 bg-sky-300 shadow-[0_0_6px_#38bdf8]"
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* SLOT 3: Live PERIOD : 00000 (Last 5 Digits, Compact Font Size) */}
                    <div className="pointer-events-none absolute left-[54.6%] top-[53.5%] z-20 flex h-[6.0%] w-[25.5%] items-center justify-center px-1">
                      <span className="font-mono-tabular whitespace-nowrap text-[clamp(5.5px,1.5vw,7.5px)] font-bold leading-none tracking-[0.08em] text-sky-100 drop-shadow-[0_0_6px_rgba(56,189,248,0.9)]">
                        PERIOD : {livePeriod.periodID.slice(-5)}
                      </span>
                    </div>

                    {/* SLOT 4: Bottom START Bar (1 prediction per period) */}
                    <button
                      type="button"
                      onClick={handleStartAnalysis}
                      disabled={isAnalyzing || Boolean(currentPrediction)}
                      aria-label="Start signal analysis"
                      className="group absolute left-[41.7%] top-[67.0%] z-20 flex h-[9.0%] w-[42.8%] cursor-pointer items-center justify-center overflow-hidden rounded-full transition-all duration-150 hover:bg-sky-400/15 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      {isAnalyzing && (
                        <span className="animate-scan pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-sky-200/45 to-transparent" />
                      )}
                      <span className="pointer-events-none absolute inset-x-[12%] inset-y-[18%] rounded-full opacity-0 shadow-[0_0_20px_rgba(56,189,248,0.5)] transition-opacity duration-200 group-hover:opacity-100" />
                      <span className="font-display-gothic relative z-10 pl-[0.16em] text-[clamp(7.5px,2.1vw,10.5px)] font-black leading-none tracking-[0.16em] text-white drop-shadow-[0_0_8px_rgba(56,189,248,0.95)] transition-colors group-hover:text-sky-100">
                        {isAnalyzing ? 'ANALYZING' : currentPrediction ? 'LOCKED' : 'START'}
                      </span>
                    </button>
                  </>
                )}
              </motion.div>
            </motion.div>
          </div>
        ) : (
          /* Minimized Draggable Logo Injector — rotating cut-out halo around the Shourov logo */
          <div
            key="injector-orb-wrapper"
            ref={orbRef}
            onPointerDown={startOrbDrag}
            style={{
              transform: `translate3d(${orbPosition.x}px, ${orbPosition.y}px, 0)`,
              touchAction: 'none',
            }}
            className="fixed top-0 left-0 z-50 select-none"
          >
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.55 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.55 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              onClick={handleOrbClick}
              title="Open SHOUROV DEADTH PANEL"
              aria-label="Open SHOUROV DEADTH PANEL"
              className="group relative block cursor-grab touch-none rounded-full active:cursor-grabbing"
              style={{ width: ORB_SIZE, height: ORB_SIZE }}
            >
              {/* Breathing energy halo */}
              <span className="animate-orb-halo pointer-events-none absolute -inset-4 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.45),rgba(37,99,235,0.18)_55%,transparent_72%)] blur-md" />

              {/* Spinning cut-out gradient ring hugging the logo */}
              <span
                aria-hidden="true"
                className="animate-orb-spin pointer-events-none absolute -inset-[3px] rounded-full"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(56,189,248,0) 0deg, #38bdf8 45deg, #e0f2fe 72deg, rgba(56,189,248,0) 115deg, rgba(56,189,248,0) 180deg, #0ea5e9 228deg, #bae6fd 258deg, rgba(56,189,248,0) 305deg)',
                  WebkitMaskImage:
                    'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                  maskImage:
                    'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                }}
              />

              {/* Counter-rotating dashed cut ring (the "cut" segments that orbit the logo) */}
              <svg
                viewBox="0 0 100 100"
                aria-hidden="true"
                className="animate-orb-spin-reverse pointer-events-none absolute -inset-[9px] h-[calc(100%+18px)] w-[calc(100%+18px)] drop-shadow-[0_0_5px_rgba(56,189,248,0.9)]"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="47"
                  fill="none"
                  stroke="rgba(125,211,252,0.8)"
                  strokeWidth="1.4"
                  strokeDasharray="10 7 2 7"
                  strokeLinecap="round"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="47"
                  fill="none"
                  stroke="#e0f2fe"
                  strokeWidth="2.6"
                  strokeDasharray="1.5 24"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              </svg>

              {/* Logo core */}
              <span className="absolute inset-0 overflow-hidden rounded-full border border-sky-200/80 bg-[#041229] shadow-[inset_0_0_12px_rgba(2,6,23,0.95),0_0_20px_rgba(56,189,248,0.65)] transition-transform duration-300 group-hover:scale-[1.03]">
                <img
                  src={LOGO_SRC}
                  alt="SHOUROV DEADTH PANEL logo"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: '50% 34%' }}
                />
                <span className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_18%,rgba(125,211,252,0.35),transparent_58%)]" />
                <span className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_16px_rgba(2,6,23,0.8)]" />
                <span className="animate-orb-glint pointer-events-none absolute -inset-y-3 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
              </span>

              {/* Live status dot */}
              <span className="pointer-events-none absolute -right-0.5 -bottom-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#04122b] bg-emerald-400 shadow-[0_0_9px_rgba(52,211,153,0.95)]">
                <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/70" />
              </span>
            </motion.button>

            <motion.span
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0.55, 1, 0.55] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
              className="pointer-events-none absolute top-full left-1/2 mt-2.5 -translate-x-1/2 whitespace-nowrap rounded-full border border-sky-300/35 bg-[#04112b]/90 px-2 py-[3px] font-hud text-[7.5px] font-bold uppercase tracking-[0.28em] text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.35)] backdrop-blur-sm"
            >
              Tap to open
            </motion.span>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
