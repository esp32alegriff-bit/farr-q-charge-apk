/*
 Farr_Q_Advanced - the Google Sheet behind FARR-Q_ESKOM and FARR-Q_SOLAR (script 2.2.8.5-ADV3, 6 Dec 2026)

 This is the FARRUSCO-Q CHARGE "view from anywhere" script 2.2.8.5 (docs/remote-viewing-google-sheet.gs, used by
 Ver_FarrQ_2.2.8.5_C), changed only where the two apps need it:
  - Every phone message carries "side": "Eskom" or "Solar". It is written into the Side column of Charge log,
    Meter sessions, Charge detail, Minute data and Daily totals. Charge log takes the side from where the charge was
    (Solar = Solar, Home = Eskom), so the same charge sent by both apps is still one row.
  - A phone that is away from home gets back only ITS side's Shelly charges, EV meter block, alerts and relay copy.
  - Relay info gets Contactor (Eskom = Contactor 1, Solar = Contactor 3) and Relay board in front, newest on top.
  - Alerts get a Side column at the end (E). Older rows have none; they count as Eskom.
  - Summary: column B = Eskom side, C = Solar side, D = total; each app's EV meter block sits in F:G (Eskom) or I:J (Solar).
  - Estimates come only from the Eskom app (one learning table, no Side column).
  - No password: decided 29 Nov 2026. The token the apps send is ignored.
 Nothing else changed: same message kinds (app, meter, relay, pull), same rows, same "sending twice never doubles anything".
 ADV2 (VER:6DEC_0.0.4) adds one message kind, "master": the master ESP32 posts its status (docs/master-esp32-contract.md).
 It is written to the "Master ESP32" tab (newest on top, 1000 kept). An app that asks (wantMaster) gets the newest one
 back, so a phone away from home still sees the master. The master's Shelly data uses the normal "meter" kind with a side.
 ADV3 (VER:6DEC_0.0.4_B) adds the "Energy and savings" tab: one row per day and source (the Solar phone from the Pi, later the
 master): solar, Eskom and house kWh, battery charged, lowest and highest battery %, the day's solar forecast, saved R and
 Eskom cost R. Any message may carry "energy" rows; an app that asks (wantEnergy) gets the last 62 days back.

 Deploy: Extensions > Apps Script (the "Farr_Q_Advanced receiver" project), replace Code.gs with this file, Save,
 Deploy > Manage deployments > Edit > Version: New version > Deploy. The web address stays the same.
*/

var SCRIPT_VERSION = '2.2.8.5-ADV3';   // the apps accept any script at or above 2.2.5

var TABS = {
  charges:  {name: 'Charge log',     head: ['When', 'Side', 'Where', 'Battery %', 'Stored kWh', 'Wall kWh', 'Cost R', 'Measured', 'Auto (no charge log)', 'Phone', 'Updated'], key: [0, 2]},
  trips:    {name: 'Trips',          head: ['When', 'Km', 'kWh used', 'kWh/100km', 'Odometer', 'Battery %', 'Phone', 'Updated'], key: [0]},
  readings: {name: 'Readings',       head: ['When', 'Type', 'Odometer', 'Battery %', 'Where', 'Car km', 'Phone', 'Updated'], key: [0, 1], fillBlanksOnly: true},
  phones:   {name: 'Phones',         head: ['Phone', 'App version', 'Last sync', 'Entries', 'Sheet script'], key: [0, 1]},
  sessions: {name: 'Meter sessions', head: ['Started', 'Side', 'Ended', 'kWh', 'Minutes', 'Peak W', 'Why it ended', 'Updated', 'Cost R', 'Rate R/kWh'], key: [0, 1]},
  detail:   {name: 'Charge detail',  head: ['Started', 'Side', 'Ended', 'Minutes', 'Wall kWh', 'Battery kWh', 'Cost R', 'Peak W', 'Avg W', 'Avg A', 'Peak A', 'Why it ended', 'Before %', 'After %', 'How % is known', 'Lost kWh', 'Lost R', 'Rate R/kWh', 'Updated'], key: [0, 1]},
  pct:      {name: 'Battery % readings', head: ['When', 'Battery %', 'Source', 'kWh delivered then', 'Charge started', 'Updated'], key: [0]},
  calc:     {name: 'Calculated %',   head: ['Charge started', 'Charge ended', 'Wall kWh', 'Added %', 'Before %', 'After %', 'Status', 'Method', 'Quality', 'Later reading at', 'Later odometer', 'Earlier reading at', 'Earlier %', 'Earlier odometer', 'Forward check %', 'Difference', 'Updated'], key: [0]},
  minutes:  {name: 'Minute data',    head: ['Minute', 'Side', 'Charge started', 'Watts', 'Amps', 'Max W', 'Cumulative kWh', 'Cumulative R']},
  est:      {name: 'Estimates',      head: ['Date', 'Sessions stored', 'Sessions used', 'Confidence', 'Ratio', 'Loss %', 'Ratio from', 'Taper charges', '50%: min', '50%: kWh', '50%: R', '60%: min', '60%: kWh', '60%: R', '70%: min', '70%: kWh', '70%: R', '80%: min', '80%: kWh', '80%: R', '90%: min', '90%: kWh', '90%: R', '95%: min', '95%: kWh', '95%: R'], key: [0]},
  daily:    {name: 'Daily totals',   head: ['Date', 'Side', 'Trips', 'Km', 'kWh used', 'Charges', 'Wall kWh', 'Cost R', 'Shelly kWh', 'Petrol cost R', 'Saving R', 'Updated'], key: [0, 1]},
  alerts:   {name: 'Alerts',         head: ['When', 'Type', 'Level', 'What happened', 'Side'], key: [0, 1, 3]},
  relay:    {name: 'Relay info',     head: ['Contactor', 'Relay board', 'Seen', 'Firmware', 'Boot no', 'Uptime s', 'Restart reason', 'Wi-Fi dBm', 'Channel', 'Wi-Fi drops', 'Waveshare dBm', 'CrowPanel dBm', 'Relay 1', 'Relay 2', 'Free memory B', 'Lowest memory B', 'Phone', 'Updated', 'Full status (JSON)'], key: [0, 2], sortCol: 3},
  energy:   {name: 'Energy and savings', head: ['Date', 'Source', 'Solar kWh', 'Eskom kWh', 'House kWh', 'Battery charged kWh', 'Lowest %', 'Highest %', 'Forecast kWh', 'Saved R', 'Eskom cost R', 'Rate R/kWh', 'Updated'], key: [0, 1]},
  master:   {name: 'Master ESP32',   head: ['Seen', 'Firmware', 'Uptime s', 'Wi-Fi dBm', 'Solar AUTO', 'Cycle', 'House battery %', 'Contactor 1', 'Contactor 2', 'Contactor 3', 'Battery saver', 'Message', 'Updated', 'Full status (JSON)'], key: [0]},
  settings: {name: 'Settings log',   head: ['Changed', 'Home R/kWh', 'Station R/kWh', 'Solar R/kWh', 'Loss %', 'Pack kWh', 'Car claim', 'Petrol R/L', 'Compare L/100km', 'Car price R'], key: [0]}
};

var CONTACTOR = {Eskom: 'Contactor 1', Solar: 'Contactor 3'};
var LIVE_COL = {Eskom: 6, Solar: 9};            // Summary: F:G and I:J hold each side's EV METER block
var SIDE_COL = {Eskom: 2, Solar: 3};            // Summary: B = Eskom side, C = Solar side, D = total
var DEFAULT_RATE = {Eskom: 3.88, Solar: 0};

function sideOf_(p) { return String(p && p.side) === 'Solar' ? 'Solar' : 'Eskom'; }
/* the side of a charge comes from where it was, so both apps write the same row */
function chargeSide_(where, side) {
  var w = String(where || '');
  if (w === 'Solar') return 'Solar';
  if (w === 'Home') return 'Eskom';
  if (w === 'Station') return 'Station';
  return side;   // unlogged: the app that holds it
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    var p = JSON.parse(e.postData.contents);
    if (!p || typeof p !== 'object') return out_(false, 'No data');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var now = new Date(), phone = String(p.phone || 'Phone'), side = sideOf_(p), n = 0;

    if (p.kind === 'app') {
      n += upsert_(ss, TABS.charges, (p.charges || []).map(function (r) {
        return [d_(r.ts), chargeSide_(r.where, side), r.where, r.pct, r.stored, r.wall, r.cost, r.measured ? 'yes' : 'estimated', r.auto ? 'yes' : '', phone, now];
      }));
      n += upsert_(ss, TABS.trips, (p.trips || []).map(function (r) {
        return [d_(r.ts), r.km, r.kwh, r.cons, r.odo, r.pct, phone, now];
      }));
      n += upsert_(ss, TABS.readings, (p.readings || []).map(function (r) {
        return [d_(r.ts), r.kind, r.odo, r.pct, r.where, r.carKm, phone, now];
      }));
      if (p.autoRemove && p.autoRemove.length) removeAuto_(ss, p.autoRemove);
      n += upsert_(ss, TABS.phones, [[phone, String(p.app || ''), now, (p.readings || []).length, SCRIPT_VERSION]]);
      summary_(ss, p, phone, now, side);
    }
    if (p.sessions && p.sessions.length) {
      n += upsert_(ss, TABS.sessions, p.sessions.filter(function (s) { return !s.demo && !s.from_sheet; }).map(function (s) {
        return [d_(s.start_ms || s.end_ms), side, d_(s.end_ms), s.kwh, s.duration_s ? Math.round(s.duration_s / 60) : '', s.peak_w, s.end_reason || '', now].concat(costCols_(s, side));
      }));
    }
    if (p.kind === 'app' && p.extra) {
      try { n += extra_(ss, p.extra, now, side); } catch (x2) { /* extra tabs never stop the main sync */ }
    }
    if (p.kind === 'meter' && p.alerts && p.alerts.length) {
      n += upsert_(ss, TABS.alerts, p.alerts.slice(-60).filter(function (r) { return r && r.ts > 0; }).map(function (r) {
        return [d_(r.ts), String(r.type || ''), String(r.level || ''), String(r.text || ''), side];
      }));
      try { fixAlertHead_(ss); } catch (x8) { /* a header fix never stops the sync */ }
    }
    if (p.kind === 'meter' && p.live) live_(ss, p.live, now, side);
    if (p.kind === 'relay' && p.relay) { try { n += relay_(ss, p.relay, phone, now, side); } catch (x6) { /* relay info never stops the sync */ } }
    if (p.kind === 'master' && p.master && typeof p.master === 'object') n += master_(ss, p.master, now);
    if (p.energy && p.energy.length) { try { n += energy_(ss, p.energy, now); } catch (x10) { /* the energy record never stops the sync */ } }
    try { foldGaps_(ss); } catch (xf) { /* 12 Dec 2026: joining meter-gap splits never stops the sync */ }
    var extra = {script: SCRIPT_VERSION, side: side};
    if (p.kind === 'app' && p.wantReadings) extra.readings = readings_(ss);
    var asks = (p.kind === 'app' || p.kind === 'pull');
    if (asks && p.wantMeter) { try { extra.meter = meter_(ss, side); } catch (x4) { /* the meter copy never stops the sync */ } }
    if (asks && p.wantAlerts) { try { extra.alerts = alerts_(ss, +p.since || 0, side); extra.now = now.getTime(); } catch (x5) { /* alerts never stop the sync */ } }
    if (asks && p.wantEnergy) { try { extra.energy = energyRows_(ss, 62); } catch (x11) { /* never stops the sync */ } }
    if (asks && p.wantMaster) { try { var ml = masterLast_(ss); if (ml) extra.master = ml; } catch (x9) { /* never stops the sync */ } }
    if (asks && p.wantRelay) { try { var rl = relayLast_(ss, side); if (rl) extra.relay = rl; } catch (x7) { /* never stops the sync */ } }
    return out_(true, 'Sheet updated (' + n + ' rows checked, ' + side + ')', extra);
  } catch (err) {
    return out_(false, 'Script error: ' + err);
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function extra_(ss, x, now, side) {
  var n = 0;
  n += upsert_(ss, TABS.detail, (x.detail || []).map(function (r) {
    return [d_(r.start), side, d_(r.end), r.min, r.wall, r.batt, r.cost, r.peakW, r.avgW, r.avgA, r.peakA, r.why, r.before, r.after, r.src, r.lossK, r.lossR, r.rate, now];
  }));
  n += upsert_(ss, TABS.pct, (x.pct || []).map(function (r) {
    return [d_(r.ts), r.pct, r.src || '', r.kwh, d_(r.session), now];
  }));
  n += upsert_(ss, TABS.calc, (x.calc || []).map(function (r) {
    return [d_(r.start), d_(r.end), r.wall, r.added, r.before, r.after, r.status, r.method, r.quality, d_(r.laterAt), r.laterOdo, d_(r.earlierAt), r.earlierPct, r.earlierOdo, r.fwd, r.diff, now];
  }));
  if (side === 'Eskom') {   // one learning table: the Eskom charger's
    n += upsert_(ss, TABS.est, (x.estimates || []).map(function (r) {
      return [d_(r.date), r.stored, r.used, r.conf, r.ratio, r.loss, r.src, r.taper].concat(r.vals || []);
    }));
  }
  n += upsert_(ss, TABS.daily, (x.daily || []).map(function (r) {
    return [d_(r.date), side, r.trips, r.km, r.used, r.charges, r.wall, r.cost, r.shelly, r.petrol, r.saving, now];
  }));
  n += upsert_(ss, TABS.alerts, (x.alerts || []).map(function (r) {
    return [d_(r.ts), r.type || '', r.level || '', r.text || '', side];
  }));
  if (x.alerts && x.alerts.length) { try { fixAlertHead_(ss); } catch (x8) {} }
  n += upsert_(ss, TABS.settings, (x.settings || []).map(function (r) {
    return [d_(r.ts)].concat(r.v || []);
  }));
  // minute data: appended once per charge and side (a charge already in the tab is skipped)
  if (x.minutes && x.minutes.length) {
    var sh = sheet_(ss, TABS.minutes), have = {}, last = sh.getLastRow();
    // 13 Dec 2026: per charge and side, only the minutes after the last one already in the tab are added (a charge that grew is completed)
    if (last > 1) sh.getRange(2, 1, last - 1, 3).getValues().forEach(function (v) {
      var k = String(v[1]) + '|' + (v[2] instanceof Date ? v[2].getTime() : String(v[2])), t = v[0] instanceof Date ? v[0].getTime() : +v[0];
      if (!(have[k] >= t)) have[k] = t;
    });
    var add = [];
    x.minutes.forEach(function (m) {
      var after = have[side + '|' + (+m.start)];
      (m.rows || []).forEach(function (r) { if (after === undefined || +r[0] > after) add.push([d_(r[0]), side, d_(m.start), r[1], r[2], r[3], r[4], r[5]]); });
    });
    if (add.length) { sh.getRange(sh.getLastRow() + 1, 1, add.length, 8).setValues(add); n += add.length; }
  }
  return n;
}

function doGet() { return out_(true, 'Farr_Q_Advanced sheet is running (script ' + SCRIPT_VERSION + '). Use FARR-Q_ESKOM or FARR-Q_SOLAR to send data.'); }

/* relay board details copied by the phone at home (one row each time it looks), newest on top, 500 kept */
function relay_(ss, j, phone, now, side) {
  var seen = +j.checkedAt || now.getTime();
  var row = [CONTACTOR[side], String(j.address || ''), d_(seen), String(j.fw_diag || ''), j.boot_no === undefined ? '' : j.boot_no, j.uptime_s === undefined ? '' : j.uptime_s,
    String(j.restart_reason_text || ''), j.wifi_rssi === undefined ? '' : j.wifi_rssi, j.wifi_channel === undefined ? '' : j.wifi_channel,
    j.wifi_disconnects === undefined ? '' : j.wifi_disconnects, j.espnow_rssi_waveshare === undefined ? '' : j.espnow_rssi_waveshare,
    j.espnow_rssi_crowpanel === undefined ? '' : j.espnow_rssi_crowpanel, j.relay1_on ? 'ON' : 'OFF', j.relay2_on ? 'ON' : 'OFF',
    j.free_heap === undefined ? '' : j.free_heap, j.min_free_heap === undefined ? '' : j.min_free_heap, phone, now,
    JSON.stringify(j).slice(0, 40000)];
  var k = upsert_(ss, TABS.relay, [row]);
  var sh = ss.getSheetByName(TABS.relay.name);
  if (sh && sh.getLastRow() > 501) sh.deleteRows(502, sh.getLastRow() - 501);
  return k;
}
function relayLast_(ss, side) {
  var sh = ss.getSheetByName(TABS.relay.name);
  if (!sh || sh.getLastRow() < 2) return null;
  var data = sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 500), TABS.relay.head.length).getValues(), best = null;
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    if (String(r[0]) !== CONTACTOR[side] || !(r[2] instanceof Date)) continue;
    if (!best || r[2].getTime() > best[2].getTime()) best = r;
  }
  if (!best) return null;
  var j = {}; try { j = JSON.parse(String(best[18])); } catch (x) {}
  return {seen: best[2].getTime(), phone: String(best[16]), status: j};
}

/* the master ESP32's status, one row each time it reports, newest on top, 1000 kept. The tab may already exist empty
   (made on 28 Nov with no rows): then the header row is written first. */
function master_(ss, j, now) {
  var tab = TABS.master, sh = ss.getSheetByName(tab.name);
  if (sh && sh.getLastRow() === 0) { sh.appendRow(tab.head); sh.getRange(1, 1, 1, tab.head.length).setFontWeight('bold'); }
  else if (sh && sh.getLastRow() === 1 && String(sh.getRange(1, 1, 1, 1).getValues()[0][0]) !== tab.head[0]) sh.getRange(1, 1, 1, tab.head.length).setValues([tab.head]);
  var ct = (j.contactors && typeof j.contactors === 'object') ? j.contactors : {};
  var cs = function (v) { return v === true ? 'ON' : v === false ? 'OFF' : ''; };
  var v = function (x) { return x === undefined || x === null ? '' : x; };
  var row = [now, String(v(j.fw)), v(j.uptime_s), v(j.wifi_rssi), j.solar_auto === true ? 'ON' : j.solar_auto === false ? 'OFF' : '',
    String(v(j.solar_cycle)), v(j.house_soc), cs(ct['1']), cs(ct['2']), cs(ct['3']),
    j.batt_saver === true ? 'ON' : j.batt_saver === false ? 'OFF' : '', String(v(j.message)).slice(0, 500), now, JSON.stringify(j).slice(0, 40000)];
  var k = upsert_(ss, tab, [row]);
  sh = ss.getSheetByName(tab.name);
  if (sh && sh.getLastRow() > 1001) sh.deleteRows(1002, sh.getLastRow() - 1001);
  return k;
}
/* one row per day and source; the date is written as a real date (midnight, the Sheet's time zone) so a day is one row */
function dayDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  var d = new Date(+m[1], +m[2] - 1, +m[3]);
  return dayText_(d) === m[0] ? d : null;   // 2026-13-45 is not a day
}
function dayText_(d) {
  if (!(d instanceof Date)) return '';
  var z = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
}
function energy_(ss, list, now) {
  var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : ''; };
  var rows = [];
  for (var i = 0; i < list.length && i < 400; i++) {
    var r = list[i];
    if (!r || typeof r !== 'object') continue;
    var d = dayDate_(r.date);
    if (!d || typeof r.solar !== 'number') continue;
    var src = String(r.src || 'Phone (Pi)').slice(0, 40);
    rows.push([d, src, num(r.solar), num(r.eskom), num(r.house), num(r.battIn), num(r.socMin), num(r.socMax), num(r.fc), num(r.savedR), num(r.eskomR), num(r.rate), now]);
  }
  return upsert_(ss, TABS.energy, rows);
}
/* the last n days, newest first; when the master and a phone both have a day, the master's row comes first */
function energyRows_(ss, n) {
  var sh = ss.getSheetByName(TABS.energy.name), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var data = sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 2000), TABS.energy.head.length).getValues();
  var keys = ['solar', 'eskom', 'house', 'battIn', 'socMin', 'socMax', 'fc', 'savedR', 'eskomR', 'rate'];
  var days = {};
  for (var i = 0; i < data.length; i++) {
    var r = data[i], t = dayText_(r[0]);
    if (!t || typeof r[2] !== 'number') continue;
    var o = {date: t, src: String(r[1]), at: r[12] instanceof Date ? r[12].getTime() : 0};
    for (var k = 0; k < keys.length; k++) if (typeof r[k + 2] === 'number') o[keys[k]] = r[k + 2];
    var master = /^master/i.test(o.src);
    if (!days[t] || (master && !/^master/i.test(days[t].src))) days[t] = o;
  }
  var list = Object.keys(days).sort().reverse().slice(0, n);
  for (var j = 0; j < list.length; j++) out.push(days[list[j]]);
  return out;
}
function masterLast_(ss) {
  var sh = ss.getSheetByName(TABS.master.name);
  if (!sh || sh.getLastRow() < 2) return null;
  var data = sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 50), TABS.master.head.length).getValues(), best = null;
  for (var i = 0; i < data.length; i++) if (data[i][0] instanceof Date && (!best || data[i][0].getTime() > best[0].getTime())) best = data[i];
  if (!best) return null;
  var j = {}; try { j = JSON.parse(String(best[13])); } catch (x) {}
  return {seen: best[0].getTime(), status: j};
}

function out_(ok, msg, extra) {
  var o = {ok: ok, message: msg};
  if (extra) for (var k in extra) o[k] = extra[k];
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* every logged reading, so the other app or phone can add the ones it does not have */
function readings_(ss) {
  var sh = ss.getSheetByName(TABS.readings.name), list = [];
  if (!sh || sh.getLastRow() < 2) return list;
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
  for (var i = 0; i < data.length; i++) {
    var d = data[i], t = d[0] instanceof Date ? d[0].getTime() : 0;
    if (!t || !d[1]) continue;
    list.push({ts: t, kind: String(d[1]), odo: d[2], pct: d[3], where: d[4] === '' ? '' : String(d[4]), carKm: d[5], phone: String(d[6])});
  }
  return list;
}

/* alerts raised at home since a time (newest first), only this side's (old rows without a side count as Eskom) */
function alerts_(ss, since, side) {
  var out = [], sh = ss.getSheetByName(TABS.alerts.name);
  if (!sh || sh.getLastRow() < 2) return out;
  var data = sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 200), 5).getValues();
  for (var i = 0; i < data.length && out.length < 80; i++) {
    var d = data[i], ts = d[0] instanceof Date ? d[0].getTime() : 0, s = String(d[4] || '') || 'Eskom';
    if (!ts || ts < since || s !== side) continue;
    out.push({ts: ts, type: String(d[1] || ''), level: String(d[2] || ''), text: String(d[3] || '')});
  }
  return out;
}

/* this side's finished Shelly charges (newest 200) and its last EV METER block, for a phone that is away. Read only. */
function meter_(ss, side) {
  var out = {sessions: [], live: null};
  var sh = ss.getSheetByName(TABS.sessions.name);
  if (sh && sh.getLastRow() > 1) {
    var data = sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 1000), 10).getValues();
    for (var i = 0; i < data.length && out.sessions.length < 200; i++) {
      var d = data[i];
      if (String(d[1] || 'Eskom') !== side) continue;
      var st = d[0] instanceof Date ? d[0].getTime() : 0, en = d[2] instanceof Date ? d[2].getTime() : 0;
      if (!st || !en || !(+d[3] > 0)) continue;
      out.sessions.push({start_ms: st, end_ms: en, kwh: +d[3], minutes: d[4], peak_w: d[5], end_reason: String(d[6] || ''), cost: d[8], tariff: d[9]});
    }
  }
  var sm = ss.getSheetByName('Summary');
  if (sm && sm.getLastRow() >= 7) {
    var b = sm.getRange(1, LIVE_COL[side], 7, 2).getValues();
    if (String(b[0][0]).indexOf('EV METER') === 0 && b[1][1] instanceof Date) {
      out.live = {updated_ms: b[1][1].getTime(), charging: String(b[2][1]) === 'yes', watts: b[3][1], today_kwh: b[4][1], month_kwh: b[5][1], total_kwh: b[6][1]};
    }
  }
  return out;
}

function d_(ms) { return ms ? new Date(+ms) : ''; }

/* Cost R and Rate R/kWh for a Shelly session: the app's own cost, else kWh x its rate, else kWh x the side's rate (Solar is free) */
function costCols_(s, side) {
  try {
    var k = +s.kwh, has = s.tariff !== undefined && s.tariff !== null && s.tariff !== '' && isFinite(+s.tariff) && +s.tariff >= 0;
    var rate = has ? +s.tariff : DEFAULT_RATE[side], c = '';
    if (s.cost !== undefined && s.cost !== null && s.cost !== '' && isFinite(+s.cost)) c = +s.cost;
    else if (isFinite(k)) c = Math.round(k * rate * 100) / 100;
    return [c, rate];
  } catch (e) { return ['', '']; }
}

/* the Alerts tab gets its Side heading once */
function fixAlertHead_(ss) {
  var sh = ss.getSheetByName(TABS.alerts.name);
  if (!sh) return;
  var h = sh.getRange(1, 5, 1, 1);
  if (String(h.getValues()[0][0]) === '') { h.setValues([['Side']]); h.setFontWeight('bold'); }
}

function sheet_(ss, tab) {
  var sh = ss.getSheetByName(tab.name);
  if (!sh) {
    sh = ss.insertSheet(tab.name);
    sh.appendRow(tab.head);
    sh.getRange(1, 1, 1, tab.head.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function keyOf_(row, idx) {
  return idx.map(function (i) {
    var v = row[i];
    return v instanceof Date ? v.getTime() : String(v);
  }).join('|');
}

/* rows with the same key are replaced, new ones are added, the newest at the top after sorting */
function upsert_(ss, tab, rows) {
  if (!rows.length) return 0;
  var sh = sheet_(ss, tab), last = sh.getLastRow(), where = {};
  if (last > 1) {
    var data = sh.getRange(2, 1, last - 1, tab.head.length).getValues();
    for (var i = 0; i < data.length; i++) where[keyOf_(data[i], tab.key)] = i + 2;
  }
  var add = [];
  rows.forEach(function (r) {
    var k = keyOf_(r, tab.key);
    if (where[k] > 0) {
      var rng = sh.getRange(where[k], 1, 1, r.length);
      if (tab.fillBlanksOnly) {
        // an existing entry is never changed, only blank cells (Where, Car km) are filled in
        var old = rng.getValues()[0], mixed = old.slice(), changed = false;
        for (var c = 0; c < r.length - 2; c++) if ((old[c] === '' || old[c] === null) && r[c] !== '' && r[c] !== null) { mixed[c] = r[c]; changed = true; }
        if (changed) { mixed[r.length - 1] = r[r.length - 1]; rng.setValues([mixed]); }
      } else rng.setValues([r]);
    }
    else if (!where[k]) { add.push(r); where[k] = -1; }
  });
  if (add.length) {
    sh.getRange(sh.getLastRow() + 1, 1, add.length, tab.head.length).setValues(add);
    sh.getRange(2, 1, sh.getLastRow() - 1, tab.head.length).sort({column: tab.sortCol || 1, ascending: false});
  }
  return rows.length;
}

/* an AUTO charge row is removed once a real charge log covers it, so the Sheet matches the app */
function removeAuto_(ss, times) {
  var sh = ss.getSheetByName(TABS.charges.name);
  if (!sh || sh.getLastRow() < 2) return;
  var kill = {};
  times.forEach(function (t) { kill[+t] = true; });
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, TABS.charges.head.length).getValues();
  for (var i = data.length - 1; i >= 0; i--) {
    var d = data[i];
    if (d[8] === 'yes' && d[0] instanceof Date && kill[d[0].getTime()]) sh.deleteRow(i + 2);
  }
}

/* Summary: labels in column A, this app's figures in its own column (B Eskom, C Solar), totals in D.
   Trips, km and kWh/100km are the car's (the same in both apps); charges, wall kWh and cost are each side's. */
function summary_(ss, p, phone, now, side) {
  var sh = ss.getSheetByName('Summary') || ss.insertSheet('Summary', 0);
  var s = p.summary || {}, a = s.last7 || {}, b = s.last30 || {}, l = s.lastReading || {};
  var col = SIDE_COL[side];
  var rows = [
    ['Farr_Q_Advanced summary', null],
    ['Updated', now], ['Sent by', phone],
    ['Last reading: odometer', l.odo], ['Last reading: battery %', l.pct], ['Last reading: when', d_(l.ts)],
    ['LAST 7 DAYS', null], ['Trips', a.trips], ['Km', a.km], ['kWh/100km', a.eff], ['Charges', a.charges], ['Wall kWh', a.wall], ['Cost R', a.cost],
    ['LAST 30 DAYS', null], ['Trips', b.trips], ['Km', b.km], ['kWh/100km', b.eff], ['Charges', b.charges], ['Wall kWh', b.wall], ['Cost R', b.cost],
    ['VERSIONS', null], ['Sheet script', SCRIPT_VERSION], ['App (last sender)', String(p.app || '')]
  ];
  sh.getRange(1, 1, rows.length, 1).setValues(rows.map(function (r) { return [r[0]]; }));
  sh.getRange(1, 2, 1, 3).setValues([['Eskom side', 'Solar side', 'Total']]);
  sh.getRange(2, col, rows.length - 1, 1).setValues(rows.slice(1).map(function (r) { return [r[1] == null ? '' : r[1]]; }));
  // totals: sides added for charges, wall kWh and cost; the car's own figures copied
  var both = sh.getRange(1, 2, rows.length, 2).getValues(), tot = [];
  for (var i = 1; i < rows.length; i++) {
    var lab = rows[i][0], x = both[i][0], y = both[i][1], v = '';
    var num = function (q) { return q === '' || q === null || !isFinite(+q) ? 0 : +q; };
    if (lab === 'Charges' || lab === 'Wall kWh' || lab === 'Cost R') v = Math.round((num(x) + num(y)) * 100) / 100;
    else if (lab === 'Trips' || lab === 'Km' || lab === 'kWh/100km' || lab.indexOf('Last reading') === 0) v = (rows[i][1] == null ? '' : rows[i][1]);
    else if (lab === 'Updated') v = now;
    tot.push([v]);
  }
  sh.getRange(2, 4, tot.length, 1).setValues(tot);
  try { sh.getRange('A1').setFontWeight('bold'); sh.getRange('A7').setFontWeight('bold'); sh.getRange('A14').setFontWeight('bold'); sh.getRange('A21').setFontWeight('bold'); } catch (xf) {}
}

function live_(ss, live, now, side) {
  var sh = ss.getSheetByName('Summary') || ss.insertSheet('Summary', 0);
  var v = [['EV METER ' + side + ' (last check)', ''], ['Updated', now], ['Charging now', live.charging ? 'yes' : 'no'], ['Watts', live.watts], ['Today kWh', live.today_kwh], ['Month kWh', live.month_kwh], ['Meter total kWh', live.total_kwh]];
  sh.getRange(1, LIVE_COL[side], v.length, 2).setValues(v.map(function (r) { return [r[0], r[1] == null ? '' : r[1]]; }));
}

/* kept so the daily trigger made by receiver 1.1 has something to call (it does nothing now) */
function trimIds() {}
