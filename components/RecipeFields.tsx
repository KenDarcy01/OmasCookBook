"use client";

import { CATEGORIES, type Ingredient, type RecipeDraft } from "@/lib/recipe";

type Editable = Omit<RecipeDraft, "questions"> & { questions?: string[] };

const emptyIngredient = (): Ingredient => ({ name: "", amount: null, unit: "", original: null, note: null, needs_check: false });

/** The editable parts of a recipe: name, details, ingredients, method and Oma's tip. Used when adding and editing. */
export function RecipeFields<D extends Editable>({ draft, setDraft, aiWritten = false }: { draft: D; setDraft: React.Dispatch<React.SetStateAction<D | null>>; aiWritten?: boolean }) {
  const set = <K extends keyof Editable>(k: K, v: Editable[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setIng = (i: number, patch: Partial<Ingredient>) =>
    setDraft((d) => (d ? { ...d, ingredients: d.ingredients.map((x, j) => (j === i ? { ...x, ...patch, needs_check: false } : x)) } : d));
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <>
      <div className="field">
        <label htmlFor="d-title">Name</label>
        <input id="d-title" type="text" value={draft.title} onChange={(e) => set("title", e.target.value)} style={{ fontFamily: "var(--font-display)", fontSize: 22 }} />
      </div>
      <div className="row2">
        <div className="field">
          <label htmlFor="d-cat">Category</label>
          <select id="d-cat" value={draft.category} onChange={(e) => set("category", e.target.value as RecipeDraft["category"])}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="d-season">Season or occasion</label>
          <input id="d-season" type="text" value={draft.season ?? ""} onChange={(e) => set("season", e.target.value || null)} />
        </div>
      </div>
      <div className="row3">
        <div className="field">
          <label htmlFor="d-yield">Makes</label>
          <div style={{ display: "flex", gap: 6 }}>
            <input id="d-yield" type="number" min={1} value={draft.yield_amount ?? ""} onChange={(e) => set("yield_amount", num(e.target.value))} />
            <input aria-label="Unit, e.g. slices" type="text" value={draft.yield_unit ?? ""} onChange={(e) => set("yield_unit", e.target.value || null)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="d-min">Total minutes</label>
          <input id="d-min" type="number" min={0} value={draft.total_minutes ?? ""} onChange={(e) => set("total_minutes", num(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="d-oven">Oven °C · Gas</label>
          <div style={{ display: "flex", gap: 6 }}>
            <input id="d-oven" type="number" value={draft.oven_c ?? ""} onChange={(e) => set("oven_c", num(e.target.value))} />
            <input aria-label="Gas mark" type="text" value={draft.gas_mark ?? ""} onChange={(e) => set("gas_mark", e.target.value || null)} style={{ maxWidth: 60 }} />
          </div>
        </div>
      </div>

      <div className="field">
        <span className="label">Ingredients</span>
        {draft.ingredients.map((ing, i) => (
          <div key={i} className={`ing-edit${ing.needs_check ? " check" : ""}`}>
            <input aria-label="Ingredient" type="text" value={ing.name} onChange={(e) => setIng(i, { name: e.target.value })} title={ing.original ? `Oma wrote: ${ing.original}` : undefined} />
            <input aria-label="Amount" type="number" step="any" value={ing.amount ?? ""} onChange={(e) => setIng(i, { amount: num(e.target.value) })} />
            <input aria-label="Unit" type="text" value={ing.unit} onChange={(e) => setIng(i, { unit: e.target.value })} />
            <button type="button" className="icon-btn" aria-label={`Remove ${ing.name}`} onClick={() => set("ingredients", draft.ingredients.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        {draft.ingredients.some((i) => i.needs_check) && <span className="small">Yellow amounts were guesses from things like &quot;a good handful&quot;. Change them or leave them.</span>}
        <button type="button" className="btn alt small" style={{ justifySelf: "start" }} onClick={() => set("ingredients", [...draft.ingredients, emptyIngredient()])}>+ Ingredient</button>
      </div>

      <div className="field">
        <span className="label">Method</span>
        {draft.steps.map((s, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "24px 1fr auto", gap: 6, alignItems: "start" }}>
            <b style={{ paddingTop: 10 }}>{i + 1}.</b>
            <textarea aria-label={`Step ${i + 1}`} value={s} className="grow" style={{ minHeight: 64 }} onChange={(e) => set("steps", draft.steps.map((x, j) => (j === i ? e.target.value : x)))} />
            <button type="button" className="icon-btn" aria-label={`Remove step ${i + 1}`} onClick={() => set("steps", draft.steps.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button type="button" className="btn alt small" style={{ justifySelf: "start" }} onClick={() => set("steps", [...draft.steps, ""])}>+ Step</button>
      </div>

      <div className="field">
        <label htmlFor="d-tip">{aiWritten ? "Tip" : <>Oma&apos;s tip</>}</label>
        <textarea id="d-tip" value={draft.tip ?? ""} onChange={(e) => set("tip", e.target.value || null)} className="hand grow" style={{ fontSize: 22, minHeight: 48 }} />
      </div>
    </>
  );
}
