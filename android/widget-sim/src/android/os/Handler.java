package android.os;
import java.util.*;
public class Handler { public static final List<Runnable> delayed = new ArrayList<>(); public static final List<Long> delays = new ArrayList<>();
  public Handler(Looper l){}
  public boolean post(Runnable r){ r.run(); return true; }
  public boolean postDelayed(Runnable r,long ms){ delayed.add(r); delays.add(ms); return true; }
  public void removeCallbacks(Runnable r){ delayed.remove(r); }
  public static void fireDelayed(){ List<Runnable> copy = new ArrayList<>(delayed); delayed.clear(); for (Runnable r : copy) r.run(); } }