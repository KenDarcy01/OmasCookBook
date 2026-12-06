"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AI_CONSENT_EVENT, setAiConsent, type AiConsentRequest } from "@/lib/aiConsent";

/** The one-time "May we send this to the AI?" question (see lib/aiConsent.ts). */
export function AiConsent() {
  const [request, setRequest] = useState<AiConsentRequest | null>(null);
  const yesRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onAsk = (e: Event) => setRequest((e as CustomEvent<AiConsentRequest>).detail);
    window.addEventListener(AI_CONSENT_EVENT, onAsk);
    return () => window.removeEventListener(AI_CONSENT_EVENT, onAsk);
  }, []);
  useEffect(() => { if (request) yesRef.current?.focus(); }, [request]);

  if (!request) return null;
  const answer = (ok: boolean) => {
    setAiConsent(ok);
    request.resolve(ok);
    setRequest(null);
  };

  return (
    <div className="consent-backdrop" role="presentation">
      <div className="panel consent" role="dialog" aria-modal="true" aria-labelledby="consent-h">
        <h2 id="consent-h" style={{ fontSize: 26 }}>Use the AI helpers?</h2>
        <p style={{ margin: 0 }}>The recipe helper and picture maker use AI services run by other companies:</p>
        <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
          <li>
            <b>Anthropic</b> gets what you type or say to the helper, and any photos you give it (a recipe card or a dish), to write the
            recipe out.
          </li>
          <li>
            <b>Google (Gemini)</b> gets a short written description of the dish to paint its picture. Your photos aren&apos;t sent to Google.
          </li>
        </ul>
        <p style={{ margin: 0 }}>
          Your name, email and account details aren&apos;t sent. More in the{" "}
          <Link href="/privacy/" onClick={() => answer(false)}>privacy policy</Link>.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button ref={yesRef} type="button" className="btn" onClick={() => answer(true)}>Yes, use the AI helpers</button>
          <button type="button" className="btn alt" onClick={() => answer(false)}>Not now</button>
        </div>
      </div>
    </div>
  );
}
