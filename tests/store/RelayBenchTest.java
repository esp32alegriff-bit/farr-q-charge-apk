import android.content.Context;
import org.json.*;
import za.co.farrusco.farrqcharge.StoreTestAccess;
/** 2.2.8.5_E: the app uses relay 1 on the bench relay board (192.168.1.129); a phone set to the old home board moves once. */
public class RelayBenchTest {
    static int fail = 0;
    static void ok(boolean c, String m) { System.out.println((c ? "PASS " : "FAIL ") + m); if (!c) fail++; }
    public static void main(String[] a) throws Exception {
        Context c = new Context();
        ok(StoreTestAccess.cfg(c).optString("relayUrl").equals("http://192.168.1.129"), "new phone: bench board 192.168.1.129");
        Context old = new Context();
        StoreTestAccess.saveCfg(old, "{\"relayUrl\":\"http://192.168.1.120/\",\"relayToken\":\"t\"}");
        ok(StoreTestAccess.cfg(old).optString("relayUrl").equals("http://192.168.1.129"), "phone on the old home board moves to the bench board");
        ok(StoreTestAccess.cfg(old).optString("relayToken").equals("t"), "the token stays");
        StoreTestAccess.merge(old, "{\"relayUrl\":\"http://192.168.1.120\"}");
        ok(StoreTestAccess.cfg(old).optString("relayUrl").equals("http://192.168.1.120"), "moved only once: an address typed later stays");
        Context other = new Context();
        StoreTestAccess.saveCfg(other, "{\"relayUrl\":\"http://192.168.1.140\"}");
        ok(StoreTestAccess.cfg(other).optString("relayUrl").equals("http://192.168.1.140"), "any other address is never changed");
        System.out.println(fail == 0 ? "ALL PASS" : "FAILURES " + fail);
        System.exit(fail == 0 ? 0 : 1);
    }
}
