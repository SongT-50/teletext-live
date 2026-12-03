/**
 * credit.js
 * The credit line under the picture (REQ-195, REQ-196). Pure: no imports, no
 * global DOM. renderCredit() takes the document as an argument.
 *
 * A credit list is an array of 1 to 4 objects:
 *   { name, url, licence?, licenceUrl? }
 * `url` and `licenceUrl` are https URLs. `licence` is only given where the
 * provider's terms were read (README "Data sources and licences").
 */

export const CREDIT_MAX = 4;
const KEYS = new Set(['name', 'url', 'licence', 'licenceUrl']);
const HTTPS = /^https:\/\/[^\s/?#]+[^\s]*$/;

/** @returns {string[]} error messages; empty when the credit is valid */
export function creditErrors(credit) {
  if (!Array.isArray(credit)) return ['"credit" must be an array of 1 to 4 objects'];
  const errors = [];
  if (credit.length < 1 || credit.length > CREDIT_MAX) {
    errors.push(`"credit" must have 1 to ${CREDIT_MAX} entries, got ${credit.length}`);
  }
  const seen = new Set();
  credit.forEach((c, i) => {
    const at = `credit[${i}]`;
    if (typeof c !== 'object' || c === null || Array.isArray(c)) { errors.push(`${at} must be an object`); return; }
    for (const k of Object.keys(c)) if (!KEYS.has(k)) errors.push(`${at} has an unknown key "${k}"`);
    if (typeof c.name !== 'string' || c.name.trim() === '' || c.name.length > 40) {
      errors.push(`${at}.name must be a string of 1 to 40 characters`);
    }
    if (typeof c.url !== 'string' || !HTTPS.test(c.url)) errors.push(`${at}.url must be an https:// URL`);
    else if (seen.has(c.url)) errors.push(`${at}.url "${c.url}" is listed twice`);
    else seen.add(c.url);
    if (c.licence !== undefined && (typeof c.licence !== 'string' || c.licence.trim() === '' || c.licence.length > 24)) {
      errors.push(`${at}.licence must be a string of 1 to 24 characters`);
    }
    if (c.licenceUrl !== undefined) {
      if (typeof c.licenceUrl !== 'string' || !HTTPS.test(c.licenceUrl)) errors.push(`${at}.licenceUrl must be an https:// URL`);
      if (c.licence === undefined) errors.push(`${at}.licenceUrl needs a licence`);
    }
  });
  return errors;
}

/** The valid list, or null. Invalid credits are never shown. */
export function normalizeCredit(credit) {
  return creditErrors(credit).length === 0 ? credit : null;
}

/** Stable key so a refresh of the same page does not rebuild the footer. */
export function creditKey(credit) {
  const list = normalizeCredit(credit);
  return list ? JSON.stringify(list) : '';
}

/** Plain text of the line, for tests and logs. */
export function creditText(credit) {
  const list = normalizeCredit(credit);
  if (!list) return '';
  return 'Data: ' + list.map(c => (c.licence ? `${c.name} (${c.licence})` : c.name)).join(', ');
}

function link(doc, href, parts) {
  const a = doc.createElement('a');
  a.setAttribute('href', href);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener noreferrer');
  for (const p of parts) a.append(p);
  const hint = doc.createElement('span');
  hint.setAttribute('class', 'tt-sr-only');
  hint.append(doc.createTextNode(' (opens in a new tab)'));
  a.append(hint);
  return a;
}

/**
 * Fill `root` (the footer element) from a credit list. An empty or invalid
 * list empties it and marks it data-empty, which CSS hides without changing
 * its height.
 */
export function renderCredit(root, credit, doc) {
  const list = normalizeCredit(credit);
  root.replaceChildren();
  if (!list) { root.setAttribute('data-empty', 'true'); return; }
  root.removeAttribute('data-empty');
  root.append(doc.createTextNode('Data: '));
  list.forEach((c, i) => {
    if (i > 0) root.append(doc.createTextNode(', '));
    root.append(link(doc, c.url, [doc.createTextNode(c.name)]));
    if (!c.licence) return;
    root.append(doc.createTextNode(' ('));
    if (c.licenceUrl) {
      const hidden = doc.createElement('span');
      hidden.setAttribute('class', 'tt-sr-only');
      hidden.append(doc.createTextNode('licence '));
      root.append(link(doc, c.licenceUrl, [hidden, doc.createTextNode(c.licence)]));
    } else {
      root.append(doc.createTextNode(c.licence));
    }
    root.append(doc.createTextNode(')'));
  });
}
