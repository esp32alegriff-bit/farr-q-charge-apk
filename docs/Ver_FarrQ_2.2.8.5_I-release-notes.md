# Ver_FarrQ_2.2.8.5_I (14 Dec 2026) — Antonio's phone only

Installs over 2.2.8.5_H (version code 52). Estelle's 2.2.5 keeps working; she does not need it.

## Fixed: an Anytime log after a measured charge was saved as a charge
- On 14 Dec an Anytime log (4066 km, 78%) was saved as a charge, because the battery was higher than the
  last reading (74%). The car had really charged to full on 13 Dec, then driven 65 km.
- Now: if the Shelly measured a charge since the last reading AND the odometer went up, the Anytime log is
  saved as a reading (trip). The screen says so before you save.
- Unchanged: battery higher with the car standing still is still a charge; no meter charge in between
  (a Station charge) is still a charge.

## New: wrong entries listed in the Sheet are removed from the phone
- The old Sheet has a tab "Wrong entries" (When, Type, Why, Added). The Sheet script takes those entries out
  of every phone send, deletes their rows, never hands them to a phone, and lists them in its answer.
- This app removes the listed entry (same Type, same time within 2 s) from the phone, then sends again.
- Needs the Sheet script piece docs/WrongEntries_KeypadOdo.gs (same script version 2.2.8.5).

## Tests
- tests/remote/wrong_entry_test.js (today's mistake replayed), tests/wrong/test_wrong.js (Sheet script, fake Sheet),
  and every existing test still passes.
