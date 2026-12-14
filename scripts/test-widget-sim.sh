#!/usr/bin/env bash
# Runs the real widget glue against functional fakes of Android. Needs only a JDK and python3.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
GEN="$(mktemp -d)"
trap 'rm -rf "$OUT" "$GEN"' EXIT

python3 android/widget-sim/gen_r.py android/app/src/main/res "$GEN/com/recompos/tracker/R.java"

SRC=$(find android/widget-sim/src -name '*.java'; find android/app/src/main/java -name '*.java'; echo "$GEN/com/recompos/tracker/R.java"; echo "$GEN/com/recompos/tracker/LayoutIds.java")
if command -v javac >/dev/null 2>&1; then
  # shellcheck disable=SC2086
  javac --release 17 -nowarn -d "$OUT" $SRC
else
  echo "note: no javac binary, using the jdk.compiler module" >&2
  # shellcheck disable=SC2086
  java -m jdk.compiler/com.sun.tools.javac.Main -source 17 -target 17 -Xlint:-options -d "$OUT" $SRC
fi
java -cp "$OUT" com.recompos.tracker.widget.E2E
