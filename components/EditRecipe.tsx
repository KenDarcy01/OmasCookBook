"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RecipeFields } from "@/components/RecipeFields";
import { canChange, deleteRecipe, friendlyError, getRecipe, updateRecipe, useEditor } from "@/lib/data";
import type { Recipe } from "@/lib/recipe";
import { useUnsavedWarning } from "@/lib/useUnsavedWarning";

/** Change a saved recipe (fix a typo, an amount, a step), or delete it. Editors only. */
export function EditRecipe() {
  const slug = useSearchParams().get("slug") ?? "";
  const router = useRouter();
  const editor = useEditor();
  const [original, setOriginal] = useState<Recipe | null | undefined>(undefined);
  const [draft, setDraft] = useState<Recipe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    getRecipe(slug).then(
      (r) => { setOriginal(r); setDraft(r); },
      (e) => { setOriginal(null); setError(friendlyError(e)); },
    );
  }, [slug]);

  const dirty = Boolean(draft && original && JSON.stringify(draft) !== JSON.stringify(original));
  useUnsavedWarning(dirty && busy === null);

  if (original === undefined) return <p className="muted" role="status" style={{ padding: 40, textAlign: "center" }}>Finding the recipe…</p>;
  if (!original || !draft) {
    return (
      <div className="empty">
        <p className="hand" style={{ fontSize: 30 }}>{error ? "Couldn't open the recipe." : "That recipe isn't in the box."}</p>
        {error && <div className="error" role="alert">{error}</div>}
        <Link href="/recipes/" className="btn">See all recipes</Link>
      </div>
    );
  }

  const back = `/recipe/?slug=${encodeURIComponent(slug)}`;

  if (!editor.loading && !canChange(editor, original)) {
    return (
      <div className="empty">
        <p className="hand" style={{ fontSize: 30 }}>This recipe can&apos;t be changed from this account.</p>
        <p className="muted">The demo account can only change recipes it added itself.</p>
        <Link href={back} className="btn">Back to the recipe</Link>
      </div>
    );
  }

  async function save() {
    if (!draft) return;
    setBusy("save");
    setError(null);
    try {
      await updateRecipe(slug, {
        title: draft.title.trim(),
        subtitle: draft.subtitle,
        category: draft.category,
        season: draft.season,
        yield_amount: draft.yield_amount,
        yield_unit: draft.yield_unit,
        total_minutes: draft.total_minutes,
        oven_c: draft.oven_c,
        gas_mark: draft.gas_mark,
        difficulty: draft.difficulty,
        ingredients: draft.ingredients.filter((i) => i.name.trim()),
        steps: draft.steps.filter((s) => s.trim()),
        tip: draft.tip,
        ai_generated: Boolean(draft.ai_generated),
      });
      router.push(back);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    try {
      await deleteRecipe(slug);
      router.push("/recipes/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="panel" style={{ maxWidth: 760, margin: "26px auto 60px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 30 }}>Edit recipe</h1>
        <Link href={back} className="btn alt small">Cancel</Link>
      </div>

      <RecipeFields draft={draft} setDraft={setDraft} aiWritten={Boolean(draft.ai_generated)} />

      <label className="check-row">
        <input type="checkbox" checked={Boolean(draft.ai_generated)} onChange={(e) => setDraft((d) => d && { ...d, ai_generated: e.target.checked })} />
        <span>Show &ldquo;Recipe written by AI&rdquo; on it <span className="small">(for recipes the AI wrote, not Oma&apos;s own)</span></span>
      </label>

      {error && <div className="error" role="alert">{error}</div>}
      <button type="button" className="btn" onClick={save} disabled={busy !== null || !draft.title.trim()}>
        {busy === "save" ? <><span className="spinner" /> Saving…</> : "Save changes"}
      </button>

      <div className="danger-zone">
        {!confirmDelete ? (
          <button type="button" className="btn alt" onClick={() => setConfirmDelete(true)} disabled={busy !== null}>
            Delete this recipe…
          </button>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            <b>Delete “{original.title}” for everyone? This can&apos;t be undone.</b>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn danger" onClick={remove} disabled={busy !== null}>
                {busy === "delete" ? <><span className="spinner" /> Deleting…</> : "Yes, delete it"}
              </button>
              <button type="button" className="btn alt" onClick={() => setConfirmDelete(false)} disabled={busy !== null}>
                No, keep it
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
