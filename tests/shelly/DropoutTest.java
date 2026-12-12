package za.co.farrusco.farrqcharge;
import java.util.*;
/** 12 Dec 2026: real-life dropouts must never split or lose a charge.
 *  Run: javac -d out app/src/main/java/za/co/farrusco/farrqcharge/ShellyLogic.java tests/shelly/DropoutTest.java && java -cp out za.co.farrusco.farrqcharge.DropoutTest */
public class DropoutTest {
  static int fail=0;
  static void ck(boolean c,String m){ if(!c){fail++;System.out.println("FAIL "+m);} else System.out.println("ok   "+m); }
  static ShellyLogic.Minute mn(long ts,double w){ return new ShellyLogic.Minute(ts,w/60.0,w); }
  /** minutes from..to (inclusive, minute index) at w watts, skipping the listed missing minutes */
  static List<ShellyLogic.Minute> span(long t0,int from,int to,double w,Set<Integer> missing){ List<ShellyLogic.Minute> l=new ArrayList<>(); for(int i=from;i<=to;i++) if(!missing.contains(i)) l.add(mn(t0+i*60L,w)); return l; }
  static Set<Integer> miss(int a,int b){ Set<Integer> s=new HashSet<>(); for(int i=a;i<=b;i++) s.add(i); return s; }
  static List<ShellyLogic.Done> all(ShellyLogic.State st,List<ShellyLogic.Minute> m){ return ShellyLogic.feed(st,m,100,50,1.0); }
  public static void main(String[] a){
    long t0=1797094920L;   // 12 Dec 2026 19:02 SAST
    // 1. tonight: charging 19:02-19:20, Shelly restart, records missing 19:21-19:24, charging again from 19:25, ends 21:00
    { ShellyLogic.State st=new ShellyLogic.State();
      List<ShellyLogic.Minute> m=span(t0,0,117,2700,miss(19,22)); m.add(mn(t0+118*60,0));
      List<ShellyLogic.Done> d=all(st,m);
      ck(d.size()==1,"tonight: ONE charge, not two ("+d.size()+")");
      ck(d.size()==1&&d.get(0).reason.equals("below_threshold"),"tonight: ended normally, no meter_gap");
      ck(d.size()==1&&d.get(0).startTs==t0,"tonight: starts at 19:02");
      ck(d.size()==1&&Math.abs(d.get(0).wh-114*45)<0.5,"tonight: every recorded minute counted ("+(d.isEmpty()?0:d.get(0).wh)+" Wh)");
      ck(d.size()==1&&d.get(0).minutes==119,"tonight: the missing minutes count as charge time ("+(d.isEmpty()?0:d.get(0).minutes)+")"); }
    // 2. same, but the phone synced in the middle of the gap (two feed calls) and the app restarted in between
    { ShellyLogic.State st=new ShellyLogic.State();
      List<ShellyLogic.Done> d1=all(st,span(t0,0,18,2700,new HashSet<>()));
      ShellyLogic.State back=new ShellyLogic.State(); back.open=st.open; back.startTs=st.startTs; back.wh=st.wh; back.peakW=st.peakW; back.minutes=st.minutes; back.lastTs=st.lastTs;   // saved and loaded again
      List<ShellyLogic.Minute> m=span(t0,23,60,2700,new HashSet<>()); m.add(mn(t0+61*60,0));
      List<ShellyLogic.Done> d2=all(back,m);
      ck(d1.isEmpty()&&d2.size()==1&&d2.get(0).startTs==t0,"gap across two syncs and an app restart: one charge from 19:02"); }
    // 3. Wi-Fi drop only (Shelly kept recording, phone fetched later): nothing missing, one charge
    { ShellyLogic.State st=new ShellyLogic.State();
      List<ShellyLogic.Minute> m=span(t0,0,90,2700,new HashSet<>()); m.add(mn(t0+91*60,0));
      List<ShellyLogic.Done> d=all(st,m);
      ck(d.size()==1&&Math.abs(d.get(0).wh-91*45)<0.5,"Wi-Fi drop: one charge, all kWh"); }
    // 4. several short restarts in one charge
    { ShellyLogic.State st=new ShellyLogic.State(); Set<Integer> ms=miss(10,13); ms.addAll(miss(40,44)); ms.addAll(miss(70,70));
      List<ShellyLogic.Minute> m=span(t0,0,100,2700,ms); m.add(mn(t0+101*60,0));
      ck(all(st,m).size()==1,"three short gaps: still one charge"); }
    // 5. exactly 15 missing minutes: bridged; 16 missing: split
    { ShellyLogic.State st=new ShellyLogic.State(); List<ShellyLogic.Minute> m=span(t0,0,40,2700,miss(10,24)); m.add(mn(t0+41*60,0));
      ck(all(st,m).size()==1,"15 missing minutes: one charge");
      ShellyLogic.State s2=new ShellyLogic.State(); List<ShellyLogic.Minute> m2=span(t0,0,40,2700,miss(10,25)); m2.add(mn(t0+41*60,0));
      List<ShellyLogic.Done> d=all(s2,m2);
      ck(d.size()==2&&d.get(0).reason.equals("meter_gap"),"16 missing minutes: split, first part says meter_gap"); }
    // 6. power cut to the house for 40 minutes: two charges (the meter really was off)
    { ShellyLogic.State st=new ShellyLogic.State(); List<ShellyLogic.Minute> m=span(t0,0,80,2700,miss(20,59)); m.add(mn(t0+81*60,0));
      List<ShellyLogic.Done> d=all(st,m);
      ck(d.size()==2&&d.get(0).reason.equals("meter_gap")&&d.get(1).reason.equals("below_threshold"),"40-minute power cut: two charges"); }
    // 7. car finished during a short gap (0 W after it): the charge ends at the gap, nothing new opens
    { ShellyLogic.State st=new ShellyLogic.State(); List<ShellyLogic.Minute> m=span(t0,0,20,2700,new HashSet<>()); m.add(mn(t0+25*60,0)); m.add(mn(t0+26*60,0));
      List<ShellyLogic.Done> d=all(st,m);
      ck(d.size()==1&&d.get(0).reason.equals("meter_gap")&&!st.open,"car full during the gap: one charge, closed"); }
    // 8. records sent twice (re-sync): never counted twice
    { ShellyLogic.State st=new ShellyLogic.State(); List<ShellyLogic.Minute> m=span(t0,0,30,2700,miss(10,12)); m.add(mn(t0+31*60,0));
      List<ShellyLogic.Done> d=all(st,m); List<ShellyLogic.Done> again=all(st,m);
      ck(d.size()==1&&again.isEmpty(),"same records twice: one charge, no double count"); }
    // 9. running kWh while bridged: the live reading keeps counting
    { ShellyLogic.State st=new ShellyLogic.State(); all(st,span(t0,0,30,2700,miss(10,12)));
      ck(st.open&&Math.abs(ShellyLogic.runningKwh(st,0,t0+31*60)-28*0.045)<0.001,"live kWh after a bridged gap: "+ShellyLogic.runningKwh(st,0,t0+31*60)); }
    System.out.println(fail==0?"ALL PASS":"FAILURES "+fail);
    System.exit(fail==0?0:1);
  }
}
