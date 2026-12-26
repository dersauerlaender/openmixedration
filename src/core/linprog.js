// Kleine lineare Optimierung (Simplex in zwei Phasen, dichte Tabelle). Reicht für Rationen mit einigen Dutzend Bedingungen.

const EPS = 1e-9;

/** Tabelle bis zum Optimum umformen, Regel von Bland gegen Endlosschleifen @param {number[][]} t @param {number[]} basis @param {number} cols wählbare Spalten @returns {boolean} false = unbeschränkt */
function optimize(t, basis, cols) {
  const last = t.length - 1;
  const rhs = t[0].length - 1;
  for (let guard = 0; guard < 20_000; guard += 1) {
    let col = -1;
    for (let j = 0; j < cols; j += 1) if (t[last][j] < -EPS) { col = j; break; }
    if (col < 0) return true;
    let row = -1;
    let best = Infinity;
    for (let i = 0; i < last; i += 1) {
      if (t[i][col] <= EPS) continue;
      const q = t[i][rhs] / t[i][col];
      if (q < best - EPS || (Math.abs(q - best) <= EPS && basis[i] < basis[row])) { best = q; row = i; }
    }
    if (row < 0) return false;
    pivot(t, row, col);
    basis[row] = col;
  }
  return false;
}

/** @param {number[][]} t @param {number} row @param {number} col */
function pivot(t, row, col) {
  const p = t[row][col];
  t[row] = t[row].map((x) => x / p);
  for (let i = 0; i < t.length; i += 1) {
    const f = t[i][col];
    if (i === row || f === 0) continue;
    const r = t[row];
    t[i] = t[i].map((x, j) => x - f * r[j]);
  }
}

/**
 * Größtes `c·x` unter `a·x ≤ b` (bzw. `= b` mit `eq`) und `x ≥ 0`.
 * @param {number[]} c @param {{a:number[], b:number, eq?:boolean}[]} rows
 * @returns {{x:number[], value:number}|null} null = keine Lösung oder unbeschränkt
 */
export function maximize(c, rows) {
  const n = c.length;
  const slackCount = rows.filter((r) => !r.eq).length;
  /** Zeile braucht eine Hilfsgröße, wenn der Schlupf sie nicht von allein löst */
  const needs = rows.map((r) => !!r.eq || r.b < 0);
  const total = n + slackCount + needs.filter(Boolean).length;
  /** @type {number[]} */
  const basis = [];
  let slack = n;
  let helper = n + slackCount;
  const t = rows.map((r, i) => {
    const sign = r.b < 0 ? -1 : 1;
    const line = new Array(total + 1).fill(0);
    for (let j = 0; j < n; j += 1) line[j] = sign * (r.a[j] ?? 0);
    line[total] = sign * r.b;
    if (!r.eq) { line[slack] = sign; if (!needs[i]) basis[i] = slack; slack += 1; }
    if (needs[i]) { line[helper] = 1; basis[i] = helper; helper += 1; }
    return line;
  });
  if (needs.some(Boolean)) {
    // Phase 1: Summe der Hilfsgrößen auf 0 bringen
    const goal = new Array(total + 1).fill(0);
    for (let j = n + slackCount; j < total; j += 1) goal[j] = 1;
    t.push(goal);
    needs.forEach((need, i) => { if (need) t[t.length - 1] = t[t.length - 1].map((x, j) => x - t[i][j]); });
    if (!optimize(t, basis, total) || t[t.length - 1][total] < -1e-7) return null;
    t.pop();
    // Hilfsgrößen, die mit 0 in der Basis stehen, hinauswerfen; Zeilen ohne echte Größe sind überflüssig
    for (let i = t.length - 1; i >= 0; i -= 1) {
      if (basis[i] < n + slackCount) continue;
      const col = t[i].findIndex((x, j) => j < n + slackCount && Math.abs(x) > EPS);
      if (col < 0) { t.splice(i, 1); basis.splice(i, 1); } else { pivot(t, i, col); basis[i] = col; }
    }
  }
  const goal = new Array(total + 1).fill(0);
  for (let j = 0; j < n; j += 1) goal[j] = -c[j];
  t.push(goal);
  basis.forEach((col, i) => { const f = t[t.length - 1][col]; if (f !== 0) t[t.length - 1] = t[t.length - 1].map((x, j) => x - f * t[i][j]); });
  if (!optimize(t, basis, n + slackCount)) return null;
  const x = new Array(n).fill(0);
  basis.forEach((col, i) => { if (col < n) x[col] = Math.max(0, t[i][total]); });
  return { x, value: x.reduce((s, v, j) => s + v * c[j], 0) };
}
