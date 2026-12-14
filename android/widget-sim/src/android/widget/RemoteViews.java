package android.widget;
import android.app.PendingIntent; import android.graphics.Bitmap; import java.util.*;
import com.recompos.tracker.LayoutIds;
public class RemoteViews { public final int layout; public RemoteViews(String pkg,int layout){this.layout=layout;}
  /** Every id the code tried to set that does NOT exist in the layout it chose (Android would silently ignore these). */
  public static final List<String> missing = new ArrayList<>();
  public Map<Integer,String> text=new HashMap<>(); public Map<Integer,Integer> vis=new HashMap<>(), progress=new HashMap<>(), color=new HashMap<>();
  public Map<Integer,PendingIntent> clicks=new HashMap<>(); public Map<Integer,String> desc=new HashMap<>(); public Map<Integer,Bitmap> images=new HashMap<>();
  private void chk(int id){ Set<Integer> ids = LayoutIds.IDS.get(layout); if (ids == null) { missing.add("layout " + layout + " unknown"); return; } if (!ids.contains(id)) missing.add("layout " + LayoutIds.NAMES.get(layout) + " has no view " + LayoutIds.ID_NAMES.get(id)); }
  public void setOnClickPendingIntent(int id,PendingIntent p){chk(id);clicks.put(id,p);} public void setContentDescription(int id,CharSequence c){chk(id);desc.put(id,String.valueOf(c));}
  public void setViewVisibility(int id,int v){chk(id);vis.put(id,v);} public void setTextViewText(int id,CharSequence t){chk(id);text.put(id,String.valueOf(t));}
  public void setProgressBar(int id,int max,int p,boolean ind){chk(id);progress.put(id,p);} public void setTextColor(int id,int c){chk(id);color.put(id,c);}
  public void setImageViewBitmap(int id,Bitmap b){chk(id);images.put(id,b);} }