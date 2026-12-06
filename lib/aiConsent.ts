"use client";

/**
 * Apple's App Review Guideline 5.1.2(i): before personal data goes to a third-party AI, say clearly what is sent and
 * to whom, and get the person's OK. Every AI helper call awaits requireAiConsent() first. The first time on a device it
 * opens the <AiConsent> dialog (mounted in the layout); the answer "yes" is remembered on the device.
 * Only admins can reach the AI helpers, so readers never see this.
 */

const KEY = "oma-cookbook:v1:ai-consent";
export const AI_CONSENT_EVENT = "oma-ai-consent";
export type AiConsentRequest = { resolve: (ok: boolean) => void };

export function hasAiConsent(): boolean {
  try { return localStorage.getItem(KEY) === "yes"; } catch { return false; }
}

export function setAiConsent(ok: boolean) {
  try {
    if (ok) localStorage.setItem(KEY, "yes");
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked: we'll just ask again next time */ }
}

let pending: Promise<boolean> | null = null;

/** Resolves when the person has agreed; throws a friendly error if they said no. */
export async function requireAiConsent(): Promise<void> {
  if (hasAiConsent()) return;
  pending ??= new Promise<boolean>((resolve) => {
    window.dispatchEvent(new CustomEvent<AiConsentRequest>(AI_CONSENT_EVENT, { detail: { resolve } }));
  }).finally(() => { pending = null; });
  const ok = await pending;
  if (!ok) throw new Error("The AI helpers are off, so nothing was sent. You can still type a recipe in yourself, or turn them on next time you tap a helper.");
}
