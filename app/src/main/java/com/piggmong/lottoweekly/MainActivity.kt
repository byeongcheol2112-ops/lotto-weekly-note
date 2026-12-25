package com.piggmong.lottoweekly

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import java.io.File

/**
 * 로또 주간노트 — WebView 래퍼(오프라인 자산: assets/www).
 * 웹 프로토타입(work/lotto-plus-app)을 그대로 담고, 원스토어 구독 결제만 OneStoreBillingBridge 로 연결한다.
 */
class MainActivity : ComponentActivity(), OneStoreBillingBridge.Host {

    private lateinit var webView: WebView
    private lateinit var bridge: OneStoreBillingBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Android 15(targetSdk 35) 엣지투엣지 대응 — 상태바/내비게이션바는 투명 + 어두운 아이콘(라이트 UI)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        val root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#dfe6f1")) }
        webView = WebView(this)
        root.addView(
            webView,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        )
        setContentView(root)

        // 웹뷰 안쪽으로 상태바·내비게이션바·디스플레이 컷아웃·IME 인셋만큼 여백을 준다.
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }

        WebView.setWebContentsDebuggingEnabled((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // localStorage (저장한 번호·알림·구독 캐시)
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = true
            textZoom = 100
            cacheMode = WebSettings.LOAD_DEFAULT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                @Suppress("DEPRECATION")
                forceDark = WebSettings.FORCE_DARK_OFF // 다크모드 강제 반전 방지
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                setAlgorithmicDarkeningAllowed(false)
            }
        }
        webView.isVerticalScrollBarEnabled = false
        webView.overScrollMode = WebView.OVER_SCROLL_NEVER

        // assets/www 를 https://appassets.androidplatform.net/assets/www/ 로 안전하게 서빙
        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_DOMAIN)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.host == APP_DOMAIN) return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    true
                } catch (e: Exception) {
                    true
                }
            }
        }

        bridge = OneStoreBillingBridge(this, webView, this)
        webView.addJavascriptInterface(bridge, "OneStoreBridge")

        webView.loadUrl("https://$APP_DOMAIN/assets/www/index.html")
        bridge.start()

        // 하드웨어 뒤로가기: 페이월 닫기 → '로또 추천' 탭으로 → 앱 종료
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){try{return (window.LPNBack && window.LPNBack()) || 'root';}catch(e){return 'root';}})()"
                ) { raw ->
                    val r = raw?.trim()?.trim('"')
                    if (r == "closed" || r == "tab" || r == "handled") return@evaluateJavascript
                    if (webView.canGoBack()) webView.goBack() else finish()
                }
            }
        })
    }

    override fun onResume() {
        super.onResume()
        if (::bridge.isInitialized) bridge.onResume()
    }

    override fun onDestroy() {
        if (::bridge.isInitialized) bridge.destroy()
        super.onDestroy()
    }

    /** .ics 캘린더 파일을 캐시 폴더에 쓰고 캘린더 앱으로 열어 준다. */
    override fun saveCalendarIcs(fileName: String, content: String) {
        runOnUiThread {
            try {
                val dir = File(cacheDir, "ics").apply { mkdirs() }
                val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                val file = File(dir, safeName)
                file.writeText(content, Charsets.UTF_8)
                val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
                val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "text/calendar")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(Intent.createChooser(viewIntent, "캘린더 앱으로 일정 추가"))
            } catch (e: ActivityNotFoundException) {
                Toast.makeText(this, "캘린더 앱을 찾지 못했어요. 캘린더 앱을 설치한 뒤 다시 시도해 주세요.", Toast.LENGTH_LONG).show()
            } catch (e: Exception) {
                Toast.makeText(this, "캘린더 파일을 만들지 못했어요.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    companion object {
        private const val APP_DOMAIN = "appassets.androidplatform.net"
    }
}
