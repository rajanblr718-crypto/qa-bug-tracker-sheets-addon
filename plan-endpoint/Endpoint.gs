/**
 * Private plan-check endpoint – a separate Apps Script project owned by the
 * add-on owner, deployed as a Web app (Execute as: Me, Access: Anyone).
 * Licences live in the owner's own "Licences" sheet: email | plan | validUntil | paymentId
 *
 * Script properties: LICENCE_SECRET (same as the add-on), LICENCE_SHEET_ID
 *
 * Note: Apps Script web apps cannot read HTTP headers, so Razorpay/Stripe
 * webhook signatures (sent in headers) cannot be verified here. In production
 * the payment webhook goes to a small Cloud Function / Cloud Run service that
 * verifies the signature and then writes the licence row (see README).
 */
function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('LICENCE_SECRET');
    const age = Math.abs(Date.now() - Number(req.ts));
    if (!req.email || !req.ts || age > 5 * 60 * 1000) return json_({ plan: 'free', reason: 'stale' });
    if (!safeEqual_(hmacHex_(req.email + '|' + req.ts, secret), String(req.sig))) return json_({ plan: 'free', reason: 'bad signature' });
    return json_({ plan: lookupPlan_(String(req.email).toLowerCase()) });
  } catch (err) {
    return json_({ plan: 'free', reason: 'error' });
  }
}

function lookupPlan_(email) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('p:' + email);
  if (hit) return hit;
  const id = PropertiesService.getScriptProperties().getProperty('LICENCE_SHEET_ID');
  const rows = SpreadsheetApp.openById(id).getSheetByName('Licences').getDataRange().getValues();
  let plan = 'free';
  const now = new Date();
  for (let i = 1; i < rows.length; i++) {
    const [rEmail, rPlan, validUntil] = rows[i];
    if (String(rEmail).toLowerCase() === email && (!validUntil || new Date(validUntil) >= now)) { plan = String(rPlan).toLowerCase(); break; }
  }
  cache.put('p:' + email, plan, 600);
  return plan;
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function hmacHex_(m, s) { return Utilities.computeHmacSha256Signature(m, s).map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join(''); }
function safeEqual_(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
