"use client";

import { useHoldToTalk } from "@/lib/useHoldToTalk";

/** A hold-to-talk microphone button. Renders nothing where the browser can't do speech. */
export function HoldToTalk({
  onDone,
  label = "Hold to talk",
  big = false,
  disabled = false,
  showHeard = true,
  iconOnly = false,
}: {
  onDone: (said: string) => void;
  label?: string;
  big?: boolean;
  disabled?: boolean;
  showHeard?: boolean;
  /** Just the microphone, for beside a text box. */
  iconOnly?: boolean;
}) {
  const { supported, listening, heard, hint, bind } = useHoldToTalk(onDone);
  if (!supported) return null;
  return (
    <div className="ptt-wrap">
      <button
        type="button"
        className={`btn ptt${big ? " big" : " small"}${iconOnly ? " icon" : ""}${listening ? " on" : " alt"}`}
        disabled={disabled}
        aria-pressed={listening}
        aria-label={listening ? "Listening. Let go to stop" : label}
        {...bind}
      >
        {iconOnly ? (listening ? <span className="ptt-dot" aria-hidden /> : "🎙")
          : listening ? <><span className="ptt-dot" aria-hidden /> Listening… let go when done</> : <>🎙 {label}</>}
      </button>
      {showHeard && listening && <p className="ptt-heard" aria-live="polite">{heard || "Go ahead, I'm listening…"}</p>}
      {hint && !listening && <p className="small ptt-hint" role="status">{hint}</p>}
    </div>
  );
}
