package za.co.farrusco.farrqcharge;
import android.content.Context;
import org.json.*;
/** Test-only access to the package-private Store methods. */
public class StoreTestAccess {
    public static int add(Context c, JSONArray in, String storeId) { return Store.addSessions(c, "sessions", in, storeId, false); }
    public static JSONArray all(Context c) { return Store.array(c, "sessions"); }
    public static void put(Context c, JSONArray a) { Store.putArray(c, "sessions", a); }
    public static void setField(Context c, long start, String f, String v) { Store.setSessionField(c, "sessions", start, f, v); }
    public static JSONObject holding(Context c, long start) { return Store.sessionHolding(c, "sessions", start); }
    public static JSONObject cfg(Context c) { return Store.config(c); }
    public static void saveCfg(Context c, String json) { Store.prefs(c).edit().putString("config", json).apply(); }
    public static JSONObject merge(Context c, String json) { try { return Store.mergeConfig(c, new JSONObject(json)); } catch (JSONException e) { return null; } }
    public static int count(Context c) { return Store.array(c, "sessions").length(); }
    public static int copies(Context c) { JSONArray a = Store.array(c, "sessions"); int n = 0; for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i).optBoolean("from_sheet")) n++; return n; }
    public static int realCount(Context c) { return count(c) - copies(c); }
    public static boolean dup(JSONArray log, String t, long ts, boolean sheetOnly) { return AlertMerge.duplicate(log, t, ts, sheetOnly); }
    public static boolean localOnly(String t) { return AlertMerge.localOnly(t); }
    public static long since(long c) { return AlertMerge.requestSince(c); }
    public static void trim(JSONArray a) { AlertMerge.trim(a); }
}
