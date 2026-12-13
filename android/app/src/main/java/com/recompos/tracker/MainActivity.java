package com.recompos.tracker;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.recompos.tracker.widget.WidgetBridgePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugins must be registered BEFORE super.onCreate (Capacitor custom-plugin docs).
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
