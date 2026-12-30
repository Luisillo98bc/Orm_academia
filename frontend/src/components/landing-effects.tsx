"use client";

import { useEffect } from "react";

export function LandingEffects() {
  useEffect(() => {
    const root = document.querySelector(".landing-page");
    if (!root) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animations = new Set<Animation>();

    // Focal hero entrance: brief staggered arrival of the main pitch without delaying CTA clarity.
    if (!reduced.matches) {
      const heroItems = root.querySelectorAll(".landing-hero-copy > *");
      heroItems.forEach((item, index) => {
        const anim = item.animate(
          [
            { opacity: 0.72, transform: "translateY(8px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          {
            duration: 320,
            delay: Math.min(index * 55, 165),
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            fill: "backwards",
          },
        );
        animations.add(anim);
        anim.onfinish = () => animations.delete(anim);
      });
    }

    const observed = new WeakSet<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.setAttribute("data-landing-revealed", "true");
        if (reduced.matches) continue;
        const animation = entry.target.animate([
          { opacity: 0.65, transform: "translateY(6px)" },
          { opacity: 1, transform: "translateY(0)" },
        ], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
        animations.add(animation);
        animation.onfinish = () => animations.delete(animation);
      }
    }, { threshold: 0.08 });
    const observe = () => {
      root.querySelectorAll("section > div:first-of-type").forEach(element => {
        if (observed.has(element) || element.closest(".landing-hero")) return;
        observed.add(element);
        observer.observe(element);
      });
    };
    observe();
    // Offers and course cards arrive asynchronously after the initial render.
    const mutations = new MutationObserver(observe);
    mutations.observe(root, { childList: true, subtree: true });
    const stop = () => {
      if (reduced.matches) animations.forEach(animation => animation.cancel());
    };
    reduced.addEventListener("change", stop);
    return () => {
      observer.disconnect();
      mutations.disconnect();
      animations.forEach(animation => animation.cancel());
      reduced.removeEventListener("change", stop);
    };
  }, []);
  return null;
}
