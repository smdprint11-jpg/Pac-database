import React, { useEffect, useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react';

interface FadeUpProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  distance?: number;
  duration?: number;
}

/**
 * Smooth GPU-composited fade-up reveal powered by Motion.
 * Respects prefers-reduced-motion and renders content immediately without blocking interaction.
 */
export const FadeUp: React.FC<FadeUpProps> = ({
  children,
  className = '',
  delay = 0,
  distance = 20,
  duration = 0.52,
}) => {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0.01, y: Math.min(distance, 14) }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.02 }}
      transition={{
        duration: Math.min(duration, 0.34),
        delay: Math.min(delay, 0.08),
        ease: [0.22, 1, 0.36, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/**
 * Subtle calm NU-emerald scroll progress bar driven by Motion useScroll + useSpring.
 * Supports either window scroll (landing) or a specific scrollable container (dashboard).
 */
export const ScrollProgressBar: React.FC<{
  containerRef?: React.RefObject<HTMLElement | null>;
  className?: string;
}> = ({ containerRef, className = '' }) => {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll(
    containerRef ? { container: containerRef } : undefined
  );
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 36,
    restDelta: 0.001,
  });

  if (prefersReduced) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className={`pointer-events-none h-[2.5px] bg-gradient-to-r from-[#0F6B43] via-[#209E68] to-[#56C596] ${className}`}
    />
  );
};

function shouldSkipLenis(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  // Touch devices scroll faster and smoother with native momentum scrolling
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  return false;
}

type LenisInstance = import('lenis').default;

let scrollLibsPromise: Promise<{
  Lenis: typeof import('lenis').default;
  gsap: typeof import('gsap').default;
  ScrollTrigger: typeof import('gsap/ScrollTrigger').ScrollTrigger;
}> | null = null;

function loadScrollLibs() {
  if (!scrollLibsPromise) {
    scrollLibsPromise = Promise.all([
      import('lenis'),
      import('gsap'),
      import('gsap/ScrollTrigger'),
    ]).then(([lenisMod, gsapMod, stMod]) => {
      const gsap = gsapMod.default;
      const ScrollTrigger = stMod.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);
      return { Lenis: lenisMod.default, gsap, ScrollTrigger };
    });
  }
  return scrollLibsPromise;
}

let gsapOnlyPromise: Promise<{
  gsap: typeof import('gsap').default;
  ScrollTrigger: typeof import('gsap/ScrollTrigger').ScrollTrigger;
}> | null = null;

function loadGsapLibs() {
  if (!gsapOnlyPromise) {
    gsapOnlyPromise = Promise.all([
      import('gsap'),
      import('gsap/ScrollTrigger'),
    ]).then(([gsapMod, stMod]) => {
      const gsap = gsapMod.default;
      const ScrollTrigger = stMod.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);
      return { gsap, ScrollTrigger };
    });
  }
  return gsapOnlyPromise;
}

/**
 * Initializes lightweight Lenis smooth scrolling on desktop public landing pages
 * and syncs it with GSAP ScrollTrigger. Dynamically loaded after first paint.
 */
export function useLenisSmoothScroll(enabled: boolean): React.MutableRefObject<LenisInstance | null> {
  const lenisRef = useRef<LenisInstance | null>(null);

  useEffect(() => {
    if (!enabled || shouldSkipLenis()) {
      return;
    }

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    const timer = window.setTimeout(() => {
      loadScrollLibs()
        .then(({ Lenis, gsap, ScrollTrigger }) => {
          if (cancelled) return;
          const lenis = new Lenis({
            duration: 0.68,
            easing: (t: number) => 1 - Math.pow(1 - t, 3),
            smoothWheel: true,
            wheelMultiplier: 1.05,
            prevent: (node) => {
              if (!(node instanceof Element)) return false;
              return Boolean(
                node.closest(
                  '[role="dialog"], [data-lenis-prevent], .overflow-y-auto, .overflow-x-auto'
                )
              );
            },
          });

          lenisRef.current = lenis;
          lenis.on('scroll', ScrollTrigger.update);

          const tickerCb = (time: number) => {
            lenis.raf(time * 1000);
          };
          gsap.ticker.add(tickerCb);
          gsap.ticker.lagSmoothing(0);

          cleanup = () => {
            gsap.ticker.remove(tickerCb);
            lenis.destroy();
            lenisRef.current = null;
          };
        })
        .catch(() => {});
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cleanup?.();
    };
  }, [enabled]);

  return lenisRef;
}

/**
 * Initializes lightweight Lenis smooth scrolling inside the desktop dashboard `<main>` container,
 * synced with GSAP ScrollTrigger. Dynamically loaded so mobile and initial boot stay light.
 */
export function useLenisContainerScroll(
  wrapperRef: React.RefObject<HTMLElement | null>,
  contentRef: React.RefObject<HTMLElement | null>,
  enabled = true
): React.MutableRefObject<LenisInstance | null> {
  const lenisRef = useRef<LenisInstance | null>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const content = contentRef.current;
    if (!enabled || !wrapper || !content || shouldSkipLenis()) {
      return;
    }

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    loadScrollLibs()
      .then(({ Lenis, gsap, ScrollTrigger }) => {
        if (cancelled) return;
        const lenis = new Lenis({
          wrapper,
          content,
          duration: 0.62,
          easing: (t: number) => 1 - Math.pow(1 - t, 3),
          smoothWheel: true,
          wheelMultiplier: 1.05,
          prevent: (node) => {
            if (!(node instanceof Element)) return false;
            return Boolean(
              node.closest('[role="dialog"], [data-lenis-prevent], .overflow-x-auto, select, textarea')
            );
          },
        });

        lenisRef.current = lenis;
        lenis.on('scroll', ScrollTrigger.update);

        const tickerCb = (time: number) => {
          lenis.raf(time * 1000);
        };
        gsap.ticker.add(tickerCb);
        gsap.ticker.lagSmoothing(0);

        let rafId = 0;
        const resizeObserver = new ResizeObserver(() => {
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            lenis.resize();
            ScrollTrigger.refresh();
          });
        });
        resizeObserver.observe(content);

        cleanup = () => {
          if (rafId) cancelAnimationFrame(rafId);
          resizeObserver.disconnect();
          gsap.ticker.remove(tickerCb);
          lenis.destroy();
          lenisRef.current = null;
        };
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [wrapperRef, contentRef, enabled]);

  return lenisRef;
}

/**
 * Snappy GSAP stagger fade-up for card grids and dashboard KPI rows.
 * Dynamically loads GSAP so initial landing load stays light.
 */
export function useGsapStaggerFadeUp(
  containerRef: React.RefObject<HTMLElement | null>,
  selector: string,
  deps: React.DependencyList = [],
  scroller?: HTMLElement | null
) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let cancelled = false;
    let revertFn: (() => void) | undefined;

    loadGsapLibs()
      .then(({ gsap }) => {
        if (cancelled || !containerRef.current) return;
        const ctx = gsap.context(() => {
          const targets = containerRef.current!.querySelectorAll(selector);
          if (!targets.length) return;
          gsap.fromTo(
            targets,
            { opacity: 0.01, y: 12 },
            {
              opacity: 1,
              y: 0,
              duration: 0.3,
              stagger: 0.035,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
              scrollTrigger: scroller
                ? {
                    trigger: el,
                    scroller,
                    start: 'top 96%',
                    once: true,
                  }
                : undefined,
            }
          );
        }, containerRef);
        revertFn = () => ctx.revert();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      revertFn?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
