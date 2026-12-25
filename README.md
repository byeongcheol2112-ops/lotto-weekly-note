# 로또 주간노트 — Android (원스토어 정식 출시용)

동행복권 공식 회차 결과(로또 6/45 최근 50회 · 연금복권 720+ 최근 20회)를 내장해
**로또 6/45 · 연금복권 720+ 주간 번호 추천, 구매 타이밍·알림(캘린더 .ics), 번호 통계**를 제공하는
비게임 Android 앱입니다. 웹 프로토타입(`lotto-plus-app`)을 그대로 `WebView`에 담고,
정기 구독 결제만 **원스토어 인앱결제 SDK V21(API V7) 구독형 상품**으로 연결합니다.

> 통계·오락 참고용이며 당첨을 보장하지 않습니다. 모든 조합의 1등 확률은 8,145,060분의 1로 같습니다.
> 복권은 만 19세 이상만 구매할 수 있습니다. 이 앱은 복권 구매를 대행하지 않습니다.

## 기본 정보

| 항목 | 값 |
| --- | --- |
| 앱 이름 | 로또 주간노트 |
| 패키지명 | `com.piggmong.lottoweekly` |
| versionCode / versionName | `1` / `1.0.0` |
| minSdk / targetSdk / compileSdk | `24` / `35` / `35` |
| 언어·도구 | Kotlin 2.0.21 · AGP 8.7.3 · Gradle 8.9 · JDK 17 |
| 앱 형태 | WebView 래퍼(오프라인 자산 `app/src/main/assets/www`) + 원스토어 IAP SDK V21 |
| 원스토어 SDK | `com.onestorecorp.sdk:sdk-iap:21.04.00` (Maven Central, 2026-04-01 이관 · 최신 21.04.00) |

## 원스토어 구독형 상품 ID 6종

| 상품 ID | 플랜 | 주기 | 가격 |
| --- | --- | --- | --- |
| `lotto_lite_monthly` | 라이트 (로또 5게임 / 연금 1조합) | 월 | 1,900원 |
| `lotto_lite_annual` | 라이트 | 연 | 14,900원 |
| `lotto_standard_monthly` | 스탠다드 (10게임 / 2조합 / 심층 통계·필터) | 월 | 2,900원 |
| `lotto_standard_annual` | 스탠다드 | 연 | 19,900원 |
| `lotto_pro_monthly` | 프로 (20게임 / 5조합) | 월 | 4,900원 |
| `lotto_pro_annual` | 프로 | 연 | 34,900원 |

원스토어 콘솔 > 인앱 상품 관리에서 위 ID 그대로 **구독형 상품**으로 등록합니다(구독 수수료 10%).
최초 결제는 SDK가 `acknowledgeAsync()`로 구매 확인을 처리하며, 앱 실행·복귀 시
`queryPurchasesAsync(ProductType.SUBS)`로 구독 상태를 확인합니다.

## 동작 구조

- `MainActivity.kt` — 엣지투엣지 인셋 처리, WebView 설정(라이트 전용 · 다크 강제 반전 방지),
  `WebViewAssetLoader`로 `assets/www` 서빙(`https://appassets.androidplatform.net/assets/www/index.html`),
  하드웨어 뒤로가기(`window.LPNBack`: 페이월 닫기 → 첫 탭 → 종료),
  캘린더(.ics) 파일을 `FileProvider`로 캘린더 앱에 전달.
- `OneStoreBillingBridge.kt` — JS `window.OneStoreBridge` 브리지
  - JS → 네이티브: `isAvailable()`, `getProductIds()`, `refreshPurchases()`,
    `purchaseSubscription(productId)`, `openSubscriptionManagement()`, `saveIcs(fileName, content)`
  - 네이티브 → JS: `window.onOneStoreReady(...)`, `window.onOneStorePurchasesUpdated(...)`,
    `window.onOneStorePurchaseResult(...)`
  - `RESULT_NEED_LOGIN` → `GaaSignInClient.launchSignInFlow`, `RESULT_NEED_UPDATE` → `launchUpdateOrInstallFlow`,
    `RESULT_ITEM_UNAVAILABLE` 등 오류는 `error` 이름으로 JS에 전달.
- `assets/www/app.js` — `window.OneStoreBridge`가 있으면 **원스토어 결제** 모드(구독 확인·구매·구독 관리),
  없으면(일반 브라우저) 기존 **데모 플랜 전환** 모드 그대로.
- `AndroidManifest.xml` — 원스토어 SDK 공식 샘플의 필수 `<queries>`
  (`com.onestore.ipc.iap.IapService.ACTION`, `onestore` 스킴) 포함. 배포판에는 `onestore:dev_option`을 넣지 않습니다.

## 빌드 (GitHub Actions)

`.github/workflows/build-apk.yml` 이 `main` 브랜치 push(또는 Actions 탭의 Run workflow) 때 실행됩니다.

1. JDK 17 · Android SDK(platform 35, build-tools 35.0.0) · Gradle 8.9 준비
2. Repository secret **`ANDROID_SIGNING`** 을 디코드해 서명 키스토어 생성(러너 임시 폴더, 로그·커밋에 남지 않음)
3. `gradle assembleRelease` → `lotto-weekly-note-v1.0.0.apk`
4. SHA-256 · `apksigner verify` 결과 출력 → **Actions Artifact** `lotto-weekly-note-release-apk` 업로드

### 서명 시크릿 (`ANDROID_SIGNING`) 형식

저장소 **Settings > Secrets and variables > Actions > New repository secret** 에 이름 `ANDROID_SIGNING` 으로
아래 3줄을 한 덩어리로 저장합니다(값은 저장소에 커밋하지 않습니다).

```
B64:<release.p12 키스토어 파일의 base64 한 줄>
PASS:<키스토어 · 키 비밀번호>
ALIAS:lotto-weekly
```

`app/build.gradle.kts` 는 워크플로가 환경변수로 넘긴
`ANDROID_KEYSTORE_PATH` · `ANDROID_KEYSTORE_PASSWORD` · `ANDROID_KEY_ALIAS` · `ANDROID_KEY_PASSWORD` 로만 서명합니다.
로컬에서 서명 빌드할 때도 같은 환경변수를 지정하면 됩니다(키스토어 파일은 `.gitignore` 처리됨).

> ⚠️ 업데이트도 같은 키로 서명해야 하므로 키스토어(`release.p12`)와 비밀번호를 잃어버리면 앱을 다시 올릴 수 없습니다.
> 키스토어 원본은 공개 저장소 밖(작업실 `keystore/` 폴더)에만 보관합니다.

## 로컬 검증 스크립트 (`tools/`)

- `qa_native_bridge.py` — Playwright로 웹(데모) 모드와 `OneStoreBridge` 모의(네이티브) 모드 40개 항목 검수
- `capture_store_screens.py` — 원스토어 스토어 스크린샷용 화면 캡처(네이티브 모의 모드)
- `make_assets.py` — 앱 런처 아이콘(적응형 포함) + 원스토어 이미지 세트 생성
- `make_keystore.sh` — 릴리스 키스토어(PKCS12) 생성(로컬 전용)

## 디렉터리

```
.
├─ .github/workflows/build-apk.yml
├─ settings.gradle.kts · build.gradle.kts · gradle.properties
└─ app/
   ├─ build.gradle.kts · proguard-rules.pro
   └─ src/main/
      ├─ AndroidManifest.xml
      ├─ java/com/piggmong/lottoweekly/{MainActivity.kt, OneStoreBillingBridge.kt}
      ├─ assets/www/{index.html, styles.css, app.js, manifest.json, icon-*.png, data/lotto_data.js}
      └─ res/{values, xml, drawable, mipmap-*}
```
