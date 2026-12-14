package org.json;
import java.util.*;
public class JSONArray { public final List<Object> list = new ArrayList<>();
  public int length(){return list.size();}
  public JSONObject getJSONObject(int i) throws JSONException { Object v=list.get(i); if(v instanceof JSONObject) return (JSONObject)v; throw new JSONException("not object"); }
  public String getString(int i) throws JSONException { Object v=list.get(i); if(v instanceof String) return (String)v; throw new JSONException("not string"); }
  public int getInt(int i) throws JSONException { Object v=list.get(i); if(v instanceof Number) return ((Number)v).intValue(); throw new JSONException("not number"); }
  public String optString(int i,String d){ if(i<0||i>=list.size()) return d; Object v=list.get(i); return v==null?d:String.valueOf(v); }
  public JSONArray put(Object o){list.add(o);return this;}
  public String toString(){return list.toString();} }