package com.getcapacitor;
import android.content.*; import androidx.appcompat.app.AppCompatActivity; import java.util.*; import java.lang.reflect.Method;
public class Plugin { public Context ctx; public AppCompatActivity activity; public List<String> events = new ArrayList<>(); public void load(){} protected void handleOnNewIntent(Intent i){}
  /** What the person taps in the system permission dialog. */ public static boolean userGrants = true; public static List<String> requestedAliases = new ArrayList<>();
  public AppCompatActivity getActivity(){return activity;} public Context getContext(){return ctx;}
  protected void notifyListeners(String e, JSObject d, boolean retain){events.add(e);}
  /** Simulates Capacitor: show the dialog, then call the named @PermissionCallback method with the same call. */
  protected void requestPermissionForAlias(String alias, PluginCall call, String callbackName){
    requestedAliases.add(alias); androidx.core.content.ContextCompat.granted = userGrants; androidx.core.app.NotificationManagerCompat.enabled = userGrants;
    try { Method m = getClass().getDeclaredMethod(callbackName, PluginCall.class); m.setAccessible(true); m.invoke(this, call); }
    catch (Exception e) { throw new RuntimeException("PermissionCallback method not found: " + callbackName, e); } } }