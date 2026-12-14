package androidx.core.app;
import android.app.Notification; import android.content.Context; import java.util.*;
public class NotificationManagerCompat { public static boolean enabled = true;
  /** id -> what is currently showing. A new post with the same id REPLACES the old one, like Android. */
  public static final Map<Integer,Notification> showing = new LinkedHashMap<>(); public static final List<Notification> everPosted = new ArrayList<>(); public static final List<Integer> cancelled = new ArrayList<>();
  public static NotificationManagerCompat from(Context c){ return new NotificationManagerCompat(); }
  public boolean areNotificationsEnabled(){ return enabled; }
  public void notify(int id, Notification n){ if (!enabled) throw new SecurityException("POST_NOTIFICATIONS not granted"); showing.put(id, n); everPosted.add(n); }
  public void cancel(int id){ showing.remove(id); cancelled.add(id); } }