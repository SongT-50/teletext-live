/**
 * sources/currency.js
 * Frankfurter API adapter — exchange rates vs USD and EUR.
 *
 * Endpoints (direct — avoids the 301 redirect from api.frankfurter.app):
 *   https://api.frankfurter.dev/v1/latest?base=USD
 *   https://api.frankfurter.dev/v1/latest?base=EUR
 * Keyless, CORS-enabled (ECB data). Confirmed working 2026-12.
 *
 * Response shape (unchanged from old API):
 *   { amount, base, date, rates: { GBP: ..., JPY: ..., ... } }
 *
 * Returns bindings for 10 currency pairs:
 *   GBP_USD, JPY_USD, KRW_USD, CNY_USD, CAD_USD, AUD_USD, CHF_USD, INR_USD, BRL_USD, EUR_USD
 *   GBP_EUR, JPY_EUR, KRW_EUR, CNY_EUR, CAD_EUR, AUD_EUR, CHF_EUR, INR_EUR, BRL_EUR, USD_EUR
 */

const BASE_URL   = 'https://api.frankfurter.dev/v1/latest';
const SOURCE_URL = BASE_URL; // shown on page 400

const CURRENCIES = ['GBP', 'JPY', 'KRW', 'CNY', 'CAD', 'AUD', 'CHF', 'INR', 'BRL'];

/**
 * Format a rate number for display.
 * Large rates (>= 100): 1 decimal place, 8 chars wide.
 * Medium rates (>= 10): 2 decimal places, 8 chars wide.
 * Small rates (<10): 4 decimal places, 8 chars wide.
 */
function formatRate(value) {
  if (value == null) return '    ????';
  if (typeof value !== 'number') return '    ????';
  const formatted = value >= 100
    ? value.toFixed(1)
    : value >= 10
    ? value.toFixed(2)
    : value.toFixed(4);
  return formatted.padStart(8, ' ');
}

// REQ-203: read a response as text, so the byte length of the body (UTF-8, uncompressed, before parsing)
// can be reported. A response object without text() still parses with json() and reports 0 bytes.
async function readBody(res) {
  if (typeof res.text !== 'function') return { data: await res.json(), bytes: 0 };
  const text = await res.text();
  return { data: JSON.parse(text), bytes: new TextEncoder().encode(text).length };
}
export async function fetch() {
  let usdRates = null;
  let eurRates = null;
  let fetchError = null;
  let usdDate = null;
  let bodyBytes = 0;

  try {
    const [resUSD, resEUR] = await Promise.all([
      globalThis.fetch(`${BASE_URL}?base=USD`),
      globalThis.fetch(`${BASE_URL}?base=EUR`),
    ]);

    if (!resUSD.ok) throw new Error(`USD fetch HTTP ${resUSD.status}`);
    if (!resEUR.ok) throw new Error(`EUR fetch HTTP ${resEUR.status}`);

    const [bodyUSD, bodyEUR] = await Promise.all([readBody(resUSD), readBody(resEUR)]);
    const dataUSD = bodyUSD.data;
    const dataEUR = bodyEUR.data;
    bodyBytes = bodyUSD.bytes + bodyEUR.bytes;

    usdRates  = dataUSD.rates  ?? {};
    eurRates  = dataEUR.rates  ?? {};
    usdDate   = dataUSD.date   ?? null;
  } catch (err) {
    fetchError = `Currency fetch failed: ${err.message}`;
  }

  if (fetchError) {
    return {
      bindings: {},
      fetchTime: null,
      sourceUrl: SOURCE_URL,
      error: fetchError,
    };
  }

  const bindings = {};

  // USD-based rates (1 USD = X CCY)
  CURRENCIES.forEach(ccy => {
    bindings[`${ccy}_USD`] = formatRate(usdRates[ccy]);
  });
  // EUR/USD special case (EUR not in its own rates, comes from EUR base)
  bindings['EUR_USD'] = formatRate(usdRates['EUR']);

  // EUR-based rates (1 EUR = X CCY)
  CURRENCIES.forEach(ccy => {
    bindings[`${ccy}_EUR`] = formatRate(eurRates[ccy]);
  });
  // USD/EUR: 1 EUR = X USD
  bindings['USD_EUR'] = formatRate(eurRates['USD']);

  // Date of data (from API)
  bindings['rateDate'] = usdDate ? usdDate.slice(0, 10) : '????-??-??';

  const fetchTime = new Date().toISOString().slice(0, 19) + 'Z';

  return { bindings, fetchTime, sourceUrl: SOURCE_URL, bodyBytes };
}
