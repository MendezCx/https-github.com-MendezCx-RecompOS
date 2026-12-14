package android.app;
import java.util.*;
/** What the person would see: recorded so tests can read it back. */
public class Notification { public String title, text, bigText, channel; public PendingIntent contentIntent; public boolean autoCancel; public int icon;
  public final List<String> actionTitles = new ArrayList<>(); public final List<PendingIntent> actionIntents = new ArrayList<>(); }