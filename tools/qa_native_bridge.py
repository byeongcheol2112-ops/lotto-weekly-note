#!/usr/bin/env python3
"""로또 주간노트 Android 자산(app/src/main/assets/www) QA —
 (1) 일반 웹(브리지 없음) 모드: 기존 데모 흐름 그대로 동작하는지
 (2) 네이티브(OneStoreBridge 모의 객체 주입) 모드: 구독/구매/ICS/뒤로가기/초기화 흐름
"""
import json, os, sys, threading, http.server, socketserver, functools
from playwright.sync_api import sync_playwright

LD = "/workspace/tmp/golflibs/root/usr/lib/x86_64-linux-gnu:/workspace/.lo/sysroot/usr/lib/x86_64-linux-gnu:/workspace/.lo/root/usr/lib/x86_64-linux-gnu:/workspace/tmp/chromelibs/usr/lib/x86_64-linux-gnu"
os.environ["LD_LIBRARY_PATH"] = LD

ROOT = "/workspace/work/lotto-weekly-note-android/app/src/main/assets/www"
OUT = "/workspace/work/lotto-weekly-note-android/tools/qa_out"
CHROME = "/workspace/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"
ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
os.makedirs(OUT, exist_ok=True)

MOCK_BRIDGE = r"""
(() => {
  const calls = [];
  const listeners = {};
  window.__mockCalls = calls;
  window.OneStoreBridge = {
    isAvailable() { return true; },
    purchaseSubscription(productId) { calls.push(['purchaseSubscription', productId]); },
    refreshPurchases() { calls.push(['refreshPurchases']); },
    openSubscriptionManagement() { calls.push(['openSubscriptionManagement']); },
    saveIcs(name, text) { calls.push(['saveIcs', name, text.length]); window.__lastIcs = { name, text }; },
    getProductIds() { return JSON.stringify(['lotto_lite_monthly','lotto_lite_annual','lotto_standard_monthly','lotto_standard_annual','lotto_pro_monthly','lotto_pro_annual']); }
  };
})();
"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    results = {"errors": [], "checks": []}
    srv, port = start_server()
    base = f"http://127.0.0.1:{port}/index.html"

    def ok(name, cond, detail=""):
        results["checks"].append({"name": name, "ok": bool(cond), "detail": detail})

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=ARGS)

        # ── (1) 웹(데모) 모드 ──
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR")
        pg = ctx.new_page()
        errs = []
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.goto(base)
        pg.wait_for_timeout(500)
        ok("web: no page errors", len(errs) == 0, "; ".join(errs[:5]))
        ok("web: NATIVE false", pg.evaluate("window.__LPN.native === false"))
        pg.click("#plan-chip")
        pg.wait_for_timeout(200)
        cta = pg.inner_text("#pw-tiers .tier-card.pop .tier-cta")
        ok("web: demo CTA text", "데모" in cta, cta)
        pg.click("#pw-tiers .tier-card.pop .tier-cta")
        pg.wait_for_timeout(200)
        ok("web: demo plan switches to standard", pg.evaluate("window.__LPN.state().plan") == "standard")
        ok("web: chip shows 데모", "데모" in pg.inner_text("#plan-chip"), pg.inner_text("#plan-chip"))
        pg.screenshot(path=os.path.join(OUT, "web-demo-paywall.png"))
        ctx.close()

        # ── (2) 네이티브 모드 ──
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR")
        ctx.add_init_script(MOCK_BRIDGE)
        pg = ctx.new_page()
        errs = []
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.goto(base)
        pg.wait_for_timeout(500)
        ok("native: no page errors", len(errs) == 0, "; ".join(errs[:5]))
        ok("native: NATIVE true", pg.evaluate("window.__LPN.native === true"))
        calls = pg.evaluate("window.__mockCalls")
        ok("native: refreshPurchases called at boot", ["refreshPurchases"] in calls, json.dumps(calls))
        ok("native: tools card relabeled", pg.inner_text("#tools-title") == "데이터 초기화", pg.inner_text("#tools-title"))
        ok("native: reset btn relabeled", pg.inner_text("#btn-reset") == "저장값 초기화")

        # paywall CTA + purchase request
        pg.click("#plan-chip")
        pg.wait_for_timeout(200)
        cta = pg.inner_text("#pw-tiers .tier-card.pop .tier-cta")
        ok("native: CTA shows store pay wording", "원스토어 결제" in cta and "연 19,900원" in cta, cta)
        ok("native: prototype note swapped", "원스토어 계정" in pg.inner_text("#pw-prototype"), pg.inner_text("#pw-prototype"))
        ok("native: manage block hidden when no sub", pg.evaluate("document.getElementById('pw-manage').classList.contains('hidden')"))
        pg.screenshot(path=os.path.join(OUT, "native-paywall-annual.png"))
        pg.click("#pw-billing button[data-billing='month']")
        pg.wait_for_timeout(150)
        cta_m = pg.inner_text("#pw-tiers .tier-card.pop .tier-cta")
        ok("native: monthly CTA", "월 2,900원" in cta_m, cta_m)
        pg.click("#pw-tiers .tier-card.pop .tier-cta")
        pg.wait_for_timeout(200)
        calls = pg.evaluate("window.__mockCalls")
        ok("native: purchaseSubscription called with monthly id", ["purchaseSubscription", "lotto_standard_monthly"] in calls, json.dumps(calls[-3:]))
        ok("native: plan unchanged before result", pg.evaluate("window.__LPN.state().plan") == "free")

        # canceled purchase
        pg.evaluate("window.onOneStorePurchaseResult({ok:false, error:'USER_CANCELED', responseCode:1, message:'canceled'})")
        pg.wait_for_timeout(100)
        ok("native: cancel toast", "취소" in pg.inner_text("#toast"), pg.inner_text("#toast"))

        # successful purchase -> purchases updated
        pg.evaluate("""window.onOneStorePurchaseResult({ok:true, responseCode:0, message:'ok', purchase:{productId:'lotto_standard_monthly'}})""")
        pg.wait_for_timeout(900)
        calls = pg.evaluate("window.__mockCalls")
        ok("native: refreshPurchases after purchase result", calls[-1] == ["refreshPurchases"], json.dumps(calls[-2:]))
        import time as _t
        exp = int(_t.time()*1000) + 10*86400*1000  # 10 days ahead
        pg.evaluate(f"""window.onOneStorePurchasesUpdated({{ok:true, responseCode:0, message:'ok', purchases:[
            {{productId:'lotto_standard_monthly', purchaseToken:'tok1', recurringState:0, purchaseState:0, acknowledged:true, expiryTimeMillis:{exp}, autoRenewing:true, orderId:'ORD1'}}
        ]}})""")
        pg.wait_for_timeout(300)
        st = pg.evaluate("window.__LPN.state()")
        ok("native: plan -> standard", st["plan"] == "standard", json.dumps(st.get("sub")))
        ok("native: sub stored", st["sub"] and st["sub"]["productId"] == "lotto_standard_monthly" and st["sub"]["canceled"] is False, json.dumps(st.get("sub")))
        ok("native: chip shows 구독", pg.inner_text("#plan-chip") == "스탠다드 구독", pg.inner_text("#plan-chip"))
        # paywall still open? manage block visible after renderPaywall
        ok("native: manage block visible", pg.evaluate("!document.getElementById('pw-manage').classList.contains('hidden')"))
        ok("native: manage title", "스탠다드 구독 중" in pg.inner_text("#pw-manage-title"), pg.inner_text("#pw-manage-title"))
        ok("native: current CTA", "현재 이용 중" in pg.inner_text("#pw-tiers .tier-card.pop .tier-cta"))
        pg.screenshot(path=os.path.join(OUT, "native-subscribed-paywall.png"))
        pg.click("#pw-manage-btn")
        pg.wait_for_timeout(100)
        ok("native: manage opens store ui", ["openSubscriptionManagement"] in pg.evaluate("window.__mockCalls"))

        # unlocked games with standard
        pg.click("#pw-close")
        pg.wait_for_timeout(150)
        locked = pg.evaluate("document.querySelectorAll('#lotto-results .game-card.locked').length")
        ok("native: standard unlocks 10 games (no locked cards)", locked == 0, f"locked={locked}")
        pg.screenshot(path=os.path.join(OUT, "native-standard-main.png"))

        # canceled-but-active subscription (recurringState=1, future expiry) still granted
        pg.evaluate(f"""window.onOneStorePurchasesUpdated({{ok:true, responseCode:0, message:'ok', purchases:[
            {{productId:'lotto_pro_annual', purchaseToken:'tok2', recurringState:1, purchaseState:0, acknowledged:true, expiryTimeMillis:{exp}, autoRenewing:false}}
        ]}})""")
        pg.wait_for_timeout(200)
        st = pg.evaluate("window.__LPN.state()")
        ok("native: canceled-but-active still active (pro)", st["plan"] == "pro" and st["sub"]["canceled"] is True, json.dumps(st.get("sub")))
        ok("native: chip shows 해지 예정", "해지 예정" in pg.inner_text("#plan-chip"), pg.inner_text("#plan-chip"))

        # ICS via bridge
        pg.evaluate("""(() => { const b = document.querySelector('#tabbar button[data-tab="timing"]'); b.click(); })()""")
        pg.wait_for_timeout(200)
        pg.click("#btn-ics")
        pg.wait_for_timeout(200)
        ics = pg.evaluate("window.__lastIcs")
        ok("native: saveIcs called", ics and ics["name"] == "lotto-weekly-alerts.ics" and ics["text"].startswith("BEGIN:VCALENDAR"), str(ics and ics["name"]))
        ok("native: ics has 3 VEVENT (default on: sun/thu/sat)", ics and ics["text"].count("BEGIN:VEVENT") == 3, str(ics and ics["text"].count("BEGIN:VEVENT")))

        # notification button in native
        pg.click("#btn-notify")
        pg.wait_for_timeout(100)
        ok("native: notify button explains ics", "캘린더" in pg.inner_text("#toast"), pg.inner_text("#toast"))

        # LPNBack behavior
        ok("native: LPNBack closes paywall", pg.evaluate("(()=>{document.getElementById('plan-chip').click(); return window.LPNBack();})()") == "closed")
        ok("native: LPNBack switches tab", pg.evaluate("window.LPNBack()") == "tab")
        ok("native: LPNBack root", pg.evaluate("window.LPNBack()") == "root")
        ok("native: tab is lotto again", pg.evaluate("window.__LPN.ui.tab") == "lotto")

        # empty purchases -> free
        pg.evaluate("window.onOneStorePurchasesUpdated({ok:true, responseCode:0, message:'ok', purchases:[]})")
        pg.wait_for_timeout(200)
        st = pg.evaluate("window.__LPN.state()")
        ok("native: empty purchases -> free", st["plan"] == "free" and st["sub"] is None)
        ok("native: chip free", pg.inner_text("#plan-chip") == "무료 체험", pg.inner_text("#plan-chip"))

        # reset
        pg.evaluate("(()=>{ window.__LPN.state().savedLotto.push({key:'1,2,3,4,5,6', nums:[1,2,3,4,5,6]}); })()")
        pg.evaluate("document.querySelector('#tabbar button[data-tab=\"timing\"]').click()")
        pg.click("#btn-reset")
        pg.wait_for_timeout(200)
        calls = pg.evaluate("window.__mockCalls")
        ok("native: reset triggers refreshPurchases", calls[-1] == ["refreshPurchases"], json.dumps(calls[-2:]))
        ok("native: reset toast", "저장값을 초기화" in pg.inner_text("#toast"), pg.inner_text("#toast"))
        ok("native: final no page errors", len(errs) == 0, "; ".join(errs[:5]))
        ctx.close()
        browser.close()

    srv.shutdown()
    passed = sum(1 for c in results["checks"] if c["ok"])
    total = len(results["checks"])
    results["summary"] = f"{passed}/{total} passed"
    with open(os.path.join(OUT, "qa_native_bridge_report.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    for c in results["checks"]:
        print(("PASS " if c["ok"] else "FAIL ") + c["name"] + (("  [" + c["detail"] + "]") if (not c["ok"] and c["detail"]) else ""))
    print(results["summary"])
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
