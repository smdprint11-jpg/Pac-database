import React, { useEffect, useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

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
      initial={{ opacity: 0, y: distance }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{
        duration,
        delay,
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
    stiffness: 220,
    damping: 32,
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

/**
 * Initializes Lenis smooth scrolling on the public landing page and syncs it with GSAP ScrollTrigger.
 * Automatically skipped when disabled or when the user prefers reduced motion.
 */
export function useLenisSmoothScroll(enabled: boolean): React.MutableRefObject<Lenis | null> {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return;
    }

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.4,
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

    return () => {
      gsap.ticker.remove(tickerCb);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [enabled]);

  return lenisRef;
}

/**
 * Initializes Lenis smooth scrolling inside a scrollable dashboard container (`<main>`),
 * synced with GSAP ScrollTrigger so dashboard scroll effects stay fluid and responsive.
 */
export function useLenisContainerScroll(
  wrapperRef: React.RefObject<HTMLElement | null>,
  contentRef: React.RefObject<HTMLElement | null>,
  enabled = true
): React.MutableRefObject<Lenis | null> {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const content = contentRef.current;
    if (!enabled || !wrapper || !content || typeof window === 'undefined') {
      return;
    }

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      wrapper,
      content,
      duration: 0.95,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.92,
      touchMultiplier: 1.35,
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

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      gsap.ticker.remove(tickerCb);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [wrapperRef, contentRef, enabled]);

  return lenisRef;
}

/**
 * Lightweight GSAP ScrollTrigger stagger fade-up for card grids and dashboard KPI rows.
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

    const ctx = gsap.context(() => {
      const targets = el.querySelectorAll(selector);
      if (!targets.length) return;
      gsap.fromTo(
        targets,
        { opacity: 0, y: 18, scale: 0.985 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.5,
          stagger: 0.055,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            scroller: scroller || undefined,
            start: 'top 92%',
            once: true,
          },
        }
      );
    }, containerRef);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
