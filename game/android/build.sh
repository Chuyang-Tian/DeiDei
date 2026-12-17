#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export PATH="$sdk/build-tools/35.0.0:$PATH"
jar="$sdk/platforms/android-34/android.jar"
bash prepare.sh
mkdir -p out
tmp=$(mktemp -d out/build.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/classes"
javac --release 8 -cp "$jar" -d "$tmp/classes" Main.java
d8 --min-api 28 --lib "$jar" --output "$tmp" "$tmp"/classes/cn/deidei/offline/*.class
aapt2 compile --dir res -o "$tmp/res.zip"
aapt2 link -I "$jar" --manifest AndroidManifest.xml -A web -o "$tmp/base.apk" "$tmp/res.zip"
(cd "$tmp"; zip -q base.apk classes.dex)
zipalign -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
# Local development builds only. Retain the key to support in-place updates.
if [ ! -f out/test.jks ]; then
    keytool -genkeypair -keystore out/test.jks -storepass android -keypass android \
        -alias test -keyalg RSA -validity 5000 -dname CN=AndroidDebug
fi
apksigner sign --ks out/test.jks --ks-pass pass:android --v4-signing-enabled false \
    --out "$tmp/DeiDei.apk" "$tmp/aligned.apk"
apksigner verify --verbose "$tmp/DeiDei.apk"
zipalign -c 4 "$tmp/DeiDei.apk"
aapt dump permissions "$tmp/DeiDei.apk"
mv "$tmp/DeiDei.apk" out/DeiDei.apk
