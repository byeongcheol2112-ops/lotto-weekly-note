#!/usr/bin/env python3
"""원스토어 등록용 스크린샷 원본(780x1688) — Android 네이티브 브리지 모의 모드로 캡처."""
import os, json, threading, http.server, socketserver, functools, time
from playwright.sync_api import sync_playwright

LD = "/workspace/tmp/golflibs/root/usr/lib/x86_64-linux-gnu:/workspace/.lo/sysroot/usr/lib/x86_64-linux-gnu:/workspace/.lo/root/usr/lib/x86_64-linux-gnu:/workspace/tmp/chromelibs/usr/lib/x86_64-linux-gnu"
os.environ["LD_LIBRARY_PATH"] = LD

ROOT = "/workspace/work/lotto-weekly-note-android/app/src/main/assets/www"
OUT = "/workspace/work/lotto-weekly-note-android/tools/qa_out"
CHROME = "/workspace/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"
ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
os.makedirs(OUT, exist_ok=True)

MOCK = r"""
(() => {
  window.__mockCalls = [];
  window.OneStoreBridge = {
    isAvailable() { return true; },
    purchaseSubscription(productId) { window.__mockCalls.push(['purchaseSubscription', productId]); },
    refreshPurchases() { window.__mockCalls.push(['refreshPurchases']); },
    openSubscriptionManagement() { window.__mockCalls.push(['openSubscriptionManagement']); },
    saveIcs(name, text) { window.__mockCalls.push(['saveIcs', name]); },
    getProductIds() { return '[]'; }
  };
})();
"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{port}/index.html"
    exp = int(time.time() * 1000) + 20 * 86400 * 1000

    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ko-KR")
        ctx.add_init_script(MOCK)
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(url)
        pg.wait_for_timeout(400)

        def shot(name):
            pg.wait_for_timeout(200)
            pg.screenshot(path=os.path.join(OUT, name))
            print("shot", name)

        # 1) 로또 추천 상단 (무료 상태)
        shot("store-1-lotto-top.png")

        # 구독(스탠다드 월간) 상태로 전환
        pg.evaluate(f"""window.onOneStorePurchasesUpdated({{ok:true, responseCode:0, message:'ok', purchases:[
          {{productId:'lotto_standard_monthly', purchaseToken:'tok', recurringState:0, purchaseState:0, acknowledged:true, expiryTimeMillis:{exp}, autoRenewing:true}}]}})""")
        pg.wait_for_timeout(2600)

        # 2) 10게임 추천 결과
        pg.click("#btn-generate")
        pg.wait_for_timeout(700)
        pg.evaluate("document.getElementById('lotto-results').scrollIntoView({block:'start'})")
        pg.wait_for_timeout(2600)
        shot("store-2-lotto-results.png")

        # 3) 연금복권
        pg.evaluate("document.querySelector('#tabbar button[data-tab=\"pension\"]').click()")
        pg.wait_for_timeout(250)
        pg.click("#btn-pen-generate")
        pg.wait_for_timeout(700)
        pg.evaluate("document.getElementById('pen-results').scrollIntoView({block:'start'})")
        pg.wait_for_timeout(200)
        shot("store-3-pension.png")

        # 4) 타이밍 알림 + ICS
        pg.evaluate("document.querySelector('#tabbar button[data-tab=\"timing\"]').click()")
        pg.wait_for_timeout(250)
        pg.click("#btn-ics")
        pg.wait_for_timeout(700)
        pg.evaluate("document.getElementById('alerts-card').scrollIntoView({block:'start'})")
        pg.wait_for_timeout(200)
        shot("store-4-timing-alerts.png")

        # 5) 심층 통계 (스탠다드 구독 → 바로 공개)
        pg.evaluate("document.querySelector('#tabbar button[data-tab=\"stats\"]').click()")
        pg.wait_for_timeout(300)
        pg.evaluate("document.getElementById('stat-ends') && document.getElementById('stat-ends').scrollIntoView({block:'center'})")
        pg.wait_for_timeout(2500)
        shot("store-5-stats-deep.png")

        # 6) 멤버십(원스토어 결제) 페이월
        pg.evaluate("document.querySelector('#tabbar button[data-tab=\"lotto\"]').click()")
        pg.wait_for_timeout(200)
        pg.click("#plan-chip")
        pg.wait_for_timeout(300)
        pg.evaluate("document.getElementById('pw-billing').scrollIntoView({block:'start'})")
        shot("store-6-paywall.png")
        print("errors:", errs)
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
