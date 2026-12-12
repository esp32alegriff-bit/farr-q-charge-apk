import android.content.Context;
import org.json.*;
import za.co.farrusco.farrqcharge.StoreTestAccess;

/** 12 Dec 2026: a charge split by a meter gap is stored as ONE charge, on every path a part can arrive by.
 *  Run: tests/store/run.sh */
public class SessionFoldTest {
    static int fail = 0;
    static void ok(boolean c, String m) { System.out.println((c ? "PASS " : "FAIL ") + m); if (!c) fail++; }
    static final long M = 60_000L;
    static JSONObject s(String store, long seq, long start, long end, double kwh, String why, boolean copy) throws Exception {
        JSONObject o = new JSONObject();
        o.put("store_id", store); o.put("seq", seq); o.put("start_ms", start); o.put("end_ms", end); o.put("kwh", kwh);
        o.put("duration_s", (end - start) / 1000); o.put("peak_w", 2760); o.put("end_reason", why);
        if (copy) o.put("from_sheet", true);
        return o;
    }
    static JSONArray arr(JSONObject... x) { JSONArray a = new JSONArray(); for (JSONObject o : x) a.put(o); return a; }
    static JSONObject only(Context c) { return StoreTestAccess.all(c).optJSONObject(0); }
    static double total(Context c) { JSONArray a = StoreTestAccess.all(c); double t = 0; for (int i = 0; i < a.length(); i++) t += a.optJSONObject(i).optDouble("kwh", 0); return Math.round(t * 1000) / 1000.0; }
    public static void main(String[] args) throws Exception {
        long T = 1_797_094_920_000L;   // 12 Dec 2026 19:02 SAST
        JSONObject A = s("shelly-1", 41, T, T + 19 * M, 0.799, "meter_gap", false);
        JSONObject B = s("shelly-1", 42, T + 23 * M, T + 118 * M, 4.3, "below_threshold", false);

        // 1. tonight on a phone that already stored part A (old app), then part B arrives after the update
        Context c = new Context();
        StoreTestAccess.add(c, arr(A), "shelly-1");
        JSONObject a0 = only(c); a0.put("full", "not_full");   // the false verdict made at the gap
        StoreTestAccess.put(c, arr(a0));
        StoreTestAccess.add(c, arr(B), "shelly-1");
        ok(StoreTestAccess.count(c) == 1, "tonight: one charge stored, not two");
        JSONObject j = only(c);
        ok(Math.abs(j.optDouble("kwh", 0) - 5.099) < 1e-9, "tonight: kWh added up (" + j.optDouble("kwh", 0) + ")");
        ok(j.optLong("start_ms") == T && j.optLong("end_ms") == T + 118 * M, "tonight: 19:02 to the real end");
        ok(j.optString("end_reason", "").equals("below_threshold (joined)"), "tonight: marked joined, ended normally");
        ok(!j.has("full"), "tonight: the false not-full verdict from the gap is gone");
        ok(j.optLong("duration_s") == 118 * 60, "tonight: time = whole charge");

        // 2. the verdict made later for part B lands on the joined charge
        StoreTestAccess.setField(c, T + 23 * M, "full", "full");
        ok(only(c).optString("full", "").equals("full"), "verdict for part B lands on the joined charge");
        ok(StoreTestAccess.holding(c, T + 23 * M) != null && StoreTestAccess.holding(c, T + 23 * M).optLong("start_ms") == T, "part B start finds the joined charge");

        // 3. re-sends: part B again (backup paste), part A and B again from the Sheet (other phone, raw) -> nothing counted twice
        StoreTestAccess.add(c, arr(s("shelly-1", 42, T + 23 * M, T + 118 * M, 4.3, "below_threshold", false)), "shelly-1");
        ok(StoreTestAccess.count(c) == 1 && total(c) == 5.099, "part B re-sent: still one charge, same kWh");
        StoreTestAccess.add(c, arr(s("sheet", 0, T, T + 19 * M, 0.799, "meter_gap", true), s("sheet", 0, T + 23 * M, T + 118 * M, 4.3, "below_threshold", true)), "sheet");
        ok(StoreTestAccess.count(c) == 1 && total(c) == 5.099, "Estelle's raw parts via the Sheet: still one charge, same kWh");
        StoreTestAccess.add(c, arr(s("sheet", 0, T, T + 118 * M, 5.099, "below_threshold (joined)", true)), "sheet");
        ok(StoreTestAccess.count(c) == 1 && total(c) == 5.099, "the joined row from the Sheet: still one charge");

        // 4. a phone that was away: only Sheet copies arrive, raw parts in any order
        Context away = new Context();
        StoreTestAccess.add(away, arr(s("sheet", 0, T + 23 * M, T + 118 * M, 4.3, "below_threshold", true)), "sheet");
        StoreTestAccess.add(away, arr(s("sheet", 0, T, T + 19 * M, 0.799, "meter_gap", true)), "sheet");
        ok(StoreTestAccess.count(away) == 1 && total(away) == 5.099, "away phone, parts in reverse order: one charge, full kWh");

        // 5. both parts in one sync
        Context both = new Context();
        StoreTestAccess.add(both, arr(B, A), "shelly-1");
        ok(StoreTestAccess.count(both) == 1 && total(both) == 5.099, "both parts in one sync: one charge");

        // 6. limits: a real 40-minute break stays two charges; a normal end next to another charge is never joined
        Context far = new Context();
        StoreTestAccess.add(far, arr(s("m", 1, T, T + 19 * M, 0.8, "meter_gap", false), s("m", 2, T + 59 * M, T + 90 * M, 1.4, "below_threshold", false)), "m");
        ok(StoreTestAccess.count(far) == 2, "40-minute break: two charges");
        Context norm = new Context();
        StoreTestAccess.add(norm, arr(s("m", 1, T, T + 19 * M, 0.8, "below_threshold", false), s("m", 2, T + 22 * M, T + 40 * M, 0.7, "below_threshold", false)), "m");
        ok(StoreTestAccess.count(norm) == 2, "two normal charges close together: never joined");

        // 7. two gaps in one charge: three parts, one charge
        Context three = new Context();
        StoreTestAccess.add(three, arr(s("m", 1, T, T + 10 * M, 0.4, "meter_gap", false), s("m", 2, T + 14 * M, T + 30 * M, 0.7, "meter_gap", false), s("m", 3, T + 33 * M, T + 60 * M, 1.2, "below_threshold", false)), "m");
        ok(StoreTestAccess.count(three) == 1 && total(three) == 2.3 && only(three).optString("end_reason", "").equals("below_threshold (joined)"), "two gaps: one charge, 2.3 kWh");

        // 8. demo sessions are never touched
        Context demo = new Context();
        JSONObject d1 = s("d", 1, T, T + 10 * M, 0.4, "meter_gap", false); d1.put("demo", true);
        JSONObject d2 = s("d", 2, T + 12 * M, T + 20 * M, 0.4, "below_threshold", false); d2.put("demo", true);
        StoreTestAccess.add(demo, arr(d1, d2), "d");
        ok(StoreTestAccess.count(demo) == 2, "demo sessions untouched");

        System.out.println(fail == 0 ? "ALL PASS" : "FAILURES " + fail);
        System.exit(fail == 0 ? 0 : 1);
    }
}
