package android.content;
public interface SharedPreferences {
  boolean contains(String k); int getInt(String k,int d); String getString(String k,String d); long getLong(String k,long d); boolean getBoolean(String k,boolean d);
  Editor edit();
  interface Editor { Editor clear(); Editor putInt(String k,int v); Editor putString(String k,String v); Editor putLong(String k,long v); Editor putBoolean(String k,boolean v); boolean commit(); void apply(); }
}