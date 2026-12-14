#!/usr/bin/env bash
# Compiles the Android-free widget core with a plain JDK and runs its tests.
# No Gradle, no Android SDK, no JUnit, no new dependencies. Java 17 language level (matches the CI runner).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

# CI (setup-java) has a full javac: strict mode, Java 17 API surface, warnings are errors.
# Some minimal JDKs only ship the compiler as a module without --release data; fall back to
# -source/-target 17 there (same language level, but the API surface is the local JDK's).

# The core ships inside an app with minSdk 22. These APIs need a higher Android level (or Java desugaring we do not enable),
# so they must not appear in the core even though a desktop JDK would happily compile them.
if grep -rnE 'java\.time|\.stream\(|Optional|floorMod|getOrDefault|removeIf|String\.join|computeIfAbsent|\.forEach\(|java\.util\.function|List\.of|Set\.of|Map\.of|\.repeat\(|isBlank|\.strip\(|\bvar\b' android/app/src/main/java/com/recompos/tracker/widget/core/; then
  echo "FAIL: widget core uses an API that is not available on Android 5.1 (minSdk 22)" >&2
  exit 1
fi

SRC=(android/app/src/main/java/com/recompos/tracker/widget/core/*.java android/widget-core-tests/WidgetCoreTests.java)
if command -v javac >/dev/null 2>&1; then
  javac --release 17 -Xlint:all -Werror -d "$OUT" "${SRC[@]}"
else
  echo "note: no javac binary, using the jdk.compiler module (-source 17, no --release check)" >&2
  java -m jdk.compiler/com.sun.tools.javac.Main -source 17 -target 17 -Xlint:all,-options -d "$OUT" "${SRC[@]}"
fi
java -cp "$OUT" WidgetCoreTests
