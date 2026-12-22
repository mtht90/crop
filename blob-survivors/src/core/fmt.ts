/** Short numbers for the UI: 12,345 / 12.3万 / 4.56億 / 1.2兆 */
const big = (v: number) => (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toLocaleString());
export const num = (n: number): string => (n < 1e5 ? Math.round(n).toLocaleString() : n < 1e8 ? big(n / 1e4) + '万' : n < 1e12 ? big(n / 1e8) + '億' : big(n / 1e12) + '兆');
