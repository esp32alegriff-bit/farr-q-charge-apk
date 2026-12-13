# FoldGaps (12-13 Dec 2026)

docs/FoldGaps.gs is appended to the end of BOTH live Sheet scripts (FARR Q Charge log and Farr_Q_Advanced),
and doPost calls `try { foldGaps_(ss); } catch (xf) {}` before it answers.
It joins a charge split by a short meter gap (Shelly restart, Wi-Fi drop) into one charge in Meter sessions,
Charge detail, Charge log (AUTO rows) and Alerts, and makes the end-of-charge alerts show the whole charge.

Test: `node tests/fold/test_fold.js` (fake Sheet; old.gs = the 2.2.8.5 script, adv.gs = Farr_Q_Advanced ADV3).
Live deploys: old Sheet version 12 (12 Dec) and 13 (13 Dec); Advanced version 5 (12 Dec) and 6 (13 Dec).
