import { safeHttps } from "./news";

/** Canonical names help different calendar and chart providers share the same shortcut. */
export const CANONICAL: Record<string, string> = {
  DOWJONES: "US30", US30: "US30", DJI: "US30", US30CASH: "US30", US30USD: "US30",
  NASDAQ100: "NAS100", NAS100: "NAS100", NDX: "NAS100", USTEC: "NAS100", NASDAQ: "NAS100", "NAS100.CASH": "NAS100",
  US500: "US500", SPX: "US500", US500CASH: "US500", SP500: "US500",
  XAUUSD: "XAUUSD", GOLD: "XAUUSD", XAUUSD_P: "XAUUSD",
  USOIL: "USOIL", CL: "USOIL", WTI: "USOIL", "USOUSD": "USOIL",
  EURUSD: "EURUSD", GBPUSD: "GBPUSD", USDJPY: "USDJPY", EURGBP: "EURGBP", GBPJPY: "GBPJPY",
  BTCUSD: "BTCUSD", BTCUSDT: "BTCUSD", ETHUSD: "ETHUSD", ETHUSDT: "ETHUSD", SOLUSD: "SOLUSD", SOLUSDT: "SOLUSD",
  AAPL: "AAPL", MSFT: "MSFT", NVDA: "NVDA", AMZN: "AMZN", META: "META", GOOGL: "GOOGL", TSLA: "TSLA",
};
const COUNTRY: Record<string, string[]> = {
  US: ["US500", "US30", "NASDAQ", "XAUUSD", "USDJPY", "EURUSD", "BTCUSD", "USOIL"], EUR: ["EURUSD", "EURGBP", "DAX"], UK: ["GBPUSD", "FTSE", "EURGBP", "GBPJPY"],
  JP: ["USDJPY", "GBPJPY", "JP225"], DE: ["DAX", "EURUSD"], CA: ["USDCAD", "USOIL"], AU: ["AUDUSD", "ASX200"], NZ: ["NZDUSD"], CH: ["USDCHF"],
  CN: ["USDCNH", "US500"], HK: ["HK50"], SG: ["US500"], IN: ["US500"], BR: ["US500"], MX: ["US500"], KR: ["US500"], EU: ["EURUSD", "DAX"],
};

export const normalizeSymbol = (symbol: string) => symbol.trim().toUpperCase().replace(/\s+/g, "").slice(0, 24);
export const canonical = (symbol: string) => { const s = normalizeSymbol(symbol); return CANONICAL[s] ?? s; };
export function relatedSymbols(countries: string[]) { return [...new Set(countries.flatMap(c => COUNTRY[c.toUpperCase()] ?? []))].slice(0, 6); }

/** Only user-approved https links are opened in a new tab. Native apps decide whether to intercept them. */
export function configuredChart(d: { charts: Record<string, string> }, s: string): string | null {
  const n = normalizeSymbol(s);
  for (const [key, url] of Object.entries(d.charts)) {
    if (normalizeSymbol(key) !== n) continue;
    const link = safeHttps(url);
    if (link) return link;
  }
  return null;
}

/** Open Market is the default chart destination; a symbol URL keeps the instrument in view. */
export const OPEN_MARKET = "https://openmarket.com/";

export function chartHref(s: string, d: { charts: Record<string, string> }) {
  const custom = configuredChart(d, s);
  if (custom) return custom;
  try {
    const u = new URL(OPEN_MARKET);
    u.searchParams.set("symbol", normalizeSymbol(s));
    return u.toString();
  } catch {
    return OPEN_MARKET;
  }
}

export function configuredHost(url: string) { try { return new URL(url).hostname; } catch { return "Approved chart"; } }
