"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { hasAiConsent, setAiConsent } from "@/lib/aiConsent";
import { deleteAccount, signOut, updatePassword, useEditor, usingSupabase } from "@/lib/data";
import { LoginForm } from "./LoginForm";
import { NewPasswordForm } from "./NewPasswordForm";

/** Sign in, change password, sign out, or delete the account. */
export function Account() {
  const { session, isEditor, isDemo, loading } = useEditor();
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [aiOn, setAiOn] = useState(false);
  useEffect(() => setAiOn(hasAiConsent()), []);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState<"account" | "cookbook_access" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (deleted) {
    return (
      <div className="panel" style={{ maxWidth: 520, margin: "60px auto" }} role="status">
        <h1 style={{ fontSize: 30 }}>Account deleted</h1>
        <p style={{ margin: 0 }}>
          {deleted === "account"
            ? "Your cookbook account and sign-in have been deleted, and you're signed out."
            : "Your cookbook access has been removed and you're signed out. Your sign-in is also used by another of the family's apps, so it was kept for that app. Ask Ken if you'd like it removed everywhere."}
        </p>
        <p className="muted" style={{ margin: 0 }}>The family&apos;s recipes stay in the cookbook for everyone to read.</p>
        <Link href="/recipes/" className="btn">Back to the recipes</Link>
      </div>
    );
  }
  if (!usingSupabase) return <p className="panel" style={{ margin: "40px auto", maxWidth: 520 }}>Accounts need the Supabase settings, which this copy of the site doesn&apos;t have.</p>;
  if (loading) return <p className="muted" role="status" style={{ padding: 40, textAlign: "center" }}>One moment…</p>;
  if (!session) return <LoginForm />;

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      setDeleted(await deleteAccount());
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  }

  return (
    <div style={{ maxWidth: 560, margin: "40px auto 60px", display: "grid", gap: 20 }}>
      <div className="panel">
        <h1 style={{ fontSize: 30 }}>Your account</h1>
        <p style={{ margin: 0 }}>
          Signed in as <b>{session.user.email}</b>
          {isDemo
            ? ". This is a demo admin account: you can add recipes and change the ones you add. They're saved as hidden drafts, so the public never sees them."
            : isEditor ? ". You can add and change recipes." : ". This account isn't an admin, so it can only read recipes."}
        </p>
        <button type="button" className="btn alt" onClick={() => signOut()}>Sign out</button>
      </div>

      {isEditor && (
        <div className="panel">
          <h2 style={{ fontSize: 24 }}>AI helpers</h2>
          <p style={{ margin: 0 }}>
            {aiOn
              ? "On. The recipe helper sends what you give it to Anthropic, and the picture maker sends a description of the dish to Google."
              : "Off. You'll be asked before anything is sent to the AI helpers."}{" "}
            <Link href="/privacy/">Privacy policy</Link>
          </p>
          {aiOn && <button type="button" className="btn alt" onClick={() => { setAiConsent(false); setAiOn(false); }}>Turn off the AI helpers</button>}
        </div>
      )}

      <div className="panel">
        <h2 style={{ fontSize: 24 }}>Change password</h2>
        {passwordSaved && <p role="status" style={{ margin: 0, color: "var(--ok)", fontWeight: 600 }}>Saved. Use the new password next time.</p>}
        <NewPasswordForm onSave={async (pw) => { await updatePassword(pw); setPasswordSaved(true); }} />
      </div>

      <div className="panel">
        <h2 style={{ fontSize: 24 }}>Delete account</h2>
        <p style={{ margin: 0 }}>
          This removes your cookbook account and signs you out. The family&apos;s recipes stay in the cookbook.
          See the <Link href="/privacy/">privacy policy</Link> for what&apos;s kept.
        </p>
        {error && <div className="error" role="alert">{error}</div>}
        {!confirming ? (
          <button type="button" className="btn alt" onClick={() => setConfirming(true)}>Delete my account…</button>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            <b>Are you sure? This can&apos;t be undone.</b>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn danger" onClick={remove} disabled={deleting}>
                {deleting ? <><span className="spinner" /> Deleting…</> : "Yes, delete my account"}
              </button>
              <button type="button" className="btn alt" onClick={() => setConfirming(false)} disabled={deleting}>No, keep it</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
