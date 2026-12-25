/** Short numbers for the UI: 12,345 / 12.3万 / 4.56億 / 1.2兆 ... Stage 100-10 reaches the last of these units. */
export const UNITS: [number, string][] = ['万', '億', '兆', '京', '垓', '秭', '穣', '溝', '澗', '正', '載', '極', '恒', '阿', '那', '不', '無'].map((c, i) => [10 ** (4 * (i + 1)), c]);
const big = (v: number) => (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toLocaleString());
export const num = (n: number): string => { if (n < 1e5) return Math.round(n).toLocaleString(); for (let i = UNITS.length - 1; i >= 0; i--) if (n >= UNITS[i][0]) return big(n / UNITS[i][0]) + UNITS[i][1]; return ''; };
/** For damage numbers: four digits at most, then a unit. */
export const short = (v: number): string => { if (v >= 1e4) for (let i = UNITS.length - 1; i >= 0; i--) if (v >= UNITS[i][0]) { const q = v / UNITS[i][0]; return (q < 10 ? q.toFixed(1) : String(Math.round(q))) + UNITS[i][1]; } return String(Math.max(1, Math.round(v))); };
