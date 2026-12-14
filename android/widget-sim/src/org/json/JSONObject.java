package org.json;
import java.util.*;
public class JSONObject {
  protected final Map<String,Object> m = new LinkedHashMap<>();
  public JSONObject(){}
  public JSONObject(String json) throws JSONException { Object v = new P(json).value(); if(!(v instanceof JSONObject)) throw new JSONException("not an object"); m.putAll(((JSONObject)v).m); }
  static class P { final String s; int i=0; P(String s){this.s=s;}
    void ws(){ while(i<s.length() && Character.isWhitespace(s.charAt(i))) i++; }
    Object value() throws JSONException { ws(); char c=s.charAt(i);
      if(c=='{'){ JSONObject o=new JSONObject(); i++; ws(); if(s.charAt(i)=='}'){i++;return o;} while(true){ ws(); String k=(String)value(); ws(); i++; Object v=value(); o.m.put(k,v); ws(); char d=s.charAt(i++); if(d=='}') return o; } }
      if(c=='['){ JSONArray a=new JSONArray(); i++; ws(); if(s.charAt(i)==']'){i++;return a;} while(true){ a.list.add(value()); ws(); char d=s.charAt(i++); if(d==']') return a; } }
      if(c=='"'){ StringBuilder b=new StringBuilder(); i++; while(s.charAt(i)!='"'){ char ch=s.charAt(i++); if(ch=='\\'){ char n=s.charAt(i++); if(n=='n') b.append('\n'); else if(n=='u'){ b.append((char)Integer.parseInt(s.substring(i,i+4),16)); i+=4; } else b.append(n);} else b.append(ch);} i++; return b.toString(); }
      if(s.startsWith("true",i)){i+=4;return true;} if(s.startsWith("false",i)){i+=5;return false;} if(s.startsWith("null",i)){i+=4;return null;}
      int j=i; while(j<s.length() && "-+.eE0123456789".indexOf(s.charAt(j))>=0) j++; String num=s.substring(i,j); i=j;
      if(num.contains(".")||num.contains("e")||num.contains("E")) return Double.valueOf(num); long l=Long.parseLong(num); return (l>=Integer.MIN_VALUE&&l<=Integer.MAX_VALUE)?(Object)Integer.valueOf((int)l):(Object)Long.valueOf(l); } }
  public boolean has(String k){return m.containsKey(k);} public boolean isNull(String k){return !m.containsKey(k)||m.get(k)==null;}
  public Object get(String k) throws JSONException { if(!m.containsKey(k)) throw new JSONException("no "+k); return m.get(k);}
  public String optString(String k,String d){Object v=m.get(k); return v==null?d:String.valueOf(v);}
  public boolean optBoolean(String k,boolean d){Object v=m.get(k); return v instanceof Boolean?(Boolean)v:d;}
  public long getLong(String k) throws JSONException { Object v=get(k); if(v instanceof Number) return ((Number)v).longValue(); throw new JSONException("not number "+k);}
  public JSONArray optJSONArray(String k){Object v=m.get(k); return v instanceof JSONArray?(JSONArray)v:null;}
  public JSONObject optJSONObject(String k){Object v=m.get(k); return v instanceof JSONObject?(JSONObject)v:null;}
  public JSONObject put(String k,Object v){m.put(k,v);return this;} public JSONObject put(String k,boolean v){m.put(k,v);return this;}
  public Object raw(String k){return m.get(k);}
  public String toString(){return m.toString();} }