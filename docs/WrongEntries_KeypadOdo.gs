/* ===== 14 Dec 2026: WRONG ENTRIES list + KEYPAD ODOMETER (additive). Paste at the very END of the old Sheet script. =====
   One edit above: in the KEYPAD 1.01 patch, the real function line (not its comment) "function doPost(e) {" must read "function doPostKp_(e) {".

   1. Wrong entries: a tab "Wrong entries" (When, Type, Why, Added) lists log entries that must never come back.
      - Every phone send has them taken out before it is saved, so an old phone cannot put them back.
      - Rows already saved for them (Readings, Charge log) are deleted.
      - They are never handed to a phone, and the answer lists them as "voids" so the new app removes them from the phone.
      - Matching is by Type (trip/charge) and time, within 2 seconds.
   2. Keypad odometer: a keypad "reading" with "odo" becomes an Anytime reading (Type trip, Phone Keypad) in Readings,
      so both phones pick it up like any other reading. An odometer lower than the highest one already logged is refused
      (the Keypad log note says so) and nothing goes to Readings. */

var WRONG_TAB = 'Wrong entries';

function doPost(e) {
  var p = null;
  try { p = JSON.parse(e.postData.contents); } catch (x) { p = null; }
  if (!p || p.token !== PASSWORD) return doPostKp_(e);   // the old code answers "Wrong password"
  if (p.kind === 'keypad') {
    try { kpOdo_(p); } catch (x1) { p.note = String(p.note || '') + ' (odometer not saved: ' + x1 + ')'; }
    return doPostKp_({postData: {contents: JSON.stringify(p)}});
  }
  var voids = [];
  try { voids = wrongList_(); } catch (x2) { voids = []; }
  if (voids.length && p.kind === 'app') {
    p.readings = (p.readings || []).filter(function (r) { return !isWrong_(voids, r.kind, +r.ts); });
    p.charges = (p.charges || []).filter(function (r) { return r.auto || !isWrong_(voids, 'charge', +r.ts); });
  }
  var res = doPostKp_({postData: {contents: JSON.stringify(p)}});
  if (!voids.length) return res;
  try { var lk = LockService.getScriptLock(); lk.waitLock(25000); try { wrongClean_(voids); } finally { lk.releaseLock(); } } catch (x3) { /* cleaning never stops the sync */ }
  try {
    var o = JSON.parse(res.getContent ? res.getContent() : res.s);
    if (o.readings) o.readings = o.readings.filter(function (r) { return !isWrong_(voids, r.kind, +r.ts); });
    o.voids = voids.map(function (v) { return {kind: v.kind, ts: v.ts}; });
    return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  } catch (x4) { return res; }
}

function wrongList_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(WRONG_TAB), out = [];
  if (!sh) {
    sh = ss.insertSheet(WRONG_TAB);
    sh.appendRow(['When', 'Type', 'Why', 'Added']);
    sh.getRange(1, 1, 1, 4).setFontWeight('bold'); sh.setFrozenRows(1);
    return out;
  }
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (d) {
    var t = d[0] instanceof Date ? d[0].getTime() : +d[0];
    var k = String(d[1] || '').toLowerCase();
    if (t > 0 && (k === 'trip' || k === 'charge')) out.push({ts: t, kind: k});
  });
  return out;
}

function isWrong_(voids, kind, ts) {
  if (!(ts > 0)) return false;
  for (var i = 0; i < voids.length; i++) {
    if ((kind === 'any' || voids[i].kind === String(kind)) && Math.abs(voids[i].ts - ts) <= 2000) return true;
  }
  return false;
}

function wrongClean_(voids) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cut = function (name, typeCol, autoCol) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    var n = Math.max(typeCol || 1, autoCol || 1);
    var data = sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues();
    for (var i = data.length - 1; i >= 0; i--) {
      var t = data[i][0] instanceof Date ? data[i][0].getTime() : 0;
      if (!t) continue;
      if (autoCol && String(data[i][autoCol - 1]) === 'yes') continue;           // an AUTO row from the meter is never a wrong entry
      var kind = typeCol ? String(data[i][typeCol - 1]) : (name === 'Charge log' ? 'charge' : 'any');
      if (isWrong_(voids, kind, t)) sh.deleteRow(i + 2);
    }
  };
  cut('Readings', 2, 0);
  cut('Charge log', 0, 8);
}

function kpOdo_(p) {
  var odo = Math.round(+p.odo || 0);
  if (String(p.ev) !== 'reading' || !(odo > 0)) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ts = (+p.ts || 0) * 1000; if (!ts) ts = Date.now();
    var sh = ss.getSheetByName(TABS.readings.name), maxOdo = 0;
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 3, sh.getLastRow() - 1, 1).getValues().forEach(function (d) { var v = +d[0]; if (v > maxOdo) maxOdo = v; });
    if (odo < maxOdo) { p.note = 'odometer ' + odo + ' km refused: lower than ' + maxOdo + ' km'; return; }
    var pct = +p.pct;
    if (!(pct >= 0 && pct <= 100)) { p.note = 'odometer ' + odo + ' km not saved: no battery %'; return; }
    upsert_(ss, TABS.readings, [[new Date(ts), 'trip', odo, pct, '', '', 'Keypad', new Date()]]);
    p.note = 'keypad battery percent, odometer ' + odo + ' km (Anytime reading)';
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}
