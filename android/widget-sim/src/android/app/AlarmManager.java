package android.app;
import java.util.*;
public class AlarmManager { public static final int RTC_WAKEUP = 0, RTC = 1;
  public final Map<String,Long> times = new HashMap<>(); public final Map<String,Integer> types = new HashMap<>();
  public long at(String actionSuffix){ for (String k : times.keySet()) if (k.contains(actionSuffix)) return times.get(k); return -1; }
  public int typeOf(String actionSuffix){ for (String k : types.keySet()) if (k.contains(actionSuffix)) return types.get(k); return -99; }
  private void put(int t,long at,PendingIntent p){ times.put(p.key, at); types.put(p.key, t); }
  public void set(int t,long at,PendingIntent p){ put(t,at,p); }
  public void setAndAllowWhileIdle(int t,long at,PendingIntent p){ put(t,at,p); }
  public void cancel(PendingIntent p){ times.remove(p.key); types.remove(p.key); } }