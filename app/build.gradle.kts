plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 서명 정보는 저장소에 커밋하지 않고 GitHub Actions Secret(ANDROID_SIGNING)에서
// 워크플로가 환경변수로만 넘겨준다. 로컬에서 서명 빌드할 때도 같은 환경변수를 쓰면 된다.
val keystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")
val keystorePassword: String? = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val signingKeyAlias: String = System.getenv("ANDROID_KEY_ALIAS") ?: "lotto-weekly"
val signingKeyPassword: String? = System.getenv("ANDROID_KEY_PASSWORD") ?: keystorePassword
val hasReleaseKeystore: Boolean = !keystorePath.isNullOrBlank()

android {
    namespace = "com.piggmong.lottoweekly"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.piggmong.lottoweekly"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        create("release") {
            if (hasReleaseKeystore) {
                storeFile = file(keystorePath!!)
                storePassword = keystorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    // 원스토어 인앱결제 SDK V21 (API V7) — 2026-04-01부터 Maven Central 배포.
    // 최신 버전: 21.04.00 (Maven Central maven-metadata.xml, 2026-03-30 게시). sdk-auth 1.2.2를 함께 가져온다.
    implementation("com.onestorecorp.sdk:sdk-iap:21.04.00")
}
