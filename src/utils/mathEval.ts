/**
 * Safe recursive-descent arithmetic expression evaluator.
 * Supports +, -, *, /, ×, ÷, parentheses, unary +/-, leading '=', commas, and '%'.
 * Never uses eval() or new Function().
 */

function normalizeExpression(raw: string): string {
  return raw
    .trim()
    .replace(/^=+/, '')
    .replace(/,/g, '')
    .replace(/[×✕]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '');
}

/**
 * Returns true if the input contains an arithmetic operator or leading '='
 * beyond a simple signed number literal (e.g. "2+3", "25.4/16", "=10*2", "(1+2)/3").
 */
export function hasMathExpression(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  if (t.startsWith('=')) return true;
  const cleaned = normalizeExpression(t);
  // Strip single leading sign
  const body = cleaned.replace(/^[+-]/, '');
  return /[+\-*/()%]/.test(body);
}

/**
 * Cleanly trims IEEE-754 floating point noise (e.g. 0.1 + 0.2 => 0.3).
 */
export function cleanFloat(n: number): number {
  if (!Number.isFinite(n)) return n;
  if (Object.is(n, -0) || Math.abs(n) < 1e-14) return 0;
  return Number(n.toPrecision(12));
}

/**
 * Evaluates a numeric value or arithmetic expression safely.
 * Returns null if the string cannot be parsed into a finite number.
 */
export function evaluateMathExpression(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const expr = normalizeExpression(raw);
  if (!expr) return null;

  // Reject any unexpected characters up front
  if (!/^[0-9.+\-*/()%eE]+$/.test(expr)) {
    return null;
  }

  let pos = 0;
  let depth = 0;

  const peek = () => expr[pos];
  const consume = () => expr[pos++];

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;

    while (pos < expr.length) {
      const ch = peek();
      if (ch === '+' || ch === '-') {
        consume();
        const right = parseTerm();
        if (right === null) return null;
        left = ch === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;

    while (pos < expr.length) {
      const ch = peek();
      if (ch === '*' || ch === '/') {
        consume();
        const right = parseUnary();
        if (right === null) return null;
        if (ch === '/') {
          if (right === 0) return null;
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number | null => {
    if (pos < expr.length) {
      const ch = peek();
      if (ch === '+') {
        consume();
        return parseUnary();
      }
      if (ch === '-') {
        consume();
        const val = parseUnary();
        return val === null ? null : -val;
      }
    }
    return parsePostfix();
  };

  const parsePostfix = (): number | null => {
    let val = parsePrimary();
    if (val === null) return null;
    while (pos < expr.length && peek() === '%') {
      consume();
      val = val / 100;
    }
    return val;
  };

  const parsePrimary = (): number | null => {
    if (pos >= expr.length) return null;

    if (peek() === '(') {
      depth++;
      if (depth > 32) return null;
      consume(); // '('
      const inner = parseExpression();
      if (inner === null || peek() !== ')') return null;
      consume(); // ')'
      depth--;
      return inner;
    }

    // Number literal (supports decimals & scientific notation like 1e-3)
    const start = pos;
    let hasDigit = false;
    while (pos < expr.length && expr[pos] >= '0' && expr[pos] <= '9') {
      hasDigit = true;
      pos++;
    }
    if (pos < expr.length && expr[pos] === '.') {
      pos++;
      while (pos < expr.length && expr[pos] >= '0' && expr[pos] <= '9') {
        hasDigit = true;
        pos++;
      }
    }
    if (!hasDigit) return null;

    if (pos < expr.length && (expr[pos] === 'e' || expr[pos] === 'E')) {
      const expStart = pos;
      pos++;
      if (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
        pos++;
      }
      let hasExpDigit = false;
      while (pos < expr.length && expr[pos] >= '0' && expr[pos] <= '9') {
        hasExpDigit = true;
        pos++;
      }
      if (!hasExpDigit) {
        pos = expStart;
      }
    }

    const num = Number(expr.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpression();
  if (result === null || pos !== expr.length || !Number.isFinite(result)) {
    return null;
  }
  return cleanFloat(result);
}

/**
 * Rounds a finite number to `decimals` places, avoiding -0.
 */
export function roundToDecimals(n: number, decimals = 3): number {
  if (!Number.isFinite(n)) return n;
  const rounded = Number(n.toFixed(decimals));
  return Object.is(rounded, -0) || Math.abs(rounded) < 1e-14 ? 0 : rounded;
}

/**
 * Formats a finite number with fixed decimal places (default 3), avoiding "-0.000".
 */
export function formatFixedDecimals(n: number, decimals = 3): string {
  if (!Number.isFinite(n)) return '';
  return roundToDecimals(n, decimals).toFixed(decimals);
}

/**
 * Returns true if the string is a plain numeric literal (not a math expression)
 * whose fractional part exceeds `maxDecimals` digits.
 */
export function exceedsPlainDecimalLimit(raw: string, maxDecimals: number): boolean {
  if (hasMathExpression(raw)) return false;
  const trimmed = raw.trim().replace(/,/g, '');
  if (!/^[+-]?\d*\.\d+$/.test(trimmed)) return false;
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) return false;
  return trimmed.length - dotIdx - 1 > maxDecimals;
}

/**
 * Evaluates a tolerance cell string (e.g. "-0.02/2" => "-0.01", "+0.015*2" => "+0.03").
 * Preserves explicit leading '+' when the input started with '+' and the result is positive.
 * If the string is already a simple number or non-expression text, returns it trimmed.
 */
export function evaluateToleranceExpression(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!hasMathExpression(trimmed)) return trimmed;

  const evaluated = evaluateMathExpression(trimmed);
  if (evaluated === null) return trimmed;

  const keepPlus = trimmed.startsWith('+') || trimmed.startsWith('=+');
  const formatted = String(roundToDecimals(evaluated, 3));
  if (keepPlus && evaluated > 0 && !formatted.startsWith('+')) {
    return `+${formatted}`;
  }
  return formatted;
}
