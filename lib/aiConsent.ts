"use client";

/**
 * Permission to use the AI helpers (App Store guideline 5.1.2(i)): before anything is sent to Anthropic or Google,
 * the person is told what is sent and to whom, and asked. The answer is kept on this device and can be changed
 * under Account. Only admins ever reach the AI helpers.
 */
const KEY = "oma-cookbook:v1:ai-consent";
const EVENT = "oma-ai-consent-request";

export function hasAiConsent(): boolean {
  try { return localStorage.getItem(KEY) === "yes"; } catch { return false; }
}

export function setAiConsent(yes: boolean) {
  try {
    if (yes) localStorage.setItem(KEY, "yes");
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked: we'll simply ask again */ }
}

export type ConsentRequest = { resolve: (yes: boolean) => void };

/** Resolves true once the person has agreed (asking them with the consent dialog if they haven't yet). */
export function requestAiConsent(): Promise<boolean> {
  if (hasAiConsent()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const req: ConsentRequest = {
      resolve: (yes) => {
        setAiConsent(yes);
        resolve(yes);
      },
    };
    // The dialog (components/AiConsentDialog.tsx, in the page layout) picks this up.
    window.dispatchEvent(new CustomEvent<ConsentRequest>(EVENT, { detail: req }));
  });
}

export const AI_CONSENT_EVENT = EVENT;
export const AI_DECLINED = "The AI helper wasn't used, so nothing was sent. You can allow it any time under Account.";
