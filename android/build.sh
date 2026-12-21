#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PROJ="$(pwd)"
WEB="$(cd .. && pwd)"

SDK="C:/Users/deserve/AppData/Local/android-sdk"
BT="$SDK/build-tools/34.0.0"
JDK="D:/Users/deserve/Desktop/deservehyy/cqwm/jdk17"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"

JAVAC="$JDK/bin/javac"
JAVA="$JDK/bin/java"
JAR="$JDK/bin/jar"
KEYTOOL="$JDK/bin/keytool"

rm -rf build out
mkdir -p build/assets/www/vendor build/classes build/dex build/gen out

cp "$WEB/index.html" "$WEB/style.css" "$WEB/app.js" build/assets/www/
cp "$WEB/vendor/lunar.js" build/assets/www/vendor/

"$BT/aapt2.exe" compile --dir res -o build/res.zip
"$BT/aapt2.exe" link -o build/base.apk \
  -I "$ANDROID_JAR" \
  --manifest AndroidManifest.xml \
  --java build/gen \
  build/res.zip --auto-add-overlay

# aapt2 on Windows writes asset paths with backslashes; jar writes forward slashes
(cd build && "$JAR" uf base.apk assets)

find src build/gen -name '*.java' > build/sources.txt
"$JAVAC" -encoding UTF-8 -source 8 -target 8 -Xlint:-options \
  -bootclasspath "$ANDROID_JAR" -d build/classes @build/sources.txt

"$JAVA" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 29 \
  --lib "$ANDROID_JAR" --output build/dex $(find build/classes -name '*.class')

(cd build/dex && "$JAR" uf ../base.apk classes.dex)

"$BT/zipalign.exe" -f -p 4 build/base.apk build/aligned.apk

if [ ! -f debug.keystore ]; then
  "$KEYTOOL" -genkeypair -keystore debug.keystore -alias assistant \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass assistant -keypass assistant \
    -dname "CN=Personal Assistant, OU=Personal, O=Personal, L=Hangzhou, C=CN"
fi

"$JAVA" -jar "$BT/lib/apksigner.jar" sign \
  --ks debug.keystore --ks-pass pass:assistant --key-pass pass:assistant \
  --out out/assistant.apk build/aligned.apk

"$JAVA" -jar "$BT/lib/apksigner.jar" verify --print-certs out/assistant.apk > build/verify.txt 2>&1 || true
"$BT/aapt2.exe" dump badging out/assistant.apk > build/badging.txt 2>&1 || true
"$JAR" tf out/assistant.apk > build/contents.txt

echo "BUILD OK: $PROJ/out/assistant.apk"
ls -l out/assistant.apk
