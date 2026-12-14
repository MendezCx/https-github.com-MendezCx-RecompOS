package android.hardware;
import java.util.*;
public class SensorManager { public static final int SENSOR_DELAY_NORMAL = 3;
  public static boolean present = true, silent = false, rejectRegister = false; public static long cumulative = 0; public static int registers = 0, unregisters = 0;
  public static final List<SensorEventListener> waiting = new ArrayList<>();
  public Sensor getDefaultSensor(int type){ return present && type == Sensor.TYPE_STEP_COUNTER ? new Sensor(type) : null; }
  public boolean registerListener(SensorEventListener l, Sensor s, int rate){ registers++; if (rejectRegister) return false; if (silent) { waiting.add(l); return true; }
    SensorEvent e = new SensorEvent(); e.values[0] = cumulative; l.onSensorChanged(e); return true; }
  public void unregisterListener(SensorEventListener l){ unregisters++; waiting.remove(l); } }