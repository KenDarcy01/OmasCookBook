"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AI_CONSENT_EVENT, type ConsentRequest } from "@/lib/aiConsent";

/** Asks once, before the first use of an AI helper, whether it's OK to send the recipe to the AI services. */
export function AiConsentDialog() {
  const [req, setReq] = useState<ConsentRequest | null>(null);
  useEffect(() => {
    const on = (e: Event) => setReq((e as CustomEvent<ConsentRequest>).detail);
    window.addEventListener(AI_CONSENT_EVENT, on);
    return () => window.removeEventListener(AI_CONSENT_EVENT, on);
  }, []);
  if (!req) return null;
  const answer = (yes: boolean) => { req.resolve(yes); setReq(null); };
  return (
    <div className="consent-backdrop">
      <div className="panel consent" role="dialog" aria-modal="true" aria-labelledby="consent-h">
        <h2 id="consent-h" style={{ fontSize: 24 }}>Use the AI helper?</h2>
        <p style={{ margin: 0 }}>To write, tidy and picture recipes, Oma&apos;s Cookbook sends:</p>
        <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
          <li>what you type or say, and any photos you choose (recipe cards or dishes), to <b>Anthropic</b>, the company behind the Claude AI</li>
          <li>a short description of the finished dish to <b>Google Gemini</b>, to paint its picture</li>
        </ul>
        <p className="small" style={{ margin: 0 }}>
          They use it only to answer your request. Nothing is sent unless you agree, and you can change this any time under Account.
          See the <Link href="/privacy/" onClick={() => answer(false)}>privacy policy</Link>.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => answer(true)}>Allow</button>
          <button type="button" className="btn alt" onClick={() => answer(false)}>Not now</button>
        </div>
      </div>
    </div>
  );
}
