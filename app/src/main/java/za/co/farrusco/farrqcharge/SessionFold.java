package za.co.farrusco.farrqcharge;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 12 Dec 2026: one charge split by a short meter gap is joined back into ONE charge.
 *
 * Why: on 12 Dec 2026 the Shelly dropped off Wi-Fi and restarted mid-charge. The phones closed the charge at the gap
 * ("meter_gap") and started a new one 4 minutes later: two charges, the money split, and a false
 * "A relay was switched off" alert.
 *
 * Rule (the same rule as the Sheet scripts, FoldGaps):
 *  - A charge that ended with "meter_gap" and the next charge that starts 15 minutes or less after it ended are ONE
 *    charge: first start, last end, kWh and time added up, the highest peak, why it ended = the last one + " (joined)".
 *  - A part that arrives again later (re-sent by a phone or the Sheet) inside a joined charge is dropped, so nothing is
 *    ever counted twice.
 *  - Pure Java plus org.json, no Android, so it is tested on a PC.
 */
final class SessionFold {
    private SessionFold() {}

    static final long GAP_MS = 15 * 60_000L;
    static final String MARK = " (joined)";

    /** Joins the splits in place. Returns true when anything changed. */
    static boolean fold(JSONArray have) {
        if (have == null || have.length() < 2) return false;
        try {
            int n = have.length();
            Integer[] idx = new Integer[n];
            for (int i = 0; i < n; i++) idx[i] = i;
            java.util.Arrays.sort(idx, (x, y) -> Long.compare(start(have.optJSONObject(x)), start(have.optJSONObject(y))));
            boolean[] kill = new boolean[n];
            boolean changed = false;
            JSONObject p = null;
            for (int k = 0; k < n; k++) {
                int i = idx[k];
                JSONObject r = have.optJSONObject(i);
                if (r == null || r.optBoolean("demo")) continue;
                if (p != null) {
                    String why = p.optString("end_reason", "");
                    long ps = start(p), pe = p.optLong("end_ms"), rs = start(r);
                    if (why.contains(MARK) && rs > ps && rs <= pe) { kill[i] = true; changed = true; continue; }   // a re-sent part
                    if (why.startsWith("meter_gap") && rs >= pe - 60_000L && rs - pe <= GAP_MS) {
                        join(p, r);
                        kill[i] = true; changed = true;
                        continue;
                    }
                }
                p = r;
            }
            if (!changed) return false;
            for (int i = n - 1; i >= 0; i--) if (kill[i]) have.remove(i);
            return true;
        } catch (Exception e) {
            return false;   // never stops a session from being stored
        }
    }

    /** Returns the stored session that holds this start time: the session itself, or a joined charge it is part of. */
    static JSONObject holding(JSONArray have, long startMs) {
        if (have == null) return null;
        JSONObject in = null;
        for (int i = 0; i < have.length(); i++) {
            JSONObject s = have.optJSONObject(i);
            if (s == null) continue;
            if (s.optLong("start_ms") == startMs) return s;
            if (s.optString("end_reason", "").contains(MARK) && startMs > start(s) && startMs <= s.optLong("end_ms")) in = s;
        }
        return in;
    }

    private static long start(JSONObject s) {
        if (s == null) return Long.MAX_VALUE;
        long st = s.optLong("start_ms");
        return st > 0 ? st : s.optLong("end_ms");
    }

    private static void join(JSONObject p, JSONObject r) throws JSONException {
        double kwh = Math.round((p.optDouble("kwh", 0) + r.optDouble("kwh", 0)) * 1000) / 1000.0;
        long st = start(p), en = Math.max(p.optLong("end_ms"), r.optLong("end_ms"));
        p.put("kwh", kwh);
        p.put("end_ms", en);
        p.put("duration_s", Math.max(0, (en - st) / 1000L));
        p.put("peak_w", Math.max(p.optDouble("peak_w", 0), r.optDouble("peak_w", 0)));
        if (en > st) p.put("avg_w", Math.round(kwh * 3.6e9 / (en - st)));
        String rw = r.optString("end_reason", "").replace(MARK, "");
        p.put("end_reason", rw + MARK);
        if (r.has("full")) p.put("full", r.optString("full"));
        else p.remove("full");   // the first part's verdict was made at the gap, so it is not valid
        if (r.has("cost")) p.put("cost", Math.round((p.optDouble("cost", 0) + r.optDouble("cost", 0)) * 100) / 100.0);
    }
}
