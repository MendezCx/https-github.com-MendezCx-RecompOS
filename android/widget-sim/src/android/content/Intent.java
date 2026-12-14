package android.content;
import android.net.Uri; import java.util.*;
public class Intent {
  public static final int FLAG_ACTIVITY_NEW_TASK=1, FLAG_ACTIVITY_SINGLE_TOP=2;
  public Class<?> cls; public String action; public Uri data; public Map<String,Object> extras = new HashMap<>();
  public Intent(){} public Intent(Context c, Class<?> k){ cls=k; }
  public Intent setAction(String a){action=a;return this;} public String getAction(){return action;}
  public Intent setData(Uri u){data=u;return this;}
  public Intent putExtra(String k,String v){extras.put(k,v);return this;} public Intent putExtra(String k,int v){extras.put(k,v);return this;}
  public Intent addFlags(int f){return this;}
  public String getStringExtra(String k){Object v=extras.get(k); return v instanceof String?(String)v:null;}
  public int getIntExtra(String k,int d){Object v=extras.get(k); return v instanceof Integer?(Integer)v:d;}
  public void removeExtra(String k){extras.remove(k);}
}