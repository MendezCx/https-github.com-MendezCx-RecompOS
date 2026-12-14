package android.content;
public abstract class BroadcastReceiver {
  public static class PendingResult { public static int finished = 0; public void finish(){ finished++; } }
  public PendingResult goAsync(){ return new PendingResult(); }
  public abstract void onReceive(Context c, Intent i); }