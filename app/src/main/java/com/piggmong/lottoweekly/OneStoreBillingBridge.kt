package com.piggmong.lottoweekly

import android.app.Activity
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.gaa.sdk.auth.GaaSignInClient
import com.gaa.sdk.iap.AcknowledgeListener
import com.gaa.sdk.iap.AcknowledgeParams
import com.gaa.sdk.iap.IapResult
import com.gaa.sdk.iap.IapResultListener
import com.gaa.sdk.iap.ProductDetail
import com.gaa.sdk.iap.ProductDetailsListener
import com.gaa.sdk.iap.ProductDetailsParams
import com.gaa.sdk.iap.PurchaseClient
import com.gaa.sdk.iap.PurchaseClientStateListener
import com.gaa.sdk.iap.PurchaseData
import com.gaa.sdk.iap.PurchaseFlowParams
import com.gaa.sdk.iap.PurchasesUpdatedListener
import com.gaa.sdk.iap.QueryPurchasesListener
import com.gaa.sdk.iap.SubscriptionParams
import org.json.JSONArray
import org.json.JSONObject

/**
 * 원스토어 인앱결제 SDK V21(API V7) 구독형 상품 브리지.
 *
 * JS(window.OneStoreBridge)에서 호출하는 함수:
 *  - isAvailable(), getProductIds(), refreshPurchases(), purchaseSubscription(productId),
 *    openSubscriptionManagement(), saveIcs(fileName, content)
 *
 * 네이티브 → JS 콜백:
 *  - window.onOneStoreReady({ok, responseCode, error, message})
 *  - window.onOneStorePurchasesUpdated({ok, responseCode, message, purchases:[{productId, purchaseToken,
 *      purchaseTime, purchaseState, recurringState, acknowledged, expiryTimeMillis, autoRenewing, ...}]})
 *  - window.onOneStorePurchaseResult({ok, responseCode, error, message, purchase:{...}})
 *
 * 구독 상태 판정(공식 문서 「08. 정기 결제 적용하기」):
 *  - recurringState 0 = 구독중(유예 포함, queryPurchasesAsync에 반환) → 이용 가능
 *  - recurringState 1 = 해지 예약 → expiryTimeMillis(이용 기한)까지는 이용 가능
 *  - 보류·일시중지·만료는 queryPurchasesAsync에 반환되지 않는다.
 *  - 구독 상품도 최초 결제는 구매 확인(acknowledge)이 필요하며 3일 이내에 하지 않으면 환불된다.
 */
class OneStoreBillingBridge(
    private val activity: Activity,
    private val webView: WebView,
    private val host: Host
) : PurchasesUpdatedListener {

    interface Host {
        fun saveCalendarIcs(fileName: String, content: String)
    }

    companion object {
        private const val TAG = "OneStoreBilling"

        /** 원스토어 콘솔에 등록할 구독형 상품 ID 6종 (월·연 × 라이트·스탠다드·프로). */
        val PRODUCT_IDS = listOf(
            "lotto_lite_monthly", "lotto_lite_annual",
            "lotto_standard_monthly", "lotto_standard_annual",
            "lotto_pro_monthly", "lotto_pro_annual"
        )
    }

    private val main = Handler(Looper.getMainLooper())
    private var purchaseClient: PurchaseClient? = null
    private var signInClient: GaaSignInClient? = null
    private val productDetails = HashMap<String, ProductDetail>()
    private val purchases = ArrayList<PurchaseData>()
    private val afterConnect = ArrayList<() -> Unit>()
    private var connecting = false
    private var connected = false
    private var pendingRefresh = false
    private var destroyed = false

    // ───────────────────────── 연결 ─────────────────────────
    fun start() {
        main.post {
            if (destroyed) return@post
            purchaseClient = PurchaseClient.newBuilder(activity)
                .setListener(this)
                .build()
            signInClient = GaaSignInClient.getClient(activity)
            connect()
        }
    }

    fun onResume() {
        main.post {
            if (destroyed) return@post
            if (connected) queryPurchases() else connect()
        }
    }

    fun destroy() {
        main.post {
            destroyed = true
            try {
                purchaseClient?.endConnection()
            } catch (e: Throwable) {
            }
            purchaseClient = null
        }
    }

    private fun connect(after: (() -> Unit)? = null) {
        if (destroyed) return
        val client = purchaseClient ?: return
        if (after != null) afterConnect.add(after)
        if (connected) {
            flushAfterConnect()
            return
        }
        if (connecting) return
        connecting = true
        client.startConnection(object : PurchaseClientStateListener {
            override fun onSetupFinished(iapResult: IapResult) {
                connecting = false
                if (iapResult.isSuccess) {
                    connected = true
                    queryProductDetails()
                    queryPurchases()
                    notifyJs("if(window.onOneStoreReady){window.onOneStoreReady({ok:true});}")
                    flushAfterConnect()
                    if (pendingRefresh) {
                        pendingRefresh = false
                        queryPurchases()
                    }
                } else {
                    handleConnectFailure(iapResult)
                }
            }

            override fun onServiceDisconnected() {
                connecting = false
                connected = false
            }
        })
    }

    private fun flushAfterConnect() {
        if (afterConnect.isEmpty()) return
        val queued = ArrayList(afterConnect)
        afterConnect.clear()
        queued.forEach { it() }
    }

    private fun handleConnectFailure(iapResult: IapResult) {
        val name = errorName(iapResult.responseCode)
        Log.w(TAG, "connect failed: ${iapResult.responseCode}($name) ${iapResult.message}")
        if (name == "RESULT_NEED_UPDATE") {
            purchaseClient?.launchUpdateOrInstallFlow(activity, IapResultListener { r ->
                if (r.isSuccess) connect() else notifyReadyError(r)
            })
        } else {
            notifyReadyError(iapResult)
        }
    }

    private fun notifyReadyError(iapResult: IapResult) {
        val payload = JSONObject()
            .put("ok", false)
            .put("responseCode", iapResult.responseCode)
            .put("error", errorName(iapResult.responseCode))
            .put("message", iapResult.message ?: "")
        notifyJs("if(window.onOneStoreReady){window.onOneStoreReady($payload);}")
    }

    // ───────────────────── 상품 상세·구매 내역 ─────────────────────
    private fun queryProductDetails(onDone: (() -> Unit)? = null) {
        val client = purchaseClient ?: return
        val params = ProductDetailsParams.newBuilder()
            .setProductIdList(PRODUCT_IDS)
            .setProductType(PurchaseClient.ProductType.SUBS)
            .build()
        client.queryProductDetailsAsync(params, ProductDetailsListener { iapResult, list ->
            if (iapResult.isSuccess && list != null) {
                list.forEach { detail ->
                    val id = detail.productId
                    if (id != null) productDetails[id] = detail
                }
            } else {
                Log.w(TAG, "queryProductDetails failed: ${iapResult.responseCode} ${iapResult.message}")
            }
            onDone?.invoke()
        })
    }

    private fun queryPurchases() {
        val client = purchaseClient ?: return
        if (!connected) {
            pendingRefresh = true
            connect()
            return
        }
        client.queryPurchasesAsync(PurchaseClient.ProductType.SUBS, QueryPurchasesListener { iapResult, list ->
            if (iapResult.isSuccess) {
                purchases.clear()
                if (list != null) purchases.addAll(list)
                sendPurchases()
            } else {
                Log.w(TAG, "queryPurchases failed: ${iapResult.responseCode} ${iapResult.message}")
                val payload = JSONObject()
                    .put("ok", false)
                    .put("responseCode", iapResult.responseCode)
                    .put("error", errorName(iapResult.responseCode))
                    .put("message", iapResult.message ?: "")
                    .put("purchases", JSONArray())
                notifyJs("if(window.onOneStorePurchasesUpdated){window.onOneStorePurchasesUpdated($payload);}")
            }
        })
    }

    private fun sendPurchases() {
        val arr = JSONArray()
        purchases.forEach { arr.put(purchaseToJson(it)) }
        val payload = JSONObject()
            .put("ok", true)
            .put("responseCode", PurchaseClient.ResponseCode.RESULT_OK)
            .put("message", "ok")
            .put("purchases", arr)
        notifyJs("if(window.onOneStorePurchasesUpdated){window.onOneStorePurchasesUpdated($payload);}")
    }

    // ───────────────────────── 구매 ─────────────────────────
    @JavascriptInterface
    fun purchaseSubscription(productId: String?) {
        main.post {
            if (destroyed || productId == null) return@post
            if (!PRODUCT_IDS.contains(productId)) {
                sendPurchaseResult(false, -1, "RESULT_DEVELOPER_ERROR", "등록되지 않은 상품이에요")
                return@post
            }
            if (connected) purchaseFromDetails(productId) else connect { purchaseFromDetails(productId) }
        }
    }

    private fun purchaseFromDetails(productId: String) {
        val detail = productDetails[productId]
        if (detail != null) {
            launchPurchaseFlow(detail)
            return
        }
        queryProductDetails {
            val loaded = productDetails[productId]
            if (loaded != null) launchPurchaseFlow(loaded)
            else sendPurchaseResult(false, -1, "RESULT_ITEM_UNAVAILABLE", "상품 정보를 불러오지 못했어요")
        }
    }

    private fun launchPurchaseFlow(detail: ProductDetail) {
        val client = purchaseClient ?: return
        val params = PurchaseFlowParams.newBuilder()
            .setProductId(detail.productId)
            .setProductType(detail.type)
            .build()
        val result: IapResult? = client.launchPurchaseFlow(activity, params)
        if (result != null && !result.isSuccess) {
            sendPurchaseResult(false, result.responseCode, errorName(result.responseCode), result.message ?: "")
        } else if (result == null) {
            sendPurchaseResult(false, -1, "RESULT_ERROR", "결제 화면을 열지 못했어요")
        }
    }

    override fun onPurchasesUpdated(iapResult: IapResult, purchaseData: List<PurchaseData>?) {
        if (iapResult.isSuccess) {
            val list = purchaseData ?: emptyList()
            list.forEach { p -> if (!p.isAcknowledged) acknowledge(p) }
            val arr = JSONArray()
            list.forEach { arr.put(purchaseToJson(it)) }
            val payload = JSONObject()
                .put("ok", true)
                .put("responseCode", iapResult.responseCode)
                .put("message", iapResult.message ?: "")
                .put("purchase", arr.optJSONObject(0) ?: JSONObject())
            notifyJs("if(window.onOneStorePurchaseResult){window.onOneStorePurchaseResult($payload);}")
            queryPurchases()
        } else {
            sendPurchaseResult(false, iapResult.responseCode, errorName(iapResult.responseCode), iapResult.message ?: "")
        }
    }

    private fun acknowledge(purchase: PurchaseData) {
        val client = purchaseClient ?: return
        val params = AcknowledgeParams.newBuilder().setPurchaseData(purchase).build()
        client.acknowledgeAsync(params, AcknowledgeListener { iapResult, _ ->
            if (!iapResult.isSuccess) {
                Log.w(TAG, "acknowledge failed: ${iapResult.responseCode} ${iapResult.message}")
            } else {
                queryPurchases()
            }
        })
    }

    private fun sendPurchaseResult(ok: Boolean, responseCode: Int, error: String, message: String) {
        val payload = JSONObject()
            .put("ok", ok)
            .put("responseCode", responseCode)
            .put("error", error)
            .put("message", message)
        notifyJs("if(window.onOneStorePurchaseResult){window.onOneStorePurchaseResult($payload);}")
        if (!ok && error == "RESULT_NEED_LOGIN") {
            // 원스토어 로그인이 필요하면 로그인 화면을 열고, 끝나면 다시 구독 상태를 조회한다.
            try {
                signInClient?.launchSignInFlow(activity) { result ->
                    if (result.isSuccessful) {
                        queryProductDetails()
                        queryPurchases()
                    }
                }
            } catch (e: Throwable) {
                Log.w(TAG, "sign-in flow failed: ${e.message}")
            }
        }
        if (!ok && error == "RESULT_NEED_UPDATE") {
            purchaseClient?.launchUpdateOrInstallFlow(activity, IapResultListener { r ->
                if (r.isSuccess) {
                    connected = false
                    connect()
                }
            })
        }
    }

    // ─────────────────── JS 에서 부르는 나머지 함수 ───────────────────
    @JavascriptInterface
    fun isAvailable(): Boolean = true

    @JavascriptInterface
    fun getProductIds(): String = JSONArray(PRODUCT_IDS).toString()

    @JavascriptInterface
    fun refreshPurchases() {
        main.post {
            if (destroyed) return@post
            queryPurchases()
        }
    }

    @JavascriptInterface
    fun openSubscriptionManagement() {
        main.post {
            val client = purchaseClient ?: return@post
            if (!connected) {
                connect()
                return@post
            }
            val current = purchases.firstOrNull()
            val params = if (current != null) {
                SubscriptionParams.newBuilder().setPurchaseData(current).build()
            } else null
            client.launchManageSubscription(activity, params)
        }
    }

    @JavascriptInterface
    fun saveIcs(fileName: String?, content: String?) {
        if (fileName == null || content == null) return
        main.post { host.saveCalendarIcs(fileName, content) }
    }

    // ───────────────────────── 도우미 ─────────────────────────
    private fun notifyJs(script: String) {
        if (destroyed) return
        main.post {
            try {
                webView.evaluateJavascript(script, null)
            } catch (e: Throwable) {
                Log.w(TAG, "evaluateJavascript failed: ${e.message}")
            }
        }
    }

    private fun purchaseToJson(p: PurchaseData): JSONObject {
        val o = JSONObject()
        try { o.put("productId", p.productId ?: "") } catch (e: Throwable) { }
        try { o.put("purchaseToken", p.purchaseToken ?: "") } catch (e: Throwable) { }
        try { o.put("purchaseTime", p.purchaseTime) } catch (e: Throwable) { }
        try { o.put("purchaseState", p.purchaseState) } catch (e: Throwable) { }
        try { o.put("recurringState", p.recurringState) } catch (e: Throwable) { }
        try { o.put("acknowledged", p.isAcknowledged) } catch (e: Throwable) { }
        try { o.put("developerPayload", p.developerPayload ?: "") } catch (e: Throwable) { }
        try { o.put("orderId", p.orderId ?: "") } catch (e: Throwable) { }
        try { o.put("packageName", p.packageName ?: "") } catch (e: Throwable) { }
        val raw = try { p.originalJson } catch (e: Throwable) { null }
        if (!raw.isNullOrEmpty()) {
            try {
                val j = JSONObject(raw)
                if (j.has("expiryTimeMillis")) o.put("expiryTimeMillis", j.optLong("expiryTimeMillis", 0L))
                if (j.has("autoRenewing")) o.put("autoRenewing", j.optBoolean("autoRenewing", false))
                if (j.has("paymentState")) o.put("paymentState", j.optInt("paymentState", -1))
                if (j.has("nextPaymentTimeMillis")) o.put("nextPaymentTimeMillis", j.optLong("nextPaymentTimeMillis", 0L))
                if (j.has("startTimeMillis")) o.put("startTimeMillis", j.optLong("startTimeMillis", 0L))
                if (j.has("lastPurchaseId")) o.put("lastPurchaseId", j.optString("lastPurchaseId", ""))
            } catch (e: Throwable) {
            }
        }
        return o
    }

    private fun errorName(code: Int): String = when (code) {
        PurchaseClient.ResponseCode.RESULT_OK -> "RESULT_OK"
        PurchaseClient.ResponseCode.RESULT_USER_CANCELED -> "USER_CANCELED"
        PurchaseClient.ResponseCode.RESULT_SERVICE_UNAVAILABLE -> "RESULT_SERVICE_UNAVAILABLE"
        PurchaseClient.ResponseCode.RESULT_BILLING_UNAVAILABLE -> "RESULT_BILLING_UNAVAILABLE"
        PurchaseClient.ResponseCode.RESULT_ITEM_UNAVAILABLE -> "RESULT_ITEM_UNAVAILABLE"
        PurchaseClient.ResponseCode.RESULT_DEVELOPER_ERROR -> "RESULT_DEVELOPER_ERROR"
        PurchaseClient.ResponseCode.RESULT_ERROR -> "RESULT_ERROR"
        PurchaseClient.ResponseCode.RESULT_ITEM_ALREADY_OWNED -> "RESULT_ITEM_ALREADY_OWNED"
        PurchaseClient.ResponseCode.RESULT_ITEM_NOT_OWNED -> "RESULT_ITEM_NOT_OWNED"
        PurchaseClient.ResponseCode.RESULT_FAIL -> "RESULT_FAIL"
        PurchaseClient.ResponseCode.RESULT_NEED_LOGIN -> "RESULT_NEED_LOGIN"
        PurchaseClient.ResponseCode.RESULT_NEED_UPDATE -> "RESULT_NEED_UPDATE"
        PurchaseClient.ResponseCode.RESULT_SECURITY_ERROR -> "RESULT_SECURITY_ERROR"
        PurchaseClient.ResponseCode.RESULT_BLOCKED_APP -> "RESULT_BLOCKED_APP"
        PurchaseClient.ResponseCode.ERROR_SERVICE_TIMEOUT -> "ERROR_SERVICE_TIMEOUT"
        PurchaseClient.ResponseCode.ERROR_SERVICE_DISCONNECTED -> "ERROR_SERVICE_DISCONNECTED"
        else -> "ERROR_$code"
    }
}
