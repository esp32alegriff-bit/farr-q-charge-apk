
/* ===== KEYPAD 1.01 patch (additive). Paste at the very END of the script. =====
   One edit above: the line "function doPost(e) {" must read "function doPostApp_(e) {".
   Keypad rows go to the tab "Keypad log". Nothing else in the Sheet is touched. */
function doPost(e) {
  var p = null;
  try { p = JSON.parse(e.postData.contents); } catch (x) { p = null; }
  if (p && p.kind === 'keypad') return kpPost_(p);
  return doPostApp_(e);
}

function kpOut_(ok, msg) {
  return ContentService.createTextOutput(JSON.stringify({ok: ok, message: msg})).setMimeType(ContentService.MimeType.JSON);
}

function kpPost_(p) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    if (p.token !== PASSWORD) return kpOut_(false, 'Wrong password');
    var ss = SpreadsheetApp.getActiveSpreadsheet(), now = new Date();
    var head = ['When', 'Event', 'Battery %', 'kWh', 'Cost R', 'Note', 'Source', 'Firmware', 'Updated'];
    var sh = ss.getSheetByName('Keypad log');
    if (!sh) { sh = ss.insertSheet('Keypad log'); sh.appendRow(head); sh.getRange(1, 1, 1, head.length).setFontWeight('bold'); sh.setFrozenRows(1); }
    var ts = (+p.ts || 0) * 1000; if (!ts) ts = now.getTime();
    var ev = String(p.ev || '');
    var v = function (x) { return (x === undefined || x === null || x === '' || +x < 0) ? '' : +x; };
    var note = String(p.note || ''); if (!note && ev === 'charge_started') note = 'Charge started from key_logger';
    var row = [new Date(ts), ev, v(p.pct), v(p.kwh), v(p.cost), note, String(p.src || 'keypad'), String(p.fw || ''), now];
    var last = sh.getLastRow(), at = 0;
    if (last > 1) {
      var d = sh.getRange(2, 1, last - 1, 2).getValues();
      for (var i = 0; i < d.length; i++) if (d[i][0] instanceof Date && d[i][0].getTime() === ts && String(d[i][1]) === ev) { at = i + 2; break; }
    }
    if (at) sh.getRange(at, 1, 1, head.length).setValues([row]);
    else { sh.getRange(last + 1, 1, 1, head.length).setValues([row]); sh.getRange(2, 1, sh.getLastRow() - 1, head.length).sort({column: 1, ascending: false}); }
    // a Battery % reading too, only if that tab already exists with the usual headings
    if ((ev === 'charge_started' || ev === 'charge_full' || ev === 'reading') && v(p.pct) !== '') {
      var ps = ss.getSheetByName('Battery % readings');
      if (ps && String(ps.getRange(1, 1).getValue()) === 'When' && String(ps.getRange(1, 3).getValue()) === 'Source') {
        var pl = ps.getLastRow(), have = false;
        if (pl > 1) { var pv = ps.getRange(2, 1, pl - 1, 3).getValues(); for (var j = 0; j < pv.length; j++) if (pv[j][0] instanceof Date && pv[j][0].getTime() === ts && pv[j][2] === 'keypad') { have = true; break; } }
        if (!have) ps.getRange(pl + 1, 1, 1, 6).setValues([[new Date(ts), v(p.pct), 'keypad', '', ev === 'charge_started' ? new Date(ts) : '', now]]);
      }
    }
    return kpOut_(true, 'Keypad row saved');
  } catch (err) {
    return kpOut_(false, 'Keypad error: ' + err);
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}
