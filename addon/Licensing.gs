/**
 * Licence check against the owner's private plan-check endpoint.
 * Only the user's e-mail and a signed timestamp are sent – never sheet data.
 * Script properties (set once by the owner, not in code):
 *   LICENCE_URL    – deployed URL of plan-endpoint/Endpoint.gs
 *   LICENCE_SECRET – shared secret used to sign requests (HMAC-SHA256)
 */
function checkLicence_() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('LICENCE_URL');
  const secret = props.getProperty('LICENCE_SECRET');
  if (!url || !secret) return 'free';

  const email = Session.getActiveUser().getEmail();
  if (!email) return 'free';
  const ts = String(Date.now());
  const sig = hmacHex_(email + '|' + ts, secret);

  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ email: email, ts: ts, sig: sig }),
    muteHttpExceptions: true,
    followRedirects: true
  });
  if (res.getResponseCode() !== 200) throw new Error('Licence server HTTP ' + res.getResponseCode());
  const body = JSON.parse(res.getContentText());
  return body.plan || 'free';
}

function hmacHex_(message, secret) {
  const bytes = Utilities.computeHmacSha256Signature(message, secret);
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}
