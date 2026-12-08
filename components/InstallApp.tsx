"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";

// On iPhone/iPad and Android phones, a small dismissible banner points to the App Store or Google Play app.
// On desktop Chrome it offers to install the website as an app. Registers the service worker (public/sw.js).
// Nothing shows in the store apps or once the cookbook is already installed.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const DISMISSED = "oma-store-app-dismissed"; // new key, so people who hid the old install tip see the store links once
export const APP_STORE_URL = "https://apps.apple.com/app/omas-cookbook/id6842367299";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=app.omascookbook.android";

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [store, setStore] = useState<"ios" | "android" | null>(null);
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
    const mobile = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)
      ? "ios" : /Android/.test(ua) ? "android" : null;
    if (mobile) {
      setStore(mobile);
      setShow(true);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      if (mobile) return; // phones get the store app instead
      setPrompt(e as InstallEvent);
      setShow(true);
    };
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
        <strong>{store ? "Get the free Oma\u2019s Cookbook app" : "Keep Oma\u2019s Cookbook on your computer"}</strong>
        <span>{store === "ios" ? "On the App Store for iPhone and iPad." : store === "android" ? "On Google Play for Android." : "It opens like an app and works with no signal."}</span>
      </p>
      {store && (
        <a className="btn small" href={store === "ios" ? APP_STORE_URL : PLAY_STORE_URL} target="_blank" rel="noopener">Get the app</a>
      )}
      {!store && prompt && <button className="btn small" onClick={install}>Install</button>}
      <button className="install-close" onClick={dismiss} aria-label="Not now">×</button>
    </div>
  );
}
