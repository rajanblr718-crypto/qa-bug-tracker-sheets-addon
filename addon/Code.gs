/**
 * QA Bug Tracker – sample Google Sheets Editor Add-on.
 * Shows: add-on menu + sidebar, one codebase with plan-based features,
 * batch reads/writes for large sheets, and a licence check.
 * Data never leaves the user's spreadsheet; only the plan check calls out.
 */

const SHEET_NAME = 'Bugs';
const ARCHIVE_NAME = 'Archive';
const HEADERS = ['ID', 'Title', 'Steps to reproduce', 'Severity', 'Priority', 'Status',
                 'Reported by', 'Assigned to', 'Created', 'Updated'];
const COL = Object.freeze(HEADERS.reduce((m, h, i) => (m[h] = i + 1, m), {}));
const STATUSES = ['New', 'In progress', 'Fixed', 'Retest', 'Closed', 'Reopened'];
const SEVERITIES = ['Blocker', 'Critical', 'Major', 'Minor', 'Trivial'];
const PRIORITIES = ['P1', 'P2', 'P3', 'P4'];

/* ---------- add-on entry points ---------- */

function onInstall(e) { onOpen(e); }

function onOpen(e) {
  const menu = SpreadsheetApp.getUi().createAddonMenu()
    .addItem('Open bug tracker', 'showSidebar')
    .addItem('Set up tracker sheet', 'setupTracker');
  // In AuthMode.NONE we must not touch the document or call services.
  if (e && e.authMode !== ScriptApp.AuthMode.NONE) {
    menu.addSeparator().addItem('Archive closed bugs', 'archiveClosed');
  }
  menu.addToUi();
}

function showSidebar() {
  const html = HtmlService.createTemplateFromFile('Sidebar').evaluate()
    .setTitle('QA Bug Tracker');
  SpreadsheetApp.getUi().showSidebar(html);
}

/* ---------- setup ---------- */

function setupTracker() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
  sh.setFrozenRows(1);

  const rows = Math.max(sh.getMaxRows() - 1, 1);
  const list = values => SpreadsheetApp.newDataValidation()
    .requireValueInList(values, true).setAllowInvalid(false).build();
  sh.getRange(2, COL['Severity'], rows).setDataValidation(list(SEVERITIES));
  sh.getRange(2, COL['Priority'], rows).setDataValidation(list(PRIORITIES));
  sh.getRange(2, COL['Status'], rows).setDataValidation(list(STATUSES));

  // Colour rows by status (one rule set, not per-row formatting = fast on big sheets).
  const body = sh.getRange(2, 1, rows, HEADERS.length);
  const statusCol = columnLetter_(COL['Status']);
  const rule = (status, colour) => SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=$${statusCol}2="${status}"`).setBackground(colour)
    .setRanges([body]).build();
  sh.setConditionalFormatRules([
    rule('Closed', '#e8f5e9'), rule('Reopened', '#fdecea'), rule('Retest', '#fff8e1')
  ]);
  sh.autoResizeColumns(1, HEADERS.length);
  return 'Tracker ready';
}

/* ---------- called from the sidebar ---------- */

function getSidebarData() {
  const plan = getPlan();
  return { plan: plan.name, features: plan.features, summary: getSummary(),
           severities: SEVERITIES, priorities: PRIORITIES };
}

function addBug(form) {
  const plan = getPlan();
  const sh = trackerSheet_();
  const count = Math.max(sh.getLastRow() - 1, 0);
  if (count >= plan.features.maxBugs) {
    throw new Error(`The ${plan.name} plan allows ${plan.features.maxBugs} bugs. Upgrade to add more.`);
  }
  if (!form || !String(form.title || '').trim()) throw new Error('Title is required.');

  const lock = LockService.getDocumentLock();   // two testers saving at once get unique IDs
  lock.waitLock(10000);
  try {
    const now = new Date();
    const id = nextId_(sh);
    const row = [id, clean_(form.title), clean_(form.steps), pick_(form.severity, SEVERITIES, 'Major'),
                 pick_(form.priority, PRIORITIES, 'P3'), 'New', Session.getActiveUser().getEmail() || '',
                 clean_(form.assignee), now, now];
    sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
    return id;
  } finally {
    lock.releaseLock();
  }
}

/** One read of the whole table -> counts in memory (fast on 50k+ rows). */
function getSummary() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sh || sh.getLastRow() < 2) return { total: 0, byStatus: {}, bySeverity: {} };
  const values = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues();
  const byStatus = {}, bySeverity = {};
  for (const r of values) {
    if (!r[0]) continue;
    const s = r[COL['Status'] - 1] || 'New', v = r[COL['Severity'] - 1] || 'Major';
    byStatus[s] = (byStatus[s] || 0) + 1;
    bySeverity[v] = (bySeverity[v] || 0) + 1;
  }
  return { total: values.filter(r => r[0]).length, byStatus, bySeverity };
}

/* ---------- Pro / Ultimate features ---------- */

/** Bulk status change for selected rows: one read + one write. */
function bulkSetStatus(status) {
  requireFeature_('bulkEdit');
  if (STATUSES.indexOf(status) < 0) throw new Error('Unknown status');
  const sh = trackerSheet_();
  const sel = sh.getActiveRange();
  const first = Math.max(sel.getRow(), 2), last = sel.getLastRow();
  if (last < first) return 0;
  const n = last - first + 1;
  const now = new Date();
  const block = sh.getRange(first, COL['Status'], n, 1).getValues().map(() => [status]);
  sh.getRange(first, COL['Status'], n, 1).setValues(block);
  sh.getRange(first, COL['Updated'], n, 1).setValues(block.map(() => [now]));
  return n;
}

/** Moves Closed bugs to Archive. Rewrites the table once instead of deleteRow() in a loop. */
function archiveClosed() {
  requireFeature_('archive');
  const ss = SpreadsheetApp.getActive();
  const sh = trackerSheet_();
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const data = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const keep = [], move = [];
  for (const r of data) (r[COL['Status'] - 1] === 'Closed' ? move : keep).push(r);
  if (!move.length) return 0;

  const ar = ss.getSheetByName(ARCHIVE_NAME) || ss.insertSheet(ARCHIVE_NAME);
  if (ar.getLastRow() === 0) ar.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  ar.getRange(ar.getLastRow() + 1, 1, move.length, HEADERS.length).setValues(move);

  sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, HEADERS.length).setValues(keep);
  return move.length;
}

/* ---------- helpers ---------- */

function trackerSheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('Run "Set up tracker sheet" first.');
  return sh;
}

function nextId_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return 'BUG-1';
  const ids = sh.getRange(2, COL['ID'], last - 1, 1).getValues();
  let max = 0;
  for (const [id] of ids) {
    const n = parseInt(String(id).replace(/\D/g, ''), 10);
    if (n > max) max = n;
  }
  return 'BUG-' + (max + 1);
}

function clean_(s) {
  // Strip leading = + - @ so user text is never run as a formula (CSV/formula injection).
  return String(s || '').trim().replace(/^[=+\-@]+/, '').slice(0, 5000);
}
function pick_(v, allowed, fallback) { return allowed.indexOf(v) >= 0 ? v : fallback; }
function columnLetter_(n) { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; }
function include(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }
