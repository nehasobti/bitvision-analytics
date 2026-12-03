import { FormEvent, useRef, useState } from "react";
import { evaluate, FormulaError } from "../formula";
import { useT } from "../i18n";

export interface OfferParam {
  id: number;
  name: string;
  formula: string;
}

interface Props {
  rows: { task: string; total: number | null }[]; // Totale column of the offer table
  grandTotal: number;
  params: OfferParam[];
  setParams: (params: OfferParam[]) => void;
}

type Result = { value: number; error?: undefined } | { value?: undefined; error: string };

const number = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const OPERATORS = ["+", "-", "*", "/", "%", "(", ")"];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Parameters below the offer table: a name and an Excel-like formula on the Totale amounts.
export default function OfferParams({ rows, grandTotal, params, setParams }: Props) {
  const t = useT();
  const grandName = t("budget.grand_total");
  const [editId, setEditId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [formula, setFormula] = useState("");
  const input = useRef<HTMLInputElement>(null);

  // Parameters are calculated in order: each one can use the parameters above it.
  const results = new Map<number, Result>();
  const calc = (text: string, before: OfferParam[]): Result => {
    const resolve = (ref: string) => {
      const found: (number | null | undefined)[] = [
        ...rows.filter((r) => same(r.task, ref)).map((r) => r.total),
        ...(same(grandName, ref) ? [grandTotal] : []),
        ...before.filter((p) => same(p.name, ref)).map((p) => results.get(p.id)?.value),
      ];
      if (found.length === 0) throw new FormulaError("unknown", ref);
      if (found.length > 1) throw new FormulaError("ambiguous", ref);
      const value = found[0];
      if (value === null || value === undefined) throw new FormulaError("ref", ref);
      return value;
    };
    try {
      return { value: evaluate(text, resolve) };
    } catch (e) {
      if (e instanceof FormulaError) return { error: t(`budget.formula_err_${e.code}`, { name: e.ref }) };
      throw e;
    }
  };
  params.forEach((p, index) => results.set(p.id, calc(p.formula, params.slice(0, index))));

  const editIndex = params.findIndex((p) => p.id === editId);
  const earlier = editIndex >= 0 ? params.slice(0, editIndex) : params; // parameters the formula may use
  const preview = formula.trim() ? calc(formula, earlier) : null;
  const nameTaken =
    name.trim() !== "" &&
    (rows.some((r) => same(r.task, name)) || same(grandName, name) || params.some((p) => p.id !== editId && same(p.name, name)));

  const insert = (text: string) => {
    const el = input.current;
    const start = el?.selectionStart ?? formula.length;
    const end = el?.selectionEnd ?? formula.length;
    setFormula(formula.slice(0, start) + text + formula.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const reset = () => {
    setEditId(null);
    setName("");
    setFormula("");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || nameTaken || !preview || preview.error !== undefined) return;
    const param = { id: editId ?? Date.now(), name: name.trim(), formula: formula.trim() };
    setParams(editId === null ? [...params, param] : params.map((p) => (p.id === editId ? param : p)));
    reset();
  };

  const edit = (p: OfferParam) => {
    setEditId(p.id);
    setName(p.name);
    setFormula(p.formula);
    input.current?.focus();
  };

  const remove = (p: OfferParam) => {
    setParams(params.filter((x) => x.id !== p.id));
    if (editId === p.id) reset();
  };

  return (
    <div className="budget-params">
      <h3>{t("budget.params_title")}</h3>

      <form className="budget-form" onSubmit={submit}>
        <label>
          <span>{t("budget.param_name")}</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="wide">
          <span>{t("budget.formula")}</span>
          <input ref={input} required className="formula-input" value={formula} onChange={(e) => setFormula(e.target.value)}
            placeholder={`([${grandName}] - [${rows[0]?.task ?? "Task"}]) * 0,1`} />
        </label>
        <div className="actions">
          <button type="submit" className="primary" disabled={!name.trim() || nameTaken || !preview || preview.error !== undefined}>
            {editId === null ? t("budget.add_param") : t("budget.save")}
          </button>
          {(editId !== null || name || formula) && <button type="button" onClick={reset}>{t("budget.cancel")}</button>}
        </div>

        <div className="formula-help">
          <span>{t("budget.operators")}</span>
          <div className="chips">
            {OPERATORS.map((op) => (
              <button key={op} type="button" className="chip formula-op" onClick={() => insert(op === "(" || op === ")" ? op : ` ${op} `)}>{op}</button>
            ))}
          </div>
          <span>{t("budget.insert_amount")}</span>
          <div className="chips">
            {rows.map((r, index) => (
              <button key={index} type="button" className="chip" onClick={() => insert(`[${r.task}]`)}>
                {r.task} <span className="muted">{number.format(r.total ?? 0)}</span>
              </button>
            ))}
            <button type="button" className="chip active" onClick={() => insert(`[${grandName}]`)}>
              {grandName} <span className="muted">{number.format(grandTotal)}</span>
            </button>
            {earlier.map((p) => (
              <button key={p.id} type="button" className="chip" onClick={() => insert(`[${p.name}]`)}>
                {p.name} <span className="muted">{results.get(p.id)?.value === undefined ? "—" : number.format(results.get(p.id)!.value!)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="formula-preview">
          {nameTaken && <span className="error">{t("budget.param_name_used")}</span>}
          {preview && (preview.error !== undefined
            ? <span className="error">{preview.error}</span>
            : <span>{t("budget.col_value")}: <strong>{number.format(preview.value)}</strong></span>)}
        </div>
      </form>

      <div className="table-scroll">
        <table className="mining-table budget-table">
          <thead>
            <tr>
              <th>{t("budget.col_param")}</th>
              <th>{t("budget.formula")}</th>
              <th className="num">{t("budget.col_value")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {params.map((p) => {
              const result = results.get(p.id);
              return (
                <tr key={p.id} className={p.id === editId ? "editing" : ""}>
                  <td>{p.name}</td>
                  <td className="formula-input">{p.formula}</td>
                  <td className="num">
                    {result?.error !== undefined ? <span className="error">{result.error}</span> : <strong>{number.format(result?.value ?? 0)}</strong>}
                  </td>
                  <td className="row-actions">
                    <button type="button" onClick={() => edit(p)}>{t("budget.edit")}</button>
                    <button type="button" onClick={() => remove(p)}>{t("budget.delete")}</button>
                  </td>
                </tr>
              );
            })}
            {params.length === 0 && (
              <tr><td colSpan={4} className="muted">{t("budget.params_empty")}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
