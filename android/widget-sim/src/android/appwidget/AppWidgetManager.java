package android.appwidget;
import android.content.*; import android.os.Bundle; import android.widget.RemoteViews; import java.util.*;
public class AppWidgetManager { static final AppWidgetManager I = new AppWidgetManager();
  public static final String OPTION_APPWIDGET_MIN_HEIGHT = "appWidgetMinHeight", OPTION_APPWIDGET_MAX_HEIGHT = "appWidgetMaxHeight";
  public static AppWidgetManager getInstance(Context c){return I;}
  public Map<Class<?>,int[]> registry = new HashMap<>(); public Map<Integer,RemoteViews> shown = new HashMap<>(); public Map<Integer,Bundle> options = new HashMap<>(); public int updates=0;
  public int[] getAppWidgetIds(ComponentName n){ int[] r = registry.get(n.cls); return r==null?new int[0]:r; }
  public Bundle getAppWidgetOptions(int id){ Bundle b = options.get(id); return b == null ? new Bundle() : b; }
  public void setSize(int id,int minH,int maxH){ Bundle b = new Bundle(); b.putInt(OPTION_APPWIDGET_MIN_HEIGHT,minH); b.putInt(OPTION_APPWIDGET_MAX_HEIGHT,maxH); options.put(id,b); }
  public void updateAppWidget(int id,RemoteViews v){ shown.put(id,v); updates++; } }