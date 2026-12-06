"use client";

import { useEffect, useState } from "react";
import { Ingredients } from "@/components/Ingredients";
import type { Recipe } from "@/lib/recipe";

/**
 * Cook mode: the method one step at a time, in big text, with Back and Next.
 * The ingredients are a tap away, and the screen is kept awake while it's open (where the device allows it).
 */
export function CookMode({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const steps = recipe.steps.filter((s) => s.trim());
  // Step -1 is "Get your ingredients ready"; after the last step comes "Enjoy!".
  const [i, setI] = useState(-1);
  const [showIng, setShowIng] = useState(false);
  const last = steps.length - 1;

  // Keep the screen on while cooking, and ask again if the app comes back to the front.
  useEffect(() => {
    type Lock = { release(): Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<Lock> } };
    let lock: Lock | null = null;
    const take = () => { nav.wakeLock?.request("screen").then((l) => { lock = l; }, () => undefined); };
    const again = () => { if (document.visibilityState === "visible") take(); };
    take();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  // Arrow keys on a laptop; Escape closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, steps.length));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, -1));
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length, onClose]);

  // No scrolling the page behind.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const done = i > last;
  return (
    <div className="cook" role="dialog" aria-modal="true" aria-label={`Cooking ${recipe.title}`}>
      <div className="cook-top">
        <button type="button" className="btn alt small" onClick={onClose}>✕ Close</button>
        <b className="cook-title">{recipe.title}</b>
        <button type="button" className="btn alt small" aria-expanded={showIng} onClick={() => setShowIng((v) => !v)}>
          {showIng ? "Hide" : "Ingredients"}
        </button>
      </div>

      {showIng ? (
        <div className="cook-ing">
          <Ingredients ingredients={recipe.ingredients} yieldAmount={recipe.yield_amount} yieldUnit={recipe.yield_unit} />
        </div>
      ) : (
        <div className="cook-body" aria-live="polite">
          {i < 0 ? (
            <>
              <p className="cook-count">Before you start</p>
              <p className="cook-step">Get your ingredients out and weighed.{recipe.oven_c ? ` Then the oven goes on: ${recipe.oven_c} °C${recipe.gas_mark ? `, gas ${recipe.gas_mark}` : ""} (fan ${recipe.oven_c - 20} °C).` : ""}</p>
              <button type="button" className="btn alt" onClick={() => setShowIng(true)}>See the ingredients</button>
            </>
          ) : done ? (
            <>
              <p className="cook-count">All done</p>
              <p className="cook-step hand" style={{ fontSize: 40 }}>Enjoy!</p>
              {recipe.tip && <p className="cook-tip"><b>{recipe.ai_generated ? "Tip" : "Oma's tip"}:</b> {recipe.tip}</p>}
            </>
          ) : (
            <>
              <p className="cook-count">Step {i + 1} of {steps.length}</p>
              <p className="cook-step">{steps[i]}</p>
            </>
          )}
        </div>
      )}

      <div className="cook-nav">
        <button type="button" className="btn alt" disabled={i < 0} onClick={() => { setShowIng(false); setI((n) => Math.max(n - 1, -1)); }}>‹ Back</button>
        {steps.length <= 8 ? (
          <div className="cook-dots" aria-hidden>
            {steps.map((_, k) => <span key={k} className={k === i ? "on" : k < i ? "past" : ""} />)}
          </div>
        ) : (
          // Lots of steps: a plain "3 of 17" fits better than a row of dots.
          <span className="cook-progress" aria-hidden>{i >= 0 && i <= last ? `${i + 1} of ${steps.length}` : ""}</span>
        )}
        {done ? (
          <button type="button" className="btn" onClick={onClose}>Finish</button>
        ) : (
          <button type="button" className="btn" onClick={() => { setShowIng(false); setI((n) => n + 1); }}>
            {i < 0 ? "Start ›" : i === last ? "Done ›" : "Next ›"}
          </button>
        )}
      </div>
    </div>
  );
}
