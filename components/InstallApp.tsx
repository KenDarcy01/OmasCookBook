"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";

// The website installs as an app: on Android Chrome offers "Install", on iPhone it's Share → Add to Home Screen.
// Registers the service worker (public/sw.js) and shows a small, dismissible install banner.
// Nothing shows in the store apps or once the cookbook is already installed.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const DISMISSED = "oma-install-dismissed";

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const installed = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
    let dismissed = false;
    try { dismissed = localStorage.getItem(DISMISSED) === "yes"; } catch {}
    if (installed || dismissed) return;

    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)) {
      setIos(true);
      setShow(true);
    }
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallEvent); setShow(true); };
    const onInstalled = () => setShow(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!show) return null;

  const dismiss = () => {
    setShow(false);
    try { localStorage.setItem(DISMISSED, "yes"); } catch {}
  };
  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === "accepted") setShow(false);
  };

  return (
    <div className="install" role="region" aria-label="Install the app">
      <img src="/icons/icon-192.png" alt="" width={44} height={44} />
      <p>
        <strong>Keep Oma&apos;s Cookbook on your phone</strong>
        <span>{ios ? "Tap the Share button, then “Add to Home Screen”." : "It opens like an app and works with no signal."}</span>
      </p>
      {prompt && <button className="btn small" onClick={install}>Install</button>}
      <button className="install-close" onClick={dismiss} aria-label="Not now">×</button>
    </div>
  );
}
