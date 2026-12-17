package androidx.core.app;
import android.app.Notification; import android.app.PendingIntent; import android.content.Context;
public class NotificationCompat { public static final int PRIORITY_DEFAULT = 0, PRIORITY_HIGH = 1; public static final String CATEGORY_REMINDER = "reminder", CATEGORY_ALARM = "alarm";
  public static class BigTextStyle { String t; public BigTextStyle bigText(CharSequence c){ t = String.valueOf(c); return this; } }
  public static class Builder { final Notification n = new Notification();
    public Builder(Context c, String channelId){ n.channel = channelId; }
    public Builder setSmallIcon(int i){ n.icon = i; return this; } public Builder setContentTitle(CharSequence t){ n.title = String.valueOf(t); return this; }
    public Builder setContentText(CharSequence t){ n.text = String.valueOf(t); return this; } public Builder setStyle(BigTextStyle s){ n.bigText = s.t; return this; }
    public Builder setContentIntent(PendingIntent p){ n.contentIntent = p; return this; } public Builder setAutoCancel(boolean b){ n.autoCancel = b; return this; }
    public Builder setOnlyAlertOnce(boolean b){ return this; } public Builder setPriority(int p){ return this; } public Builder setCategory(String c){ return this; }
    public Builder addAction(int icon, CharSequence title, PendingIntent p){ n.actionTitles.add(String.valueOf(title)); n.actionIntents.add(p); return this; }
    public Notification build(){ return n; } } }