package android.appwidget;
import android.content.*; import android.os.Bundle;
public class AppWidgetProvider extends BroadcastReceiver {
  public void onReceive(Context c, Intent i){}
  public void onUpdate(Context c, AppWidgetManager m, int[] ids){}
  public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o){}
  public void onEnabled(Context c){} public void onDeleted(Context c,int[] ids){} public void onDisabled(Context c){} }