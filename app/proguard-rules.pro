# 로또 주간노트 — ProGuard/R8 규칙
# v1.0.0은 isMinifyEnabled = false 로 빌드한다. 나중에 난독화를 켤 때를 대비해 둔다.

# WebView ↔ JS 브리지 (@JavascriptInterface) 는 이름이 그대로 유지돼야 한다.
-keepclassmembers class com.piggmong.lottoweekly.OneStoreBillingBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# 원스토어 IAP SDK V21 (com.gaa.sdk.*) — 리플렉션/JSON 파싱으로 콜백을 호출하므로 보존
-keep class com.gaa.sdk.** { *; }
-dontwarn com.gaa.sdk.**

# 원스토어가 주는 구매 JSON(originalJson)을 그대로 파싱하므로 JSON 관련 경고만 억제
-dontwarn org.json.**
