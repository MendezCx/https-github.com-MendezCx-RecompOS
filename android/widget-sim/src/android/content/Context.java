package android.content;
import android.content.res.Resources;
public abstract class Context {
  public static final int MODE_PRIVATE = 0; public static final String ALARM_SERVICE = "alarm"; public static final String SENSOR_SERVICE = "sensor", NOTIFICATION_SERVICE = "notification";
  public abstract SharedPreferences getSharedPreferences(String n, int m);
  public String getPackageName(){ return "com.recompos.tracker"; }
  public abstract Object getSystemService(String n);
  public Context getApplicationContext(){ return this; }
  public Resources getResources(){ return Resources.INSTANCE; }
}