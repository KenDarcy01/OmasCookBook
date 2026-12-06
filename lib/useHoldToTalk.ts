"use client";

import { useEffect, useRef, useState } from "react";

// Minimal typing for the browser's built-in speech recognition (Chrome, Edge, Safari, and the phone apps' web view).
type SpeechRec = {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
function getSpeech(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Push-to-talk: hold the button down and talk, let go and it stops listening.
 * When listening ends, `onDone` gets everything that was said (nothing is sent if nothing was heard).
 * Spread `bind` onto a <button>. Space or Enter held down works the same way from a keyboard.
 */
export function useHoldToTalk(onDone: (said: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const held = useRef(false);
  const pressedAt = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => setSupported(Boolean(getSpeech())), []);
  useEffect(() => () => recRef.current?.abort(), []);

  function start() {
    if (held.current) return;
    const Rec = getSpeech();
    if (!Rec) return;
    held.current = true;
    pressedAt.current = Date.now();
    setHint(null);
    setHeard("");
    recRef.current?.abort();
    const rec = new Rec();
    rec.lang = "en-IE";
    rec.continuous = true;
    rec.interimResults = true;
    let finals = "";
    let interim = "";
    rec.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finals = (finals + " " + t).trim();
        else interim += t;
      }
      setHeard((finals + " " + interim).trim());
    };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      recRef.current = null;
      held.current = false;
      setListening(false);
      // Some browsers drop the last words if they weren't marked final yet, so keep those too.
      const said = (finals + " " + interim).trim();
      if (said) done.current(said);
      else if (Date.now() - pressedAt.current < 1200) setHint("Keep the button held down while you talk, then let go.");
      else setHint("I didn't catch that. Hold the button and try again.");
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed") setHint("The microphone is turned off for Oma's Cookbook. Allow it in your phone or browser settings.");
      else if (e.error === "service-not-allowed") setHint("Speaking isn't available here. Type it instead.");
      else if (e.error === "network") setHint("Couldn't reach the speech service. Check the internet and try again.");
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      held.current = false;
      recRef.current = null;
    }
  }

  function stop() {
    if (!held.current) return;
    // Give the last word a moment to land before closing the microphone.
    const rec = recRef.current;
    setTimeout(() => rec?.stop(), 250);
  }

  const bind = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      start();
    },
    onPointerUp: () => stop(),
    onPointerCancel: () => stop(),
    onLostPointerCapture: () => stop(),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); }
    },
    onKeyUp: (e: React.KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); }
    },
  };

  return { supported, listening, heard, hint, bind };
}
