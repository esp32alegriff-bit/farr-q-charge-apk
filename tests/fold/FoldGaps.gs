/* FARRUSCO FoldGaps (12 Dec 2026). One charge split by a short Shelly meter gap is joined back into one charge.

   Why: on 12 Dec 2026 the Shelly dropped off Wi-Fi and was restarted mid-charge. The phones closed the charge at the
   gap ("meter_gap") and started a new one 4 minutes later. Money was right as a sum, but the Sheet showed two charges
   and a false alert "A relay was switched off while the car was charging".

   Rule (the same in every tab, every phone, every app version):
   - A charge that ended with "meter_gap" and a charge on the same side that starts 15 minutes or less after it ended
     are ONE charge: Started = the first start, Ended = the last end, kWh / minutes / cost / lost are added up,
     peak = the highest, why it ended = the last one with " (joined)".
   - A joined charge is never added twice: a re-sent part that falls inside a joined charge is removed.
   - Phones re-send their raw rows on every sync; the join runs after every sync, so the result is always the same.
   - Charge log: only AUTO rows (made from the meter) inside a joined charge are joined into the last one.
   - Alerts: the alerts made by the split (charge ended, not full / not sure, charging started again) that fall
     inside a joined charge are removed. Meter offline / online alerts stay.
   - Only charges that start on or after 1 Dec 2026 are touched. Nothing else in the Sheet changes. */

var FOLD_GAP_MS = 15 * 60 * 1000;
var FOLD_FROM_MS = Date.UTC(2026, 10, 30, 22, 0, 0);   // 1 Dec 2026 00:00 South African time
var FOLD_MARK = ' (joined)';

function foldGaps_(ss) {
  var spans = [];
  try { spans = foldTab_(ss, 'Meter sessions', true); } catch (e1) { spans = []; }
  try { foldTab_(ss, 'Charge detail', false); } catch (e2) {}
  try { foldCharges_(ss, spans); } catch (e3) {}
  try { foldAlerts_(ss, spans); } catch (e4) {}
  return spans.length;
}

function foldMs_(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  var t = Date.parse(v);
  return isNaN(t) ? 0 : t;
}

function foldNum_(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }

function foldCols_(head, names) {
  var c = {};
  names.forEach(function (n) { c[n] = head.indexOf(n); });
  return c;
}

/* Joins meter-gap splits in "Meter sessions" or "Charge detail". Returns the joined spans [{start, end, side}]. */
function foldTab_(ss, name, isSessions) {
  var sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 3) return [];
  var width = sh.getLastColumn ? sh.getLastColumn() : 0;
  var head = sh.getRange(1, 1, 1, Math.max(width, 1)).getValues()[0];
  if (!width) { width = head.length; }
  var c = foldCols_(head, isSessions
    ? ['Started', 'Side', 'Ended', 'kWh', 'Minutes', 'Peak W', 'Why it ended', 'Cost R']
    : ['Started', 'Side', 'Ended', 'Minutes', 'Wall kWh', 'Battery kWh', 'Cost R', 'Peak W', 'Avg W', 'Avg A', 'Peak A', 'Why it ended', 'Before %', 'After %', 'How % is known', 'Lost kWh', 'Lost R']);
  if (c['Started'] < 0 || c['Ended'] < 0 || c['Why it ended'] < 0) return [];
  var n = sh.getLastRow() - 1;
  var data = sh.getRange(2, 1, n, head.length).getValues();
  var rows = [];
  for (var i = 0; i < data.length; i++) {
    var s = foldMs_(data[i][c['Started']]), e = foldMs_(data[i][c['Ended']]);
    if (s >= FOLD_FROM_MS && e >= s) rows.push({i: i, s: s, e: e, side: c['Side'] >= 0 ? String(data[i][c['Side']]) : '', v: data[i].slice()});
  }
  // a joined part that is no longer in the tab (only the first part was re-sent) comes back from the store
  var store = foldStore_(), have = {};
  rows.forEach(function (r) { have[name + '|' + r.side + '|' + r.s] = true; });
  rows.slice().forEach(function (r) {
    var saved = store.get(name + '|' + r.side + '|' + r.s);
    if (!saved) return;
    saved.forEach(function (v) {
      var ps = foldMs_(v[c['Started']]), pe = foldMs_(v[c['Ended']]);
      if (!have[name + '|' + r.side + '|' + ps]) { rows.push({i: -1, s: ps, e: pe, side: r.side, v: v.slice()}); have[name + '|' + r.side + '|' + ps] = true; }
    });
  });
  rows.sort(function (a, b) { return a.s - b.s; });
  var kill = {}, changed = {}, spans = [], open = {}, parts = {};
  var sumCols = isSessions ? ['kWh', 'Minutes', 'Cost R'] : ['Minutes', 'Wall kWh', 'Battery kWh', 'Cost R', 'Lost kWh', 'Lost R'];
  rows.forEach(function (r) {
    var p = open[r.side];
    if (p) {
      var why = String(p.v[c['Why it ended']]);
      if (why.indexOf(FOLD_MARK) >= 0 && r.s > p.s && r.s <= p.e) { if (r.i >= 0) kill[r.i] = true; return; }   // a re-sent part of a joined charge
      if (why.indexOf('meter_gap') === 0 && r.s >= p.e && r.s - p.e <= FOLD_GAP_MS) {
        sumCols.forEach(function (k) {
          if (c[k] >= 0) p.v[c[k]] = Math.round((foldNum_(p.v[c[k]]) + foldNum_(r.v[c[k]])) * 1000) / 1000;
        });
        if (c['Cost R'] >= 0) p.v[c['Cost R']] = Math.round(foldNum_(p.v[c['Cost R']]) * 100) / 100;
        if (c['Lost R'] >= 0) p.v[c['Lost R']] = Math.round(foldNum_(p.v[c['Lost R']]) * 100) / 100;
        ['Peak W', 'Peak A'].forEach(function (k) {
          if (c[k] >= 0) p.v[c[k]] = Math.max(foldNum_(p.v[c[k]]), foldNum_(r.v[c[k]])) || p.v[c[k]];
        });
        p.v[c['Ended']] = r.v[c['Ended']];
        p.e = r.e;
        var rw = String(r.v[c['Why it ended']]).replace(FOLD_MARK, '');
        p.v[c['Why it ended']] = rw + FOLD_MARK;
        if (!isSessions) {
          ['After %', 'How % is known'].forEach(function (k) { if (c[k] >= 0) p.v[c[k]] = r.v[c[k]]; });
          if (c['Avg W'] >= 0 && c['Wall kWh'] >= 0 && p.e > p.s) p.v[c['Avg W']] = Math.round(foldNum_(p.v[c['Wall kWh']]) * 1000 * 3600000 / (p.e - p.s));
          if (c['Avg A'] >= 0) p.v[c['Avg A']] = '';
        }
        if (r.i >= 0) kill[r.i] = true;
        changed[p.i] = p;
        if (!p.key) p.key = name + '|' + p.side + '|' + p.s;
        (parts[p.key] = parts[p.key] || []).push(r.v.slice());
        return;
      }
    }
    open[r.side] = r;
  });
  // the spans: every joined row after this pass
  rows.forEach(function (r) {
    if (kill[r.i]) return;
    if (String(r.v[c['Why it ended']]).indexOf(FOLD_MARK) >= 0) spans.push({start: r.s, end: r.e, side: r.side, kwh: c['kWh'] >= 0 ? foldNum_(r.v[c['kWh']]) : (c['Wall kWh'] >= 0 ? foldNum_(r.v[c['Wall kWh']]) : 0)});
  });
  Object.keys(changed).forEach(function (k) {
    var p = changed[k];
    if (p.i >= 0 && !kill[p.i]) sh.getRange(p.i + 2, 1, 1, head.length).setValues([p.v]);
  });
  Object.keys(parts).forEach(function (k) { store.put(k, parts[k]); });
  Object.keys(kill).map(Number).sort(function (a, b) { return b - a; }).forEach(function (i) { sh.deleteRow(i + 2); });
  return spans;
}

/* The parts of each joined charge are kept (Script Properties), so a charge stays whole even when a phone
   re-sends only its first part. Without the store the join still works whenever the parts arrive together. */
function foldStore_() {
  var P = null;
  try { P = PropertiesService.getScriptProperties(); } catch (e) { P = null; }
  return {
    get: function (k) {
      if (!P) return null;
      try { var v = P.getProperty('fold|' + k); if (!v) return null;
        return JSON.parse(v).map(function (row) { return row.map(function (x) { return (x && x.d) ? new Date(x.d) : x; }); });
      } catch (e) { return null; }
    },
    put: function (k, rows) {
      if (!P) return;
      try { P.setProperty('fold|' + k, JSON.stringify(rows.map(function (row) { return row.map(function (x) { return x instanceof Date ? {d: x.getTime()} : x; }); }))); } catch (e) {}
    }
  };
}

/* Charge log AUTO rows (one per meter charge, dated at its end): the parts inside a joined charge go into the last one. */
function foldCharges_(ss, spans) {
  if (!spans.length) return;
  var sh = ss.getSheetByName('Charge log');
  if (!sh || sh.getLastRow() < 2) return;
  var head = sh.getRange(1, 1, 1, sh.getLastColumn ? Math.max(sh.getLastColumn(), 1) : 12).getValues()[0];
  var c = foldCols_(head, ['When', 'Side', 'Stored kWh', 'Wall kWh', 'Cost R', 'Measured', 'Auto (no charge log)']);
  if (c['When'] < 0 || c['Auto (no charge log)'] < 0 || c['Wall kWh'] < 0) return;
  var n = sh.getLastRow() - 1, data = sh.getRange(2, 1, n, head.length).getValues(), kill = {};
  spans.forEach(function (sp) {
    var inside = [];
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][c['Auto (no charge log)']]) !== 'yes') continue;
      if (c['Side'] >= 0 && sp.side && String(data[i][c['Side']]) !== sp.side) continue;
      var t = foldMs_(data[i][c['When']]);
      if (t > sp.start && t <= sp.end + 60000) inside.push({i: i, t: t});
    }
    if (inside.length < 2) return;
    inside.sort(function (a, b) { return a.t - b.t; });
    var last = inside[inside.length - 1], row = data[last.i];
    var marked = c['Measured'] >= 0 && String(row[c['Measured']]).indexOf(FOLD_MARK) >= 0;
    inside.slice(0, -1).forEach(function (x) {
      if (!marked) ['Stored kWh', 'Wall kWh', 'Cost R'].forEach(function (k) {
        if (c[k] >= 0) row[c[k]] = Math.round((foldNum_(row[c[k]]) + foldNum_(data[x.i][c[k]])) * 100) / 100;
      });
      kill[x.i] = true;
    });
    if (!marked && c['Measured'] >= 0) row[c['Measured']] = String(row[c['Measured']]).replace(FOLD_MARK, '') + FOLD_MARK;
    sh.getRange(last.i + 2, 1, 1, head.length).setValues([row]);
  });
  Object.keys(kill).map(Number).sort(function (a, b) { return b - a; }).forEach(function (i) { sh.deleteRow(i + 2); });
}

/* Alerts made by the split itself, strictly inside a joined charge, are removed. */
function foldAlerts_(ss, spans) {
  if (!spans.length) return;
  var sh = ss.getSheetByName('Alerts');
  if (!sh || sh.getLastRow() < 2) return;
  var head = sh.getRange(1, 1, 1, sh.getLastColumn ? Math.max(sh.getLastColumn(), 1) : 5).getValues()[0];
  var c = foldCols_(head, ['When', 'Type', 'Side', 'What happened']);
  if (c['When'] < 0 || c['Type'] < 0) return;
  var types = {session_end: 1, session_start: 1, charge_not_full: 1, charge_full_unsure: 1, charge_full: 1};
  var n = sh.getLastRow() - 1, data = sh.getRange(2, 1, n, head.length).getValues(), kill = [], seen = {};
  for (var i = 0; i < data.length; i++) {
    if (!types[String(data[i][c['Type']])]) continue;
    var t = foldMs_(data[i][c['When']]);
    for (var k = 0; k < spans.length; k++) {
      var sp = spans[k];
      if (c['Side'] >= 0 && sp.side && data[i][c['Side']] !== '' && String(data[i][c['Side']]) !== sp.side) continue;
      if (t > sp.start && t < sp.end - 60000) { kill.push(i); break; }
      // 13 Dec 2026: the end-of-charge alerts of a joined charge show the WHOLE charge (they were made for the last part only)
      if (c['What happened'] >= 0 && sp.kwh > 0 && t >= sp.end - 90000 && t <= sp.end + 3600000 &&
          {session_end: 1, charge_full: 1, charge_not_full: 1, charge_full_unsure: 1}[String(data[i][c['Type']])]) {
        var txt = String(data[i][c['What happened']]);
        var fixed = txt.replace(/\d+(\.\d+)? kWh/, sp.kwh.toFixed(2) + ' kWh').replace(/ in \d+ min/, ' in ' + Math.round((sp.end - sp.start) / 60000) + ' min');
        // 13 Dec 2026: a phone re-sends the alert with its old text, so the fixed text must never be stored twice
        var dk = t + '|' + data[i][c['Type']] + '|' + (c['Side'] >= 0 ? data[i][c['Side']] : '') + '|' + fixed;
        if (seen[dk]) { kill.push(i); break; }
        seen[dk] = true;
        if (fixed !== txt) sh.getRange(i + 2, c['What happened'] + 1).setValue(fixed);
        break;
      }
    }
  }
  kill.sort(function (a, b) { return b - a; }).forEach(function (i) { sh.deleteRow(i + 2); });
}
