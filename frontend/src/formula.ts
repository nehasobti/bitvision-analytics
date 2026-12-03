// Excel-like formulas for the offer parameters: numbers, + - * / %, round brackets and
// references written as [Name] (a task's Totale, the grand total or an earlier parameter).
// Parsed by hand (no eval), so only these operators are accepted.

export type FormulaErrorCode = "empty" | "syntax" | "paren" | "bracket" | "div0" | "unknown" | "ambiguous" | "ref";

export class FormulaError extends Error {
  code: FormulaErrorCode;
  ref: string;

  constructor(code: FormulaErrorCode, ref = "") {
    super(code);
    this.code = code;
    this.ref = ref;
  }
}

/** Value of a reference; throws FormulaError for unknown or unusable names. */
export type Resolve = (name: string) => number;

export function evaluate(source: string, resolve: Resolve): number {
  const s = source.trim().replace(/^=/, ""); // a leading "=" like in Excel is allowed
  let i = 0;

  const peek = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
    return s[i];
  };

  const expression = (): number => {
    let value = term();
    for (;;) {
      const op = peek();
      if (op !== "+" && op !== "-") return value;
      i++;
      const right = term();
      value = op === "+" ? value + right : value - right;
    }
  };

  const term = (): number => {
    let value = factor();
    for (;;) {
      const op = peek();
      if (op !== "*" && op !== "/" && op !== "%") return value;
      i++;
      const right = factor();
      if (op === "/" && right === 0) throw new FormulaError("div0");
      // a % b = a percent of b (100 % 10 = 10 % 100 = 10)
      value = op === "*" ? value * right : op === "/" ? value / right : (value * right) / 100;
    }
  };

  const factor = (): number => {
    const c = peek();
    if (c === "-") { i++; return -factor(); }
    if (c === "+") { i++; return factor(); }
    if (c === "(") {
      i++;
      const value = expression();
      if (peek() !== ")") throw new FormulaError("paren");
      i++;
      return value;
    }
    if (c === "[") {
      const end = s.indexOf("]", i);
      if (end < 0) throw new FormulaError("bracket");
      const name = s.slice(i + 1, end).trim();
      i = end + 1;
      return resolve(name);
    }
    const match = /^\d+(?:[.,]\d+)?/.exec(s.slice(i)); // 10, 10.5 or 10,5
    if (!match) throw new FormulaError(c === ")" ? "paren" : "syntax");
    i += match[0].length;
    return Number(match[0].replace(",", "."));
  };

  if (!s.trim()) throw new FormulaError("empty");
  const value = expression();
  if (peek() !== undefined) throw new FormulaError(s[i] === ")" ? "paren" : "syntax");
  return value;
}
