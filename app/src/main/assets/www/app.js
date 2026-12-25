/* 로또 주간노트 — 프로토타입 앱 로직 (외부 라이브러리 없음) */
(function () {
  'use strict';

  var DATA = window.LPN_DATA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  if (!DATA || !DATA.lotto || !DATA.pension || !DATA.lotto.draws || !DATA.lotto.draws.length) {
    document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">당첨번호 데이터를 불러오지 못했어요. data/lotto_data.js 를 확인해 주세요.</p>';
    return;
  }

  var L = DATA.lotto;
  var P = DATA.pension;
  var DRAWS = L.draws.slice().sort(function (a, b) { return b.episode - a.episode; }); // 최신 → 과거
  var TOTAL = DRAWS.length;
  var LATEST = DRAWS[0];
  var PREV = DRAWS[1];
  var P_LATEST = P.draws[0];
  var WEEK_KEY = String(L.latestEpisode + 1); // 다가오는 회차 (1256)

  /* ───────────── 작은 도구 ───────────── */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function rangeClass(n) { return n <= 10 ? 'c1' : n <= 20 ? 'c2' : n <= 30 ? 'c3' : n <= 40 ? 'c4' : 'c5'; }
  function ballEl(n, small) { return '<span class="ball ' + rangeClass(n) + (small ? ' sm' : '') + '">' + n + '</span>'; }
  function sumArr(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
  function countBy(arr, keyFn) {
    var m = {};
    arr.forEach(function (x) { var k = keyFn(x); m[k] = (m[k] || 0) + 1; });
    return m;
  }
  function fmtPrize(n) {
    if (n >= 1e8) return (n / 1e8).toFixed(1) + '억원';
    if (n >= 1e4) return Math.round(n / 1e4).toLocaleString('ko-KR') + '만원';
    return n.toLocaleString('ko-KR') + '원';
  }

  /* ───────────── 통계 계산 (모든 화면이 같은 함수를 공유) ───────────── */
  function computeHot(n) {
    var c = Array(46).fill(0);
    DRAWS.slice(0, n).forEach(function (d) { d.numbers.forEach(function (v) { c[v]++; }); });
    var arr = [];
    for (var i = 1; i <= 45; i++) arr.push({ num: i, count: c[i] });
    arr.sort(function (a, b) { return b.count - a.count || a.num - b.num; });
    return arr;
  }
  function computeCold() {
    var miss = Array(46).fill(TOTAL);
    for (var n = 1; n <= 45; n++) {
      for (var k = 0; k < TOTAL; k++) {
        if (DRAWS[k].numbers.indexOf(n) !== -1) { miss[n] = k; break; }
      }
    }
    var arr = [];
    for (var i = 1; i <= 45; i++) arr.push({ num: i, missing: miss[i] });
    arr.sort(function (a, b) { return b.missing - a.missing || a.num - b.num; });
    return arr;
  }
  function endsCounts(n) {
    var c = Array(10).fill(0);
    DRAWS.slice(0, n).forEach(function (d) { d.numbers.forEach(function (v) { c[v % 10]++; }); });
    return c;
  }
  function neighborsOf(nums) {
    var s = new Set();
    nums.forEach(function (v) {
      if (v - 1 >= 1 && nums.indexOf(v - 1) === -1) s.add(v - 1);
      if (v + 1 <= 45 && nums.indexOf(v + 1) === -1) s.add(v + 1);
    });
    return Array.from(s).sort(function (a, b) { return a - b; });
  }
  function consecPairs(nums) {
    var c = 0;
    for (var i = 0; i < 5; i++) if (nums[i + 1] - nums[i] === 1) c++;
    return c;
  }
  function acValue(nums) {
    var ds = new Set();
    for (var i = 0; i < 6; i++) for (var j = i + 1; j < 6; j++) ds.add(nums[j] - nums[i]);
    return ds.size - 5;
  }
  function oddCount(nums) { return nums.filter(function (v) { return v % 2 === 1; }).length; }
  function lowCount(nums) { return nums.filter(function (v) { return v <= 22; }).length; }

  var HOT10 = computeHot(10);
  var HOT20 = computeHot(20);
  var COLD = computeCold();
  var HOT_SET = new Set(HOT20.slice(0, 10).map(function (x) { return x.num; })); // 최근 20회 다출현 TOP10
  var COLD_SET = new Set(COLD.slice(0, 10).map(function (x) { return x.num; })); // 최근 50회 장기 미출현 TOP10
  var NEIGHBORS = neighborsOf(LATEST.numbers);
  var NEIGHBOR_SET = new Set(NEIGHBORS);
  var PREV_NEIGHBORS = neighborsOf(PREV.numbers);
  var PREV_HIT = LATEST.numbers.filter(function (n) { return PREV_NEIGHBORS.indexOf(n) !== -1; });
  var NEIGHBOR_HITS_20 = [];
  for (var hi_ = 0; hi_ < 20; hi_++) {
    var nbSet = neighborsOf(DRAWS[hi_ + 1].numbers);
    NEIGHBOR_HITS_20.push(DRAWS[hi_].numbers.filter(function (n) { return nbSet.indexOf(n) !== -1; }).length);
  }
  var NEIGHBOR_AVG_20 = NEIGHBOR_HITS_20.reduce(function (a, b) { return a + b; }, 0) / NEIGHBOR_HITS_20.length;
  var SUMS_20 = DRAWS.slice(0, 20).map(function (d) { return sumArr(d.numbers); });
  var SUM_MEAN = sumArr(SUMS_20) / 20;
  var SUM_MIN = Math.round(SUM_MEAN - 30);
  var SUM_MAX = Math.round(SUM_MEAN + 30);
  var ACS_20 = DRAWS.slice(0, 20).map(function (d) { return acValue(d.numbers); });

  /* ───────────── 플랜 / 상태 ───────────── */
  var STORE_KEY = 'lpn_state_v1';
  var TIERS = {
    free: { key: 'free', name: '무료 체험', games: 3, penSets: 1, deep: false, filters: false, monthly: 0, yearly: 0 },
    lite: { key: 'lite', name: '라이트', games: 5, penSets: 1, deep: false, filters: false, monthly: 1900, yearly: 14900 },
    standard: { key: 'standard', name: '스탠다드', games: 10, penSets: 2, deep: true, filters: true, monthly: 2900, yearly: 19900 },
    pro: { key: 'pro', name: '프로', games: 20, penSets: 5, deep: true, filters: true, monthly: 4900, yearly: 34900 }
  };
  var PAID_ORDER = ['lite', 'standard', 'pro'];
  var TIER_FEATS = {
    lite: ['매주 로또 <b>5게임</b> 추천 + 게임별 추출 근거', '기본 통계 — 다출현·장기 미출현 TOP 10', '연금복권 720+ 1조합 추천', '구매 타이밍 인사이트 · 캘린더 알림', '심층 통계·필터는 스탠다드부터'],
    standard: ['매주 로또 <b>10게임</b> 추천 + 게임별 추출 근거', '심층 통계 — 끝수 · 이웃수 · 구간 · AC', '필터 조절 (다출현 · 미출현 · 이웃수 · 끝수)', '연금복권 720+ <b>2조합</b> 추천', '구매 타이밍 알림 · 캘린더 저장'],
    pro: ['매주 로또 <b>20게임</b> 추천 + 게임별 추출 근거', '심층 통계 전체 + 필터 조절', '연금복권 720+ <b>5조합</b> 추천', '구매 타이밍 알림 · 캘린더 저장', '모든 주간 업데이트 무제한']
  };

  var DEFAULT_STATE = {
    plan: 'free', sub: null, weekKey: WEEK_KEY, freeUsed: 0, deepUsed: 0,
    filters: { hot: false, cold: false, neighbor: false, ends: false },
    lottoCount: 10, penSets: 2,
    penOpts: { jo: 'auto', end: 'auto', nodupe: true, nocon: true },
    alerts: { sun: { on: true, time: '10:00' }, thu: { on: true, time: '14:00' }, fri: { on: false, time: '19:00' }, sat: { on: true, time: '17:00' } },
    savedLotto: [], savedPension: []
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function loadState() {
    var s = clone(DEFAULT_STATE);
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        Object.keys(s).forEach(function (k) { if (p[k] !== undefined && p[k] !== null) s[k] = p[k]; });
        ['filters', 'penOpts', 'alerts'].forEach(function (k) {
          if (p[k]) Object.keys(s[k]).forEach(function (kk) { if (p[k][kk] !== undefined) s[k][kk] = p[k][kk]; });
        });
      }
    } catch (e) { /* 무시 */ }
    if (s.weekKey !== WEEK_KEY) { s.weekKey = WEEK_KEY; s.freeUsed = 0; s.deepUsed = 0; }
    if (!TIERS[s.plan]) s.plan = 'free';
    return s;
  }
  var state = loadState();
  function saveState() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ } }
  var ui = { tab: 'lotto', lottoResults: null, penResults: null, statsWin: 20, billing: 'year', deepRevealed: false, paywallReason: '' };

  /* ───────────── 원스토어 Android 앱 브리지 (일반 웹에서는 비활성 = 기존 데모) ───────────── */
  var NATIVE = !!(window.OneStoreBridge && typeof window.OneStoreBridge.purchaseSubscription === 'function');
  var PRODUCT_PLAN = {
    lotto_lite_monthly: 'lite', lotto_lite_annual: 'lite',
    lotto_standard_monthly: 'standard', lotto_standard_annual: 'standard',
    lotto_pro_monthly: 'pro', lotto_pro_annual: 'pro'
  };
  function productIdFor(k, billing) { return 'lotto_' + k + '_' + (billing === 'year' ? 'annual' : 'monthly'); }
  function fmtSubDate(ms) { if (!ms) return ''; var d = new Date(ms); return d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2); }

  function curTier() { return TIERS[state.plan] || TIERS.free; }
  function canCount(n) { return curTier().games >= n; }
  function canSets(n) { return curTier().penSets >= n; }
  function canFilter() { return curTier().filters; }
  function deepUnlocked() { return curTier().deep || ui.deepRevealed; }
  function deepTrialLeft() { return Math.max(0, 3 - state.deepUsed); }
  function tierForGames(n) { return n <= 5 ? 'lite' : n <= 10 ? 'standard' : 'pro'; }
  function tierForSets(n) { return n <= 1 ? 'lite' : n <= 2 ? 'standard' : 'pro'; }

  /* ───────────── 토스트 ───────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2300);
  }

  /* ───────────── 헤더 / 탭 ───────────── */
  function renderHeader() {
    var chip = $('#plan-chip');
    if (state.plan === 'free') { chip.textContent = '무료 체험'; chip.classList.remove('demo'); }
    else if (NATIVE) { chip.textContent = curTier().name + (state.sub && state.sub.canceled ? ' · 해지 예정' : ' 구독'); chip.classList.remove('demo'); }
    else { chip.textContent = curTier().name + ' 데모'; chip.classList.add('demo'); }
  }
  function switchTab(name) {
    ui.tab = name;
    $$('#tabbar button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    $$('.tab').forEach(function (s) { s.classList.toggle('active', s.dataset.tab === name); });
    $('#main').scrollTop = 0;
    if (name === 'stats') renderStats();
  }

  /* ───────────── TAB 1 : 로또 추천 ───────────── */
  function renderLottoStatic() {
    $('#chip-sum').textContent = '합계 ' + SUM_MIN + ' ~ ' + SUM_MAX;
    $('#logic-sum-mean').textContent = SUM_MEAN.toFixed(1);
    $('#logic-hot-list').textContent = '[' + HOT20.slice(0, 10).map(function (x) { return x.num; }).join('·') + ']';
    $('#logic-cold-list').textContent = '[' + COLD.slice(0, 10).map(function (x) { return x.num; }).join('·') + ']';
    $('#logic-latest-ep').textContent = LATEST.episode;
    $('#logic-neighbor-list').textContent = '[' + NEIGHBORS.join('·') + ']';
    $('#foot-lotto-range').textContent = L.oldestEpisode + '~' + L.latestEpisode + '회';
    $('#foot-fetched').textContent = L.fetchedAt.slice(0, 10);
  }

  function renderLottoTier() {
    $$('#game-tier button').forEach(function (b) {
      var n = +b.dataset.count;
      b.classList.toggle('active', n === state.lottoCount);
      b.classList.toggle('locked', !canCount(n));
    });
    $$('#filters .filter-chip').forEach(function (b) {
      var k = b.dataset.filter;
      b.classList.toggle('on', !!state.filters[k]);
      b.classList.toggle('locked', !canFilter());
    });
    $('#filter-state').textContent = canFilter() ? '켠 필터는 반드시 포함해 뽑아요' : '스탠다드 플랜에서 켤 수 있어요';
    var q = $('#free-quota');
    if (state.plan === 'free') q.innerHTML = '이번 주 무료 체험 <b>' + Math.max(0, 3 - state.freeUsed) + '회</b> 남음 · 1회당 3게임';
    else q.innerHTML = '<b>' + curTier().name + '</b> 플랜 · 1회당 최대 <b>' + curTier().games + '게임</b> 추천';
  }

  function passBase(nums) {
    var odd = oddCount(nums);
    if (odd < 2 || odd > 4) return false;
    var low = lowCount(nums);
    if (low < 2 || low > 4) return false;
    var s = sumArr(nums);
    if (s < SUM_MIN || s > SUM_MAX) return false;
    if (consecPairs(nums) > 1) return false;
    return true;
  }
  function passFilters(nums, f) {
    if (f.hot && !nums.some(function (n) { return HOT_SET.has(n); })) return false;
    if (f.cold && !nums.some(function (n) { return COLD_SET.has(n); })) return false;
    if (f.neighbor) {
      var c = nums.filter(function (n) { return NEIGHBOR_SET.has(n); }).length;
      if (c < 1 || c > 2) return false;
    }
    if (f.ends && new Set(nums.map(function (n) { return n % 10; })).size !== 6) return false;
    return true;
  }
  function randomNums() {
    var pool = [];
    for (var i = 1; i <= 45; i++) pool.push(i);
    for (var k = 0; k < 6; k++) {
      var j = randInt(k, 44);
      var tmp = pool[k]; pool[k] = pool[j]; pool[j] = tmp;
    }
    return pool.slice(0, 6).sort(function (a, b) { return a - b; });
  }
  function generateLottoSets(count, f) {
    var out = [], seen = new Set(), tries = 0;
    while (out.length < count && tries < 40000) {
      tries++;
      var nums = randomNums();
      if (!passBase(nums) || !passFilters(nums, f)) continue;
      var key = nums.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(nums);
    }
    return out;
  }
  function analyzeSet(nums) {
    var hot = nums.filter(function (n) { return HOT_SET.has(n); }).length;
    var cold = nums.filter(function (n) { return COLD_SET.has(n); }).length;
    var nb = nums.filter(function (n) { return NEIGHBOR_SET.has(n); }).length;
    var ends = nums.map(function (n) { return n % 10; });
    var dup = 6 - new Set(ends).size;
    var odd = oddCount(nums);
    var low = lowCount(nums);
    var s = sumArr(nums);
    var cp = consecPairs(nums);
    var ac = acValue(nums);
    return {
      hot: hot, cold: cold, nb: nb, dup: dup, odd: odd, low: low, sum: s, cp: cp, ac: ac,
      evidence: '다출현 ' + hot + '개 · 장기 미출현 ' + cold + '개 · 이웃수 ' + nb + '개 · ' + (dup === 0 ? '끝수 중복 없음' : '끝수 중복 ' + dup + '쌍') + ' · 홀짝 ' + odd + ':' + (6 - odd) + ' · 합계 ' + s,
      meta: '고저 ' + low + ':' + (6 - low) + ' · 연번 ' + cp + '쌍 · AC ' + ac
    };
  }
  function evidenceHTML(txt) { return esc(txt).replace(/ · /g, ' <span class="sep">·</span> '); }

  function makeLottoResults(count) {
    var sets = generateLottoSets(count, state.filters).map(function (nums) {
      var a = analyzeSet(nums); a.nums = nums; return a;
    });
    ui.lottoResults = { count: count, sets: sets, at: new Date() };
    return ui.lottoResults;
  }

  function renderLottoResults() {
    var box = $('#lotto-results');
    var res = ui.lottoResults;
    if (!res || !res.sets || !res.sets.length) { box.innerHTML = ''; return; }
    var unlockedCount = state.plan === 'free' ? 3 : Math.min(curTier().games, res.count);
    var lockedFrom = Math.min(unlockedCount, res.count);
    var html = '';
    if (lockedFrom < res.count) {
      var needTier = TIERS[tierForGames(res.count)];
      var priceTxt = state.plan === 'free' && needTier.key === 'lite' ? '월 1,900원' : '월 ' + needTier.monthly.toLocaleString('ko-KR') + '원';
      html += '<div class="res-banner"><span>' + res.count + '게임 전체는 <b>' + needTier.name + '</b> 플랜에서 열려요 · ' + priceTxt + '</span><button type="button" data-open-paywall="1">멤버십 보기</button></div>';
    }
    res.sets.forEach(function (g, idx) {
      var label = 'ABCDEFGHIJKLMNOPQRST'.charAt(idx);
      if (idx >= lockedFrom) {
        html += '<div class="game-card locked">' +
          '<div class="game-top"><span class="game-label">게임 ' + label + '</span></div>' +
          '<div class="balls">' + g.nums.map(function (n) { return ballEl(n); }).join('') + '</div>' +
          '<p class="evidence">' + evidenceHTML(g.evidence) + '</p>' +
          '<p class="evidence-meta">' + esc(g.meta) + '</p>' +
          '<div class="lock-veil" data-open-paywall="1"><b>🔒 ' + TIERS[tierForGames(res.count)].name + ' 플랜에서 공개</b><span>탭해서 멤버십 보기</span></div>' +
          '</div>';
        return;
      }
      var key = g.nums.join(',');
      var saved = state.savedLotto.some(function (x) { return x.key === key; });
      html += '<div class="game-card" data-idx="' + idx + '">' +
        '<div class="game-top"><span class="game-label">게임 ' + label + '</span>' +
        '<div class="game-acts"><button type="button" class="act" data-copy-lotto="' + idx + '">복사</button>' +
        '<button type="button" class="act' + (saved ? ' saved' : '') + '" data-save-lotto="' + idx + '">' + (saved ? '저장됨' : '저장') + '</button></div></div>' +
        '<div class="balls">' + g.nums.map(function (n) { return ballEl(n); }).join('') + '</div>' +
        '<p class="evidence">' + evidenceHTML(g.evidence) + '</p>' +
        '<p class="evidence-meta">' + esc(g.meta) + '</p>' +
        '</div>';
    });
    box.innerHTML = html;
  }

  function copyText(txt, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
        toast(okMsg);
      } catch (e) { toast('복사가 안 됐어요. 길게 눌러 복사해 주세요.'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast(okMsg); }, fallback);
    } else fallback();
  }

  function renderSavedLotto() {
    $('#saved-lotto-count').textContent = state.savedLotto.length + '게임';
    var box = $('#saved-lotto-list');
    if (!state.savedLotto.length) { box.innerHTML = '<p class="saved-empty">아직 저장한 번호가 없어요. 추천 게임의 [저장]을 눌러 보세요.</p>'; return; }
    box.innerHTML = state.savedLotto.map(function (s) {
      return '<div class="saved-item"><div class="balls">' + s.nums.map(function (n) { return ballEl(n, true); }).join('') + '</div>' +
        '<div class="game-acts"><button type="button" class="act" data-copy-saved="' + s.key + '">복사</button>' +
        '<button type="button" class="act" data-del-saved="' + s.key + '">삭제</button></div></div>';
    }).join('');
  }

  function doGenerateLotto() {
    if (state.plan === 'free' && state.freeUsed >= 3) { openPaywall('free_quota'); return; }
    if (state.plan === 'free') { state.freeUsed += 1; saveState(); }
    makeLottoResults(state.lottoCount);
    renderLottoResults();
    renderLottoTier();
    var el = $('#lotto-results');
    if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(state.plan === 'free' ? '무료 체험으로 ' + Math.min(3, state.lottoCount) + '게임을 뽑았어요' : curTier().name + ' 플랜 · ' + state.lottoCount + '게임을 뽑았어요');
  }

  /* ───────────── TAB 2 : 연금복권 720+ ───────────── */
  function renderPensionLatest() {
    $('#pen-latest-meta').textContent = P_LATEST.episode + '회 · ' + P_LATEST.date + ' 추첨';
    $('#foot-pen-range').textContent = P.draws[P.draws.length - 1].episode + '~' + P_LATEST.episode + '회';
    var digits = P_LATEST.digits.split('').map(function (c) { return '<span class="digit">' + c + '</span>'; }).join('');
    var bonus = P_LATEST.bonus.split('').map(function (c) { return '<span class="digit bns">' + c + '</span>'; }).join('');
    $('#pen-latest').innerHTML =
      '<div class="pen-row"><span class="lab">당첨</span><span class="jo-badge">' + P_LATEST.jo + '조</span><div class="digit-row">' + digits + '</div></div>' +
      '<div class="pen-row"><span class="lab">보너스</span><div class="digit-row">' + bonus + '</div></div>' +
      '<p class="small-note">끝자리부터 연속으로 맞힌 자리 수로 등위가 정해져요. 1등은 조 + 6자리 모두 일치.</p>';
  }

  function renderPensionTier() {
    $$('#pen-tier button').forEach(function (b) {
      var n = +b.dataset.sets;
      b.classList.toggle('active', n === state.penSets);
      b.classList.toggle('locked', !canSets(n));
    });
    var q = $('#pen-quota');
    if (state.plan === 'free') q.innerHTML = '무료 체험은 <b>1조합</b> · 2조합은 스탠다드(월 2,900원)부터';
    else q.innerHTML = '<b>' + curTier().name + '</b> 플랜 · 1회당 최대 <b>' + curTier().penSets + '조합</b> 추천';
    var o = state.penOpts;
    $('#pen-jo').value = o.jo;
    $('#pen-end').value = o.end;
    $('#pen-nodupe').classList.toggle('on', !!o.nodupe);
    $('#pen-nodupe').setAttribute('aria-pressed', String(!!o.nodupe));
    $('#pen-nocon').classList.toggle('on', !!o.nocon);
    $('#pen-nocon').setAttribute('aria-pressed', String(!!o.nocon));
  }

  function genPensionDigits(opt) {
    for (var t = 0; t < 3000; t++) {
      var d = [];
      for (var i = 0; i < 6; i++) d.push(randInt(0, 9));
      if (opt.end !== 'auto' && d[5] !== +opt.end) continue;
      if (opt.nodupe) {
        var c = {}, ok = true;
        for (var k = 0; k < 6; k++) { c[d[k]] = (c[d[k]] || 0) + 1; if (c[d[k]] > 2) { ok = false; break; } }
        if (!ok) continue;
      }
      if (opt.nocon) {
        var ok2 = true;
        for (var j = 0; j < 5; j++) if (Math.abs(d[j + 1] - d[j]) === 1) { ok2 = false; break; }
        if (!ok2) continue;
      }
      return d.join('');
    }
    return null;
  }
  function analyzePension(digits, joMode, jo) {
    var d = digits.split('').map(Number);
    var consec = 0;
    for (var i = 0; i < 5; i++) if (Math.abs(d[i + 1] - d[i]) === 1) consec++;
    var c = countBy(d, function (x) { return x; });
    var maxRep = Math.max.apply(null, Object.keys(c).map(function (k) { return c[k]; }));
    var joText = joMode === 'set' ? '조 1~5조 세트' : joMode === 'auto' ? '조 자동(' + jo + '조)' : '조 ' + jo + '조';
    return {
      evidence: joText + ' · 끝자리 ' + d[5] + ' · 연속수 ' + consec + '쌍 · 같은 숫자 최대 ' + maxRep + '회 · 숫자합 ' + sumArr(d),
      meta: joMode === 'set' ? '5장 5,000원 · 1등이면 나머지 4장이 2등' : '1장 1,000원'
    };
  }
  function generatePensionSets(n, o) {
    var out = [], seen = new Set(), tries = 0;
    while (out.length < n && tries < 600) {
      tries++;
      var digits = genPensionDigits(o);
      if (!digits) break;
      var jo = o.jo === 'set' ? null : o.jo === 'auto' ? randInt(1, 5) : +o.jo;
      var key = (o.jo === 'set' ? 'set' : jo) + ':' + digits;
      if (seen.has(key)) continue;
      seen.add(key);
      var a = analyzePension(digits, o.jo, jo);
      a.jo = jo; a.joMode = o.jo; a.digits = digits;
      out.push(a);
    }
    return out;
  }
  function makePensionResults(sets) {
    ui.penResults = { sets: sets, at: new Date() };
    return ui.penResults;
  }
  function penDigitsHTML(digits) {
    return digits.split('').map(function (c) { return '<span class="digit">' + c + '</span>'; }).join('');
  }
  function renderPensionResults() {
    var box = $('#pen-results');
    var res = ui.penResults;
    if (!res || !res.sets.length) { box.innerHTML = ''; return; }
    var unlocked = state.plan === 'free' ? 1 : Math.min(curTier().penSets, res.sets.length);
    var html = '';
    if (unlocked < res.sets.length) {
      var need = TIERS[tierForSets(res.sets.length)];
      html += '<div class="res-banner"><span>' + res.sets.length + '조합 전체는 <b>' + need.name + '</b> 플랜에서 열려요 · 월 ' + need.monthly.toLocaleString('ko-KR') + '원</span><button type="button" data-open-paywall="1">멤버십 보기</button></div>';
    }
    res.sets.forEach(function (g, idx) {
      var joBadge = g.joMode === 'set' ? '1~5조' : g.jo + '조';
      var joCls = 'jo-badge' + (g.joMode === 'set' ? ' set' : '');
      if (idx >= unlocked) {
        html += '<div class="pen-card game-card locked" style="border-style:dashed">' +
          '<div class="game-top"><span class="game-label">추천 ' + (idx + 1) + '</span></div>' +
          '<div class="pen-row"><span class="' + joCls + '">' + joBadge + '</span><div class="pen-digits">' + penDigitsHTML(g.digits) + '</div></div>' +
          '<p class="evidence">' + evidenceHTML(g.evidence) + '</p>' +
          '<p class="evidence-meta">' + esc(g.meta) + '</p>' +
          '<div class="lock-veil" data-open-paywall="1"><b>🔒 ' + TIERS[tierForSets(res.sets.length)].name + ' 플랜에서 공개</b><span>탭해서 멤버십 보기</span></div>' +
          '</div>';
        return;
      }
      var key = g.digits + '|' + joBadge;
      var saved = state.savedPension.some(function (x) { return x.key === key; });
      html += '<div class="pen-card game-card">' +
        '<div class="game-top"><span class="game-label">추천 ' + (idx + 1) + '</span>' +
        '<div class="game-acts"><button type="button" class="act" data-copy-pen="' + idx + '">복사</button>' +
        '<button type="button" class="act' + (saved ? ' saved' : '') + '" data-save-pen="' + idx + '">' + (saved ? '저장됨' : '저장') + '</button></div></div>' +
        '<div class="pen-row"><span class="' + joCls + '">' + joBadge + '</span><div class="pen-digits">' + penDigitsHTML(g.digits) + '</div></div>' +
        '<p class="evidence">' + evidenceHTML(g.evidence) + '</p>' +
        '<p class="evidence-meta">' + esc(g.meta) + '</p>' +
        '</div>';
    });
    box.innerHTML = html;
  }
  function renderSavedPension() {
    $('#saved-pen-count').textContent = state.savedPension.length + '조합';
    var box = $('#saved-pen-list');
    if (!state.savedPension.length) { box.innerHTML = '<p class="saved-empty">아직 저장한 연금복권 번호가 없어요.</p>'; return; }
    box.innerHTML = state.savedPension.map(function (s) {
      return '<div class="saved-item"><div class="pen-row" style="gap:6px"><span class="jo-badge' + (s.joBadge === '1~5조' ? ' set' : '') + '" style="width:auto;min-width:30px;padding:0 6px;height:30px;font-size:11px;border-radius:8px">' + s.joBadge + '</span><b style="font-size:14px;letter-spacing:.06em;font-variant-numeric:tabular-nums">' + s.digits + '</b></div>' +
        '<div class="game-acts"><button type="button" class="act" data-copy-savedpen="' + s.key + '">복사</button>' +
        '<button type="button" class="act" data-del-savedpen="' + s.key + '">삭제</button></div></div>';
    }).join('');
  }
  function doGeneratePension() {
    var sets = generatePensionSets(state.penSets, state.penOpts);
    if (!sets.length) { toast('조건을 만족하는 번호를 찾지 못했어요. 옵션을 조금 풀어 주세요.'); return; }
    makePensionResults(sets);
    renderPensionResults();
    var el = $('#pen-results');
    if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('연금복권 ' + sets.length + '조합을 뽑았어요');
  }

  /* ───────────── TAB 3 : 구매 타이밍 & 알림 ───────────── */
  var DOW_DATA = [
    { d: '일', v: 2 }, { d: '월', v: 7 }, { d: '화', v: 9 }, { d: '수', v: 10 },
    { d: '목', v: 11 }, { d: '금', v: 19 }, { d: '토', v: 42 }
  ];
  function renderDowBars() {
    var max = 42;
    $('#dow-bars').innerHTML = DOW_DATA.map(function (x) {
      var h = Math.max(6, Math.round(x.v / max * 80));
      return '<div class="bar-col' + (x.v >= 19 ? ' hi' : '') + '"><span class="bar-val">' + x.v + '%</span>' +
        '<div class="bar" style="height:' + h + 'px"></div><span class="bar-lab">' + x.d + '</span></div>';
    }).join('');
  }

  var ALERT_META = {
    sun: { title: '일요일 오전 여유 구매', desc: '다음 회차 판매가 일 06:00에 열려요 · 한산한 오전', day: 0 },
    thu: { title: '연금복권 720+ 마감 전', desc: '목 17:00 판매 마감 · 19:05 추첨', day: 4 },
    fri: { title: '로또 6/45 주말 전 미리 구매', desc: '금요일 저녁 · 토요일보다 한산해요', day: 5 },
    sat: { title: '로또 6/45 마감 3시간 전', desc: '토 20:00 판매 마감 · 20:35 추첨', day: 6 }
  };
  var ALERT_KEYS = ['sun', 'thu', 'fri', 'sat'];
  var TIME_OPTIONS = (function () {
    var arr = [];
    for (var h = 6; h <= 23; h++) { arr.push(pad2(h) + ':00'); arr.push(pad2(h) + ':30'); }
    return arr;
  })();
  function renderAlerts() {
    $('#alerts-list').innerHTML = ALERT_KEYS.map(function (k) {
      var a = state.alerts[k], m = ALERT_META[k];
      var opts = TIME_OPTIONS.slice();
      if (opts.indexOf(a.time) === -1) opts.push(a.time);
      var sel = '<select data-alert-time="' + k + '" aria-label="' + m.title + ' 시간">' +
        opts.map(function (t) { return '<option value="' + t + '"' + (t === a.time ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>';
      return '<div class="alert-row' + (a.on ? '' : ' off') + '" data-alert="' + k + '">' +
        '<div class="alert-info"><div class="alert-title">' + m.title + '</div><div class="alert-desc">' + m.desc + '</div></div>' +
        '<div class="alert-time">' + sel + '</div>' +
        '<button type="button" class="switch' + (a.on ? ' on' : '') + '" data-alert-toggle="' + k + '" role="switch" aria-checked="' + a.on + '" aria-label="' + m.title + ' 알림"></button>' +
        '</div>';
    }).join('');
  }

  function kstParts(ms) {
    var d = new Date(ms + 9 * 3600e3);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, da: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), wd: d.getUTCDay() };
  }
  function nextOccurrenceKST(day, hhmm) {
    var hm = hhmm.split(':').map(Number);
    var now = Date.now();
    var p = kstParts(now);
    var add = (day - p.wd + 7) % 7;
    var t = Date.UTC(p.y, p.mo - 1, p.da + add, hm[0] - 9, hm[1], 0);
    if (t <= now) t += 7 * 86400e3;
    return t;
  }
  function icsDateTime(ms) {
    var p = kstParts(ms);
    return p.y + pad2(p.mo) + pad2(p.da) + 'T' + pad2(p.hh) + pad2(p.mm) + '00';
  }
  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function buildICS() {
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lotto Weekly Note//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:로또 주간노트 알림', 'X-WR-TIMEZONE:Asia/Seoul',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE'];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    var count = 0;
    ALERT_KEYS.forEach(function (k) {
      var a = state.alerts[k];
      if (!a.on || !a.time) return;
      count++;
      var m = ALERT_META[k];
      var start = nextOccurrenceKST(m.day, a.time);
      var end = start + 15 * 60000;
      lines.push('BEGIN:VEVENT');
      lines.push('UID:lpn-' + k + '-' + icsDateTime(start).slice(0, 8) + '@lotto-weekly-note.prototype');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;TZID=Asia/Seoul:' + icsDateTime(start));
      lines.push('DTEND;TZID=Asia/Seoul:' + icsDateTime(end));
      lines.push('RRULE:FREQ=WEEKLY');
      lines.push('SUMMARY:' + icsText(m.title));
      lines.push('DESCRIPTION:' + icsText(m.desc + ' · 로또 주간노트 알림 (통계·오락 참고용, 당첨 보장 아님)'));
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:' + icsText(m.title));
      lines.push('TRIGGER:-PT10M');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return { text: lines.join('\r\n') + '\r\n', count: count };
  }
  function downloadICS() {
    var ics = buildICS();
    if (!ics.count) { toast('켜 둔 알림이 없어요. 알림을 하나 이상 켜 주세요.'); return; }
    if (NATIVE) {
      try {
        window.OneStoreBridge.saveIcs('lotto-weekly-alerts.ics', ics.text);
        $('#ics-status').textContent = '알림 ' + ics.count + '개를 “lotto-weekly-alerts.ics” 파일로 만들어 캘린더 앱에 추가할 수 있게 열었어요. (매주 반복 · 10분 전)';
        toast('캘린더 파일(.ics)을 열었어요 · 알림 ' + ics.count + '개');
      } catch (e) { toast('캘린더 파일을 만들지 못했어요'); }
      return;
    }
    var blob = new Blob([ics.text], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'lotto-weekly-alerts.ics';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 800);
    $('#ics-status').textContent = '알림 ' + ics.count + '개를 “lotto-weekly-alerts.ics” 파일로 내려받았어요. 파일을 열면 캘린더 앱에 매주 반복 일정으로 추가됩니다.';
    toast('캘린더 파일(.ics)을 만들었어요 · 알림 ' + ics.count + '개');
  }

  /* ───────────── TAB 4 : 번호 통계 ───────────── */
  function modePattern(arr) {
    var c = countBy(arr, function (x) { return x; });
    var keys = Object.keys(c).sort(function (a, b) { return c[b] - c[a] || (a < b ? -1 : 1); });
    var k = keys[0];
    return { pat: k + ':' + (6 - k), count: c[k], pct: Math.round(c[k] / arr.length * 100) };
  }
  function renderStats() {
    $('#stats-basis').textContent = '동행복권 공식 · ' + L.oldestEpisode + '~' + L.latestEpisode + '회 (' + TOTAL + '회) · ' + L.fetchedAt.slice(0, 10) + ' 수집';
    $('#stats-latest-meta').textContent = LATEST.episode + '회 · ' + LATEST.date;
    $('#stats-latest').innerHTML =
      '<div class="latest-draw">' + LATEST.numbers.map(function (n) { return ballEl(n); }).join('') +
      '<span style="font-weight:800;color:#94a3b8;font-size:16px">+</span><span class="ball c4">' + LATEST.bonus + '</span></div>' +
      '<p class="latest-meta">1등 <b>' + LATEST.winners1 + '명</b> · 1인 약 <b>' + fmtPrize(LATEST.prize1) + '</b> · 자동 ' + LATEST.auto + ' / 수동 ' + LATEST.manual + ' / 반자동 ' + LATEST.semi + '</p>';

    $$('#stats-window button').forEach(function (b) { b.classList.toggle('active', +b.dataset.win === ui.statsWin); });

    var win = ui.statsWin;
    var winDraws = DRAWS.slice(0, win);
    var startEp = winDraws[winDraws.length - 1].episode;
    var hotList = (win === 10 ? HOT10 : HOT20).slice(0, 10);
    $('#stat-hot').innerHTML = hotList.map(function (x, i) {
      return '<span class="num-chip' + (i < 3 ? ' top' : '') + '">' + ballEl(x.num, true) + '<span class="cnt">' + x.count + '회</span></span>';
    }).join('');
    $('#stat-hot-src').textContent = '최근 ' + win + '회(' + startEp + '~' + LATEST.episode + '회) 당첨번호 6개 기준 · 보너스 제외 · 동점은 번호 작은 순';

    var coldList = COLD.slice(0, 10);
    $('#stat-cold').innerHTML = coldList.map(function (x, i) {
      return '<span class="num-chip' + (i < 3 ? ' top' : '') + '">' + ballEl(x.num, true) + '<span class="cnt">' + x.missing + '회 미출현</span></span>';
    }).join('');
    $('#stat-cold-src').textContent = '최근 ' + TOTAL + '회(' + L.oldestEpisode + '~' + L.latestEpisode + '회) 기준 · 한 번도 안 나온 번호는 ' + TOTAL + '회로 표시 · 동점은 번호 작은 순';

    $('#stats-foot').textContent = '출처: 동행복권 공식 회차결과 API(' + L.oldestEpisode + '~' + L.latestEpisode + '회, ' + L.fetchedAt.slice(0, 10) + ' 수집). 통계는 지난 결과를 정리한 참고 자료이며, 어떤 통계도 당첨 확률을 바꾸지 않아요.';

    renderDeep();
  }

  function renderDeep() {
    var unlocked = deepUnlocked();
    $('#deep-gate').classList.toggle('hidden', unlocked);
    $('#deep-body').classList.toggle('hidden', !unlocked);
    if (unlocked) { renderDeepBody(); return; }

    var title = $('#gate-title'), desc = $('#gate-desc'), btn = $('#btn-deep-trial'), quota = $('#gate-quota');
    if (state.plan === 'lite') {
      title.textContent = '심층 통계는 스탠다드부터 열려요';
      desc.textContent = '끝수 분석, 이웃수(직전 회차 ±1), 번호대 분포, 연번, 홀짝·고저, AC값과 합계는 스탠다드(월 2,900원) 플랜에 포함돼요.';
      btn.textContent = '스탠다드 플랜 보기';
      quota.textContent = '';
      btn.dataset.mode = 'paywall';
    } else if (state.plan === 'free') {
      var left = deepTrialLeft();
      if (left > 0) {
        title.textContent = '심층 통계 — 끝수 · 이웃수 · 구간 · AC';
        desc.textContent = '끝수 분석, 이웃수(직전 회차 ±1), 번호대 분포, 연번, 홀짝·고저, AC값과 합계를 무료로 주 3회 체험해 보세요.';
        btn.textContent = '심층 통계 체험하기 (무료 ' + left + '회 남음)';
        quota.textContent = '무료 체험은 매주 초기화 · 스탠다드 월 2,900원에 무제한';
        btn.dataset.mode = 'trial';
      } else {
        title.textContent = '이번 주 심층 통계 체험을 모두 사용했어요';
        desc.textContent = '스탠다드(월 2,900원 / 연 19,900원) 플랜에서 끝수·이웃수·구간·AC 통계와 필터 추천을 무제한으로 볼 수 있어요.';
        btn.textContent = '멤버십 보기';
        quota.textContent = '스탠다드 월 2,900원 · 연 19,900원 (반값)';
        btn.dataset.mode = 'paywall';
      }
    } else {
      title.textContent = '심층 통계는 스탠다드부터 열려요';
      desc.textContent = '스탠다드(월 2,900원) 플랜에 포함돼요.';
      btn.textContent = '플랜 보기';
      quota.textContent = '';
      btn.dataset.mode = 'paywall';
    }
  }

  function renderDeepBody() {
    var win = ui.statsWin;
    var winDraws = DRAWS.slice(0, win);
    var startEp = winDraws[winDraws.length - 1].episode;

    /* 끝수 */
    var ec = endsCounts(win);
    var mx = Math.max.apply(null, ec), mn = Math.min.apply(null, ec);
    var hiD = ec.map(function (v, i) { return v === mx ? i : -1; }).filter(function (i) { return i >= 0; });
    var loD = ec.map(function (v, i) { return v === mn ? i : -1; }).filter(function (i) { return i >= 0; });
    $('#stat-ends').innerHTML = ec.map(function (v, i) {
      var cls = (v === mx ? ' hi' : '') + (v === mn ? ' lo' : '');
      return '<div class="end-col' + cls + '"><span class="end-cnt">' + v + '</span><div class="end-bar" style="height:' + Math.max(5, Math.round(v / mx * 86)) + 'px"></div><span class="end-lab">' + i + '</span></div>';
    }).join('');
    $('#stat-ends-summary').innerHTML = '가장 많이 나온 끝수 <b>' + hiD.map(function (d) { return d + '끝'; }).join('·') + '</b> (' + mx + '회) · 가장 적은 끝수 <b>' + loD.map(function (d) { return d + '끝'; }).join('·') + '</b> (' + mn + '회)';
    $('#stat-ends-src').textContent = '최근 ' + win + '회(' + startEp + '~' + LATEST.episode + '회) 당첨번호 ' + (win * 6) + '개를 끝자리(0~9)로 나눈 횟수 · 보너스 제외';

    /* 이웃수 */
    $('#stat-neighbor-lead').innerHTML = '최신 <b>' + LATEST.episode + '회</b>(' + LATEST.numbers.join('·') + ')의 ±1에서 당첨번호를 뺀 <b>' + NEIGHBORS.length + '개</b>가 다음 회차 이웃수 후보예요.';
    $('#stat-neighbor-chips').innerHTML = NEIGHBORS.map(function (n) { return ballEl(n, true); }).join('');
    var nbMax = Math.max.apply(null, NEIGHBOR_HITS_20);
    $('#stat-neighbor-facts').innerHTML =
      '<div class="mini-stat"><span>직전 회차 적중</span><b>' + PREV_HIT.length + '개</b><small>' + PREV.episode + '회 이웃수 중 ' + (PREV_HIT.length ? PREV_HIT.join('·') : '없음') + '</small></div>' +
      '<div class="mini-stat"><span>최근 20회 평균</span><b>' + NEIGHBOR_AVG_20.toFixed(2) + '개</b><small>회차당 이웃수 적중</small></div>' +
      '<div class="mini-stat"><span>최근 20회 최다</span><b>' + nbMax + '개</b><small>' + NEIGHBOR_HITS_20.filter(function (x) { return x === nbMax; }).length + '개 회차에서</small></div>';

    /* 연번 + 구간 */
    var c10 = DRAWS.slice(0, 10).filter(function (d) { return consecPairs(d.numbers) > 0; }).length;
    var c20 = DRAWS.slice(0, 20).filter(function (d) { return consecPairs(d.numbers) > 0; }).length;
    var latestCp = consecPairs(LATEST.numbers);
    $('#stat-consec').innerHTML =
      '<div class="mini-stat"><span>최신 회차 연번</span><b>' + (latestCp ? latestCp + '쌍' : '없음') + '</b><small>' + LATEST.numbers.join('·') + '</small></div>' +
      '<div class="mini-stat"><span>최근 10회 연번 출현</span><b>' + c10 + '회 (' + (c10 * 10) + '%)</b><small>연속된 두 수 1쌍 이상</small></div>' +
      '<div class="mini-stat"><span>최근 20회 연번 출현</span><b>' + c20 + '회 (' + (c20 * 5) + '%)</b><small>연속된 두 수 1쌍 이상</small></div>';
    var segCounts = [0, 0, 0, 0, 0];
    winDraws.forEach(function (d) {
      d.numbers.forEach(function (v) { segCounts[Math.min(4, Math.floor((v - 1) / 10))]++; });
    });
    var segNames = ['1~10', '11~20', '21~30', '31~40', '41~45'];
    var segMax = Math.max.apply(null, segCounts);
    $('#stat-segment').innerHTML = segCounts.map(function (v, i) {
      var pct = (v / (win * 6) * 100).toFixed(1);
      return '<div class="seg-row"><span class="seg-name">' + segNames[i] + '</span><div class="seg-track"><div class="seg-fill" style="width:' + Math.round(v / segMax * 100) + '%"></div></div><span class="seg-val">' + v + '개 (' + pct + '%)</span></div>';
    }).join('');
    $('#stat-segment-src').textContent = '최근 ' + win + '회(' + startEp + '~' + LATEST.episode + '회) 당첨번호 ' + (win * 6) + '개의 번호대별 분포 · 41~45는 5개 번호 · 보너스 제외';

    /* 홀짝·고저 / AC·합계 */
    var oeLatest = oddCount(LATEST.numbers), lhLatest = lowCount(LATEST.numbers);
    var oeMode = modePattern(DRAWS.slice(0, 20).map(function (d) { return oddCount(d.numbers); }));
    var lhMode = modePattern(DRAWS.slice(0, 20).map(function (d) { return lowCount(d.numbers); }));
    var acLatest = acValue(LATEST.numbers);
    var acAvg = sumArr(ACS_20) / ACS_20.length;
    var acMin = Math.min.apply(null, ACS_20), acMax = Math.max.apply(null, ACS_20);
    var sumLatest = sumArr(LATEST.numbers);
    var sumMin = Math.min.apply(null, SUMS_20), sumMax = Math.max.apply(null, SUMS_20);
    $('#stat-oehl').innerHTML =
      '<div class="kv"><span>홀짝 (최신)</span><b>' + oeLatest + ' : ' + (6 - oeLatest) + '</b><small>홀 ' + oeLatest + '개 · 짝 ' + (6 - oeLatest) + '개</small></div>' +
      '<div class="kv"><span>홀짝 최근 20회 최다</span><b>' + oeMode.pat + '</b><small>' + oeMode.count + '회 · ' + oeMode.pct + '%</small></div>' +
      '<div class="kv"><span>고저 (최신)</span><b>' + lhLatest + ' : ' + (6 - lhLatest) + '</b><small>저(1~22) ' + lhLatest + ' · 고(23~45) ' + (6 - lhLatest) + '</small></div>' +
      '<div class="kv"><span>고저 최근 20회 최다</span><b>' + lhMode.pat + '</b><small>' + lhMode.count + '회 · ' + lhMode.pct + '%</small></div>' +
      '<div class="kv"><span>AC값 (최신)</span><b>' + acLatest + '</b><small>최근 20회 평균 ' + acAvg.toFixed(1) + ' · ' + acMin + '~' + acMax + '</small></div>' +
      '<div class="kv"><span>합계 (최신)</span><b>' + sumLatest + '</b><small>최근 20회 평균 ' + SUM_MEAN.toFixed(1) + ' · ' + sumMin + '~' + sumMax + '</small></div>';
    $('#stat-acsum-src').textContent = 'AC값 = 6개 번호의 서로 다른 두 수 차이 개수 − 5 (0~10, 클수록 번호가 고르게 퍼짐) · 합계는 6개 번호의 합 · 최근 20회 = ' + DRAWS[19].episode + '~' + LATEST.episode + '회 · 보너스 제외';
  }

  /* ───────────── 페이월 ───────────── */
  function openPaywall(reason) {
    ui.paywallReason = reason || '';
    renderPaywall();
    $('#paywall').classList.remove('hidden');
  }
  function closePaywall() { $('#paywall').classList.add('hidden'); }
  function renderPaywall() {
    $$('#pw-billing button').forEach(function (b) { b.classList.toggle('active', b.dataset.billing === ui.billing); });
    var y = ui.billing === 'year';
    $('#pw-tiers').innerHTML = PAID_ORDER.map(function (k) {
      var t = TIERS[k];
      var isPop = k === 'standard';
      var isCurrent = state.plan === k && (!NATIVE || !!state.sub);
      var yearlyPerMo = Math.round(t.yearly / 12).toLocaleString('ko-KR');
      var savePct = Math.round((1 - t.yearly / (t.monthly * 12)) * 100);
      var priceMain = y ? '연 ' + t.yearly.toLocaleString('ko-KR') + '원' : '월 ' + t.monthly.toLocaleString('ko-KR') + '원';
      var priceSub = y
        ? '월 환산 ' + yearlyPerMo + '원 · 월간 대비 ' + savePct + '%↓'
        : '매월 결제 · 연간 ' + t.yearly.toLocaleString('ko-KR') + '원 (' + savePct + '%↓)';
      var cta = NATIVE
        ? (isCurrent ? '현재 이용 중 ✓' : t.name + ' 구독하기 · ' + (y ? '연 ' + t.yearly.toLocaleString('ko-KR') + '원' : '월 ' + t.monthly.toLocaleString('ko-KR') + '원') + ' / 원스토어 결제')
        : (isCurrent ? '현재 데모 플랜 ✓' : t.name + '로 시작하기 (데모)');
      return '<div class="tier-card' + (isPop ? ' pop' : '') + (isCurrent ? ' current' : '') + '">' +
        (isPop ? '<span class="tier-badge">인기 · 추천 · 반값 기본 선택</span>' : '') +
        '<div class="tier-top"><div class="tier-name">' + t.name + '<small>' + t.games + '게임 / 주간</small></div>' +
        '<div class="tier-price"><b>' + priceMain + '</b><span>' + priceSub + '</span></div></div>' +
        '<ul class="tier-feats">' + TIER_FEATS[k].map(function (f) { return '<li>' + f + '</li>'; }).join('') + '</ul>' +
        '<button type="button" class="tier-cta" data-choose-tier="' + k + '">' + cta + '</button>' +
        '</div>';
    }).join('');
    var proto = $('#pw-prototype');
    if (proto) {
      proto.textContent = NATIVE
        ? '원스토어 계정으로 결제되는 정기 구독이에요. 다음 결제일 전에 해지하면 다음 결제일부터 청구되지 않아요.'
        : '프로토타입 화면이에요. 실제 결제는 이루어지지 않고, 버튼을 누르면 이 기기에서 데모로 플랜이 켜져요.';
    }
    var manage = $('#pw-manage');
    if (manage) {
      if (NATIVE && state.sub) {
        manage.classList.remove('hidden');
        $('#pw-manage-title').textContent = curTier().name + ' 구독 중' + (state.sub.canceled ? ' (해지 예정)' : '');
        $('#pw-manage-sub').textContent = (state.sub.expiry ? (state.sub.canceled ? '이용 가능 기한 ' : '다음 결제일 ') + fmtSubDate(state.sub.expiry) + ' · ' : '') + '원스토어 정기결제';
      } else manage.classList.add('hidden');
    }
  }
  function chooseTier(k) {
    if (!TIERS[k]) return;
    if (NATIVE) {
      if (state.plan === k && state.sub) { closePaywall(); toast('이미 ' + TIERS[k].name + ' 구독을 이용 중이에요'); return; }
      var pid = productIdFor(k, ui.billing);
      toast('원스토어 결제 화면을 여는 중…');
      try { window.OneStoreBridge.purchaseSubscription(pid); }
      catch (e) { toast('결제 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.'); }
      return;
    }
    if (state.plan === k) { closePaywall(); toast('이미 ' + TIERS[k].name + ' 데모를 쓰고 있어요'); return; }
    state.plan = k;
    saveState();
    closePaywall();
    renderAll();
    toast(TIERS[k].name + ' 데모가 켜졌어요 — 이번 주 ' + TIERS[k].games + '게임');
  }

  /* ───────────── 원스토어 구독 결과 (Android 네이티브 → JS 콜백) ───────────── */
  function applyNativePurchases(payload) {
    if (!payload || !payload.ok) return;
    var list = payload.purchases || [];
    var now = Date.now();
    var best = null;
    list.forEach(function (p) {
      var tier = PRODUCT_PLAN[p.productId];
      if (!tier) return;
      var exp = p.expiryTimeMillis || 0;
      var recurring = (p.recurringState === undefined || p.recurringState === null) ? 0 : p.recurringState;
      var usable = (recurring === 0) || (exp > now) || (exp === 0 && p.purchaseState === 0);
      if (!usable) return;
      if (!best || exp > (best.expiryTimeMillis || 0)) best = p;
    });
    var prevPlan = state.plan;
    if (best) {
      var newTier = PRODUCT_PLAN[best.productId];
      state.sub = {
        productId: best.productId, tier: newTier, expiry: best.expiryTimeMillis || 0,
        autoRenewing: best.recurringState === 0, canceled: best.recurringState === 1,
        orderId: best.orderId || ''
      };
      state.plan = newTier;
      saveState();
      if (prevPlan !== newTier) { renderAll(); toast(TIERS[newTier].name + ' 구독이 적용됐어요'); }
      else renderHeader();
    } else if (state.sub || state.plan !== 'free') {
      state.sub = null;
      state.plan = 'free';
      saveState();
      renderAll();
      toast('이용 중인 구독이 없어 무료 체험으로 돌아갔어요');
    }
    var pw = $('#paywall');
    if (pw && !pw.classList.contains('hidden')) renderPaywall();
  }
  window.onOneStoreReady = function (info) { window.__osReady = true; };
  window.onOneStorePurchasesUpdated = function (payload) { applyNativePurchases(payload); };
  window.onOneStorePurchaseResult = function (payload) {
    if (!payload) return;
    if (payload.ok) {
      toast('결제가 완료됐어요 · 구독을 확인하는 중…');
      setTimeout(function () { if (NATIVE) { try { window.OneStoreBridge.refreshPurchases(); } catch (e) { } } }, 700);
    } else if (payload.error === 'USER_CANCELED') {
      toast('결제를 취소했어요');
    } else if (payload.error === 'RESULT_NEED_LOGIN') {
      toast('원스토어 로그인이 필요해요. 다시 시도해 주세요');
    } else if (payload.error === 'RESULT_NEED_UPDATE') {
      toast('원스토어 서비스 업데이트가 필요해요');
    } else {
      toast('결제를 완료하지 못했어요' + (payload.message ? ' · ' + payload.message : ''));
    }
  };

  /* ───────────── 카운트다운 ───────────── */
  function nextLottoClose() {
    var now = Date.now();
    var t = Date.parse(DRAWS[0].date + 'T20:00:00+09:00');
    var ep = DRAWS[0].episode;
    while (t <= now) { t += 7 * 86400e3; ep += 1; }
    return { close: t, draw: t + 35 * 60000, episode: ep };
  }
  function nextPensionDraw() {
    var now = Date.now();
    var t = Date.parse(P_LATEST.date + 'T19:05:00+09:00');
    var ep = P.latestEpisode;
    while (t <= now) { t += 7 * 86400e3; ep += 1; }
    return { draw: t, close: t - (2 * 3600 + 5 * 60) * 1000, episode: ep };
  }
  function fmtDur(ms) {
    if (ms <= 0) return '00:00:00';
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return (d > 0 ? 'D-' + d + ' ' : '') + pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
  }
  function tickCountdowns() {
    var now = Date.now();
    var lc = nextLottoClose();
    $('#lotto-ep-badge').textContent = lc.episode + '회';
    $('#lotto-countdown').textContent = '판매 마감까지 ' + fmtDur(lc.close - now);
    var pd = nextPensionDraw();
    $('#pen-ep-badge').textContent = pd.episode + '회';
    $('#pen-dday').textContent = pd.episode + '회 추첨까지 ' + fmtDur(pd.draw - now);
    $('#pen-countdown').textContent = fmtDur(pd.draw - now);
    $('#pen-close-countdown').textContent = fmtDur(pd.close - now);
  }

  /* ───────────── 이벤트 연결 ───────────── */
  function bindEvents() {
    $$('#tabbar button').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });
    $('#plan-chip').addEventListener('click', function () { openPaywall('chip'); });
    $('#logic-toggle').addEventListener('click', function () {
      var d = $('#logic-detail');
      var hidden = d.classList.toggle('hidden');
      this.textContent = hidden ? '자세히' : '접기';
      this.setAttribute('aria-expanded', String(!hidden));
    });

    $$('#filters .filter-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!canFilter()) { openPaywall('filter'); return; }
        var k = b.dataset.filter;
        state.filters[k] = !state.filters[k];
        saveState();
        renderLottoTier();
        if (ui.lottoResults) { makeLottoResults(state.lottoCount); renderLottoResults(); }
        toast(state.filters[k] ? '필터를 켰어요 — 다음 추천부터 적용돼요' : '필터를 껐어요');
      });
    });

    $$('#game-tier button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.lottoCount = +b.dataset.count;
        saveState();
        renderLottoTier();
        makeLottoResults(state.lottoCount);
        renderLottoResults();
        if (!canCount(state.lottoCount)) toast(state.lottoCount + '게임은 ' + TIERS[tierForGames(state.lottoCount)].name + ' 플랜에서 전체 공개돼요');
      });
    });
    $('#btn-generate').addEventListener('click', doGenerateLotto);

    $('#lotto-results').addEventListener('click', function (e) {
      var t = e.target.closest('[data-open-paywall]');
      if (t) { openPaywall('locked'); return; }
      var c = e.target.closest('[data-copy-lotto]');
      if (c && ui.lottoResults) {
        var g = ui.lottoResults.sets[+c.dataset.copyLotto];
        copyText(g.nums.join(', '), '게임 ' + 'ABCDEFGHIJKLMNOPQRST'.charAt(+c.dataset.copyLotto) + ' 번호를 복사했어요');
        return;
      }
      var s = e.target.closest('[data-save-lotto]');
      if (s && ui.lottoResults) {
        var idx = +s.dataset.saveLotto, gg = ui.lottoResults.sets[idx];
        var key = gg.nums.join(',');
        if (state.savedLotto.some(function (x) { return x.key === key; })) { toast('이미 저장한 번호예요'); return; }
        state.savedLotto.unshift({ key: key, nums: gg.nums, evidence: gg.evidence, meta: gg.meta, episode: WEEK_KEY });
        saveState(); renderLottoResults(); renderSavedLotto();
        toast('저장했어요 — 저장한 번호 ' + state.savedLotto.length + '게임');
      }
    });
    $('#saved-lotto-list').addEventListener('click', function (e) {
      var c = e.target.closest('[data-copy-saved]');
      if (c) { var it = state.savedLotto.find(function (x) { return x.key === c.dataset.copySaved; }); if (it) copyText(it.nums.join(', '), '번호를 복사했어요'); return; }
      var d = e.target.closest('[data-del-saved]');
      if (d) { state.savedLotto = state.savedLotto.filter(function (x) { return x.key !== d.dataset.delSaved; }); saveState(); renderLottoResults(); renderSavedLotto(); toast('저장한 번호를 삭제했어요'); }
    });

    /* 연금복권 */
    $('#pen-jo').addEventListener('change', function () { state.penOpts.jo = this.value; saveState(); });
    $('#pen-end').addEventListener('change', function () { state.penOpts.end = this.value; saveState(); });
    $('#pen-nodupe').addEventListener('click', function () {
      state.penOpts.nodupe = !state.penOpts.nodupe; saveState(); renderPensionTier();
    });
    $('#pen-nocon').addEventListener('click', function () {
      state.penOpts.nocon = !state.penOpts.nocon; saveState(); renderPensionTier();
    });
    $$('#pen-tier button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.penSets = +b.dataset.sets; saveState(); renderPensionTier();
        makePensionResults(generatePensionSets(state.penSets, state.penOpts));
        renderPensionResults();
        if (!canSets(state.penSets)) toast(state.penSets + '조합은 ' + TIERS[tierForSets(state.penSets)].name + ' 플랜에서 전체 공개돼요');
      });
    });
    $('#btn-pen-generate').addEventListener('click', doGeneratePension);
    $('#pen-results').addEventListener('click', function (e) {
      var t = e.target.closest('[data-open-paywall]');
      if (t) { openPaywall('locked'); return; }
      var c = e.target.closest('[data-copy-pen]');
      if (c && ui.penResults) {
        var g = ui.penResults.sets[+c.dataset.copyPen];
        var txt = (g.joMode === 'set' ? '1~5조 세트 ' : g.jo + '조 ') + g.digits;
        copyText(txt, '연금복권 번호를 복사했어요');
        return;
      }
      var s = e.target.closest('[data-save-pen]');
      if (s && ui.penResults) {
        var gg = ui.penResults.sets[+s.dataset.savePen];
        var joBadge = gg.joMode === 'set' ? '1~5조' : gg.jo + '조';
        var key = gg.digits + '|' + joBadge;
        if (state.savedPension.some(function (x) { return x.key === key; })) { toast('이미 저장한 번호예요'); return; }
        state.savedPension.unshift({ key: key, joBadge: joBadge, digits: gg.digits, evidence: gg.evidence, episode: WEEK_KEY });
        saveState(); renderPensionResults(); renderSavedPension();
        toast('저장했어요 — 저장한 연금복권 ' + state.savedPension.length + '조합');
      }
    });
    $('#saved-pen-list').addEventListener('click', function (e) {
      var c = e.target.closest('[data-copy-savedpen]');
      if (c) { var it = state.savedPension.find(function (x) { return x.key === c.dataset.copySavedpen; }); if (it) copyText(it.joBadge + ' ' + it.digits, '연금복권 번호를 복사했어요'); return; }
      var d = e.target.closest('[data-del-savedpen]');
      if (d) { state.savedPension = state.savedPension.filter(function (x) { return x.key !== d.dataset.delSavedpen; }); saveState(); renderPensionResults(); renderSavedPension(); toast('저장한 번호를 삭제했어요'); }
    });

    /* 타이밍 */
    $('#alerts-list').addEventListener('click', function (e) {
      var sw = e.target.closest('[data-alert-toggle]');
      if (!sw) return;
      var k = sw.dataset.alertToggle;
      state.alerts[k].on = !state.alerts[k].on;
      saveState(); renderAlerts();
    });
    $('#alerts-list').addEventListener('change', function (e) {
      var inp = e.target.closest('[data-alert-time]');
      if (!inp) return;
      var k = inp.dataset.alertTime;
      if (inp.value) { state.alerts[k].time = inp.value; saveState(); toast(ALERT_META[k].title + ' 알림을 ' + inp.value + '로 바꿨어요'); }
    });
    $('#btn-ics').addEventListener('click', downloadICS);
    $('#btn-notify').addEventListener('click', function () {
      if (NATIVE) {
        toast('알림은 캘린더(.ics)로 받아 캘린더 앱 알림을 쓰는 방식이에요');
        $('#ics-status').textContent = '“캘린더(.ics)로 받기”를 누르면 매주 반복 일정으로 캘린더 앱에 넣어 드려요. (알림 10분 전)';
        return;
      }
      if (!('Notification' in window)) { toast('이 브라우저는 알림을 지원하지 않아요'); return; }
      var done = false;
      function fin(msg) { if (done) return; done = true; toast(msg); }
      try {
        var p = Notification.requestPermission(function (perm) {
          if (perm === 'granted') { fin('알림 권한을 허용했어요. 실제 예약 알림은 앱 출시 후 기기 알림으로 동작해요'); $('#ics-status').textContent = '알림 권한이 허용돼 있어요. 프로토타입에서는 캘린더(.ics) 파일로 일정을 받아 보세요.'; }
          else fin('알림 권한이 허용되지 않았어요. 캘린더(.ics) 파일을 대신 써 보세요.');
        });
        if (p && p.then) p.then(function (perm) {
          if (perm === 'granted') { fin('알림 권한을 허용했어요. 실제 예약 알림은 앱 출시 후 기기 알림으로 동작해요'); $('#ics-status').textContent = '알림 권한이 허용돼 있어요. 프로토타입에서는 캘린더(.ics) 파일로 일정을 받아 보세요.'; }
          else fin('알림 권한이 허용되지 않았어요. 캘린더(.ics) 파일을 대신 써 보세요.');
        });
        setTimeout(function () { fin('알림 권한 응답을 기다리고 있어요. 캘린더(.ics) 파일을 대신 써 보세요.'); }, 1500);
      } catch (err) { fin('알림 권한을 요청하지 못했어요. 캘린더(.ics) 파일을 대신 써 보세요.'); }
    });
    $('#btn-reset').addEventListener('click', function () {
      try { localStorage.removeItem(STORE_KEY); } catch (e) { }
      state = clone(DEFAULT_STATE);
      state.weekKey = WEEK_KEY;
      ui.lottoResults = null; ui.penResults = null; ui.deepRevealed = false; ui.statsWin = 20; ui.billing = 'year';
      saveState();
      previews();
      renderAll();
      if (NATIVE) {
        toast('저장값을 초기화했어요');
        try { window.OneStoreBridge.refreshPurchases(); } catch (e) { }
      } else toast('데모 상태를 초기화했어요');
    });

    /* 통계 */
    $$('#stats-window button').forEach(function (b) {
      b.addEventListener('click', function () { ui.statsWin = +b.dataset.win; renderStats(); });
    });
    $('#btn-deep-trial').addEventListener('click', function () {
      var mode = this.dataset.mode;
      if (mode === 'trial' && state.plan === 'free' && deepTrialLeft() > 0) {
        state.deepUsed += 1; ui.deepRevealed = true; saveState();
        renderStats();
        toast('심층 통계를 열었어요 · 이번 주 무료 체험 ' + deepTrialLeft() + '회 남음');
      } else {
        openPaywall('deep');
      }
    });
    $('#btn-use-filters').addEventListener('click', function () {
      if (!canFilter()) { openPaywall('filter'); return; }
      state.filters.hot = true; state.filters.cold = true; state.filters.neighbor = true;
      saveState();
      makeLottoResults(state.lottoCount);
      switchTab('lotto');
      renderLottoTier();
      renderLottoResults();
      toast('다출현·장기 미출현·이웃수 필터를 켜고 번호를 다시 뽑았어요');
    });

    /* 페이월 */
    $('#pw-close').addEventListener('click', closePaywall);
    $('.pw-backdrop').addEventListener('click', closePaywall);
    $('#pw-billing').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-billing]');
      if (!b) return;
      ui.billing = b.dataset.billing;
      renderPaywall();
    });
    $('#pw-tiers').addEventListener('click', function (e) {
      var b = e.target.closest('[data-choose-tier]');
      if (b) chooseTier(b.dataset.chooseTier);
    });
    var mbtn = $('#pw-manage-btn');
    if (mbtn) mbtn.addEventListener('click', function () {
      if (!NATIVE) return;
      try { window.OneStoreBridge.openSubscriptionManagement(); } catch (e) { }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePaywall(); });
  }

  /* ───────────── 전체 렌더 ───────────── */
  function previews() {
    if (!ui.lottoResults) { makeLottoResults(state.lottoCount); }
    if (!ui.penResults) { makePensionResults(generatePensionSets(state.penSets, state.penOpts)); }
  }
  function renderAll() {
    renderHeader();
    renderLottoTier();
    renderLottoResults();
    renderSavedLotto();
    renderPensionTier();
    renderPensionResults();
    renderSavedPension();
    renderAlerts();
    renderStats();
    tickCountdowns();
  }

  /* ───────────── 시작 ───────────── */
  renderLottoStatic();
  renderPensionLatest();
  renderDowBars();
  bindEvents();
  previews();
  renderAll();
  setInterval(tickCountdowns, 1000);

  /* ───────────── Android 앱 시작 처리 ───────────── */
  if (NATIVE) {
    var ttl = $('#tools-title'), tds = $('#tools-desc'), breset = $('#btn-reset');
    if (ttl) ttl.textContent = '데이터 초기화';
    if (tds) tds.textContent = '저장한 번호 · 필터 · 알림 설정은 이 기기에만 저장돼요. 아래 버튼은 이 기기의 저장값만 지워요. (구독은 그대로 유지돼요)';
    if (breset) breset.textContent = '저장값 초기화';
    var bnoti = $('#btn-notify');
    if (bnoti) bnoti.textContent = '알림 안내';
    try { window.OneStoreBridge.refreshPurchases(); } catch (e) { }
  }
  // 안드로이드 뒤로가기: 페이월 닫기 → 첫 탭으로 → 앱 종료
  window.LPNBack = function () {
    var pw = document.getElementById('paywall');
    if (pw && !pw.classList.contains('hidden')) { closePaywall(); return 'closed'; }
    if (ui.tab !== 'lotto') { switchTab('lotto'); return 'tab'; }
    return 'root';
  };

  // QA/디버그용 (프로토타입 확인 전용)
  window.__LPN = {
    state: function () { return state; },
    stats: function () {
      return { SUM_MEAN: SUM_MEAN, SUM_MIN: SUM_MIN, SUM_MAX: SUM_MAX, HOT_TOP10_20: HOT20.slice(0, 10), HOT_TOP10_10: HOT10.slice(0, 10), COLD_TOP10: COLD.slice(0, 10), NEIGHBORS: NEIGHBORS, PREV_HIT: PREV_HIT, NEIGHBOR_AVG_20: NEIGHBOR_AVG_20, LATEST: LATEST, TOTAL: TOTAL };
    },
    analyze: analyzeSet,
    generate: generateLottoSets,
    buildICS: buildICS,
    native: NATIVE,
    applyPurchases: applyNativePurchases,
    ui: ui
  };
})();
