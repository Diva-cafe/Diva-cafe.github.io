#!/usr/bin/env bash
# DIVA CAFE: بيتشغل على GitHub. MODE=bundle (تحديث) أو MODE=apk (تطبيق)
set -euo pipefail
ROOT="$PWD"; VER="${GITHUB_RUN_NUMBER:?}"; OUT="$ROOT/out"
APP_ID="io.github.diva_cafe.game"

make_www() {
  local D="$1"; mkdir -p "$D"
  cp index.html account.js native.js firebase-config.js privacy.html *.png story.jpg "$D"/
  echo "{\"version\":$VER}" > "$D/app-version.json"
  # الخطوط جوه التطبيق عشان تشتغل من غير نت
  python3 - "$D" <<'PY' || echo "::warning::fonts not embedded"
import re,sys,urllib.request
w=sys.argv[1]; p=w+'/index.html'; s=open(p,encoding='utf-8').read()
url=re.search(r'https://fonts\.googleapis\.com/css2\?[^"]+',s).group(0)
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'}),timeout=30).read()
css=get(url.replace('&amp;','&')).decode()
for i,u in enumerate(dict.fromkeys(re.findall(r'url\((https://[^)]+)\)',css))):
    open(f'{w}/font{i}.woff2','wb').write(get(u)); css=css.replace(u,f'font{i}.woff2')
open(w+'/fonts.css','w').write(css)
open(p,'w',encoding='utf-8').write(s.replace(url,'fonts.css'))
PY
}

mkdir -p "$OUT"
W="$(mktemp -d)"
if [ "${MODE:?}" = bundle ]; then
  make_www "$W"
  (cd "$W" && zip -qr "$OUT/bundle.zip" .)
  # الإضافة بترفض أي تحديث من غير بصمة SHA-256
  SUM="$(sha256sum "$OUT/bundle.zip" | cut -d' ' -f1)"
  echo "{\"version\":$VER,\"checksum\":\"$SUM\"}" > "$OUT/version.json"
  exit 0
fi

[ -f google-services.json ] || { echo "::error::google-services.json مش موجود في الريبو"; exit 1; }
grep -q "\"$APP_ID\"" google-services.json || { echo "::error::google-services.json مش بتاع $APP_ID"; exit 1; }
grep -q '"client_type": *1' google-services.json || { echo "::error::google-services.json مفيهوش SHA-1. ضيف البصمة في Firebase ونزّل الملف من جديد"; exit 1; }
[ -n "${KEYSTORE_BASE64:-}" ] && [ -n "${KEYSTORE_PASSWORD:-}" ] || { echo "::error::أسرار التوقيع KEYSTORE_BASE64 و KEYSTORE_PASSWORD مش متضافة"; exit 1; }

make_www "$W/www"; cd "$W"
echo '{"name":"diva-cafe","version":"1.0.0","private":true}' > package.json
npm install --legacy-peer-deps @capacitor/core@8 @capacitor/android@8 @capacitor/cli@8 \
  @capgo/capacitor-updater@8 @capacitor-firebase/authentication@8 firebase
cat > capacitor.config.json <<JSON
{
  "appId": "$APP_ID",
  "appName": "DIVA CAFE",
  "webDir": "www",
  "backgroundColor": "#0b0d17",
  "plugins": {
    "CapacitorUpdater": { "autoUpdate": false, "statsUrl": "", "resetWhenUpdate": true, "appReadyTimeout": 20000 },
    "FirebaseAuthentication": { "skipNativeAuth": true, "providers": ["google.com"] }
  }
}
JSON
npx cap add android
sed -i 's/^ext {/ext {\n    rgcfaIncludeGoogle = true/' android/variables.gradle
cp "$ROOT/google-services.json" android/app/
npx cap sync android

M=android/app/src/main
sed -i "s/versionCode 1$/versionCode $VER/; s/versionName \"1.0\"/versionName \"1.$VER\"/" android/app/build.gradle
sed -i 's/android:name=".MainActivity"/android:name=".MainActivity"\n            android:screenOrientation="sensorLandscape"/' $M/AndroidManifest.xml
cat > $M/java/io/github/diva_cafe/game/MainActivity.java <<'JAVA'
package io.github.diva_cafe.game;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/* شاشة كاملة من غير شرايط */
public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle b) { super.onCreate(b); getBridge().getWebView().getSettings().setTextZoom(100); full(); }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) full(); }
    private void full() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
JAVA

# الأيقونة
command -v convert >/dev/null || sudo apt-get install -y imagemagick
rm -f android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml
for d in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  for n in ic_launcher ic_launcher_round; do
    convert "$ROOT/diva-icon-512.png" -resize ${d#*:}x${d#*:} $M/res/mipmap-${d%:*}/$n.png
  done
done

(cd android && chmod +x gradlew && ./gradlew --no-daemon assembleRelease)

BT="$(ls -d "${ANDROID_HOME:?}"/build-tools/* | sort -V | tail -1)"
echo "$KEYSTORE_BASE64" | base64 -d > "$W/diva.p12"
"$BT/zipalign" -f 4 android/app/build/outputs/apk/release/app-release-unsigned.apk "$W/aligned.apk"
"$BT/apksigner" sign --ks "$W/diva.p12" --ks-key-alias diva --ks-pass env:KEYSTORE_PASSWORD --key-pass env:KEYSTORE_PASSWORD --out "$OUT/diva-cafe.apk" "$W/aligned.apk"
