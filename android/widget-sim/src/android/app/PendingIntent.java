package android.app;
import android.content.*;
public class PendingIntent { public static final int FLAG_IMMUTABLE=1, FLAG_UPDATE_CURRENT=2, FLAG_NO_CREATE=4;
  public static java.util.Map<String,PendingIntent> live = new java.util.HashMap<>(); public Intent intent; String key; public boolean immutable;
  static PendingIntent make(Intent i, int f){ String k=(i.cls==null?"?":i.cls.getSimpleName())+":"+i.action+":"+(i.data==null?"":i.data.s);
    PendingIntent ex=live.get(k); if((f&FLAG_NO_CREATE)!=0) return ex;
    PendingIntent p = ex!=null?ex:new PendingIntent(); p.key=k; p.immutable=(f&FLAG_IMMUTABLE)!=0; if(ex==null||(f&FLAG_UPDATE_CURRENT)!=0) p.intent=i; live.put(k,p); return p; }
  public static PendingIntent getActivity(Context c,int r,Intent i,int f){return make(i,f);}
  public static PendingIntent getBroadcast(Context c,int r,Intent i,int f){return make(i,f);}
  public void cancel(){ live.remove(key); } }