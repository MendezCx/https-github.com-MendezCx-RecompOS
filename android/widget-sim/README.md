# Widget simulation (no Android SDK needed)

`scripts/test-widget-sim.sh` compiles the REAL widget glue (plugin, stores, receiver, renderer, providers) against small
functional fakes of the Android and Capacitor APIs in `src/`, then drives it end to end: add widgets, publish a snapshot,
tap quick-log buttons with the app "closed", drain / acknowledge / undo / restore, privacy, hostile input, deep links.

It proves the glue's LOGIC. It cannot prove Android behaves like the fakes: only a real phone can. The fakes are not part
of the app and are never packaged into the APK.
