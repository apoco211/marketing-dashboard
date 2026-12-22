/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 빌더스튜디오랩 · Builder-a4u 마케팅 성과 대시보드 — Apps Script 추가 코드
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ■ 기존 마스터 시트(📦 수주·포트폴리오 마스터 시트)
 *     ID: YOUR_SPREADSHEET_ID (아래 DASHBOARD_CONFIG.SPREADSHEET_ID에 본인 시트 ID를 넣으세요)
 *   에 아래 4개 탭을 자동으로 준비해서 사용합니다.
 *     · 퍼널유입로그 : builder-studio-lab 방문·이탈 추적 이벤트 (append 전용)
 *     · 외부지표     : 날짜 × 플랫폼(블로그/지식iN/유튜브) 조회수 (upsert)
 *     · 역방향일지   : 일일 역방향 10건 상태 (upsert, 선택)
 *     · 플랫폼성과   : 크몽·숨고·당근 지표 + 상담·계약·수주 금액·지출·순수익 + 진단 메모 (upsert)
 *   기존 `상담접수` 탭은 읽기만 합니다(최근 상담 신청 목록 · 선시안/수주 전환율).
 *   기존 탭 이름·컬럼은 그대로 두고, 새 탭만 같은 머리글 스타일(한글 컬럼명)로 붙습니다.
 *
 * ■ 붙이는 방법 (둘 중 하나)
 *   [A] 기존 bsl-consult-form 스크립트에 추가 — 권장 (기존 ENDPOINT URL 그대로 사용)
 *       1. 이 파일 전체를 기존 프로젝트에 새 .gs 파일로 붙여넣는다.
 *       2. 맨 위 1번 라우터의 "단독 배포용 doGet/doPost" 두 함수는 복사하지 않는다(중복 방지).
 *       3. 기존 doGet(e) 맨 앞에:
 *            var dashRes = dashboardHandleGet_(e);
 *            if (dashRes) return dashRes;
 *       4. 기존 doPost(e)에서 body(JSON.parse 결과)를 만든 직후 맨 앞에:
 *            if (isTrackPayload_(body)) return handleTrack_(body);
 *          (아직 body를 안 만들었다면  var body = parsePayload_(e);  사용)
 *       5. 기존 doPost가 상담접수 외 payload(action: 'external'/'reverse')를
 *          만나면 무시하도록, 또는 아래처럼 한 줄을 추가한다:
 *            var dashPost = dashboardHandlePost_(body);
 *            if (dashPost) return dashPost;
 *          (dashboardHandlePost_ 는 내부에서 track 도 처리하므로 4·5를 한 줄로 합쳐도 됨)
 *   [B] 새 Apps Script 프로젝트로 단독 배포
 *       이 파일 전체를 붙여넣고 웹앱으로 배포(실행: 나, 액세스: 모든 사용자)한다.
 *       · 방문·이탈 추적(track.js)도 같은 곳으로 보내려면 track.js의 ENDPOINT를
 *         새 /exec 주소로 바꾸거나, 기존 스크립트에 handleTrack_ 만 붙인다.
 *
 * ■ PIN
 *   Apps Script → 프로젝트 설정 → 스크립트 속성에  DASHBOARD_PIN = 원하는 PIN
 *   을 넣으면 그 값으로 검증합니다. 속성이 없으면 PIN 검증은 항상 거부됩니다(기본 PIN 없음).
 *   · GET  ?action=dashboard&pin=<DASHBOARD_PIN>&days=7&date=2026-12-17
 *   · GET  ?action=ping&pin=<DASHBOARD_PIN>
 *   · POST { action:"external", pin, date, values:{blog,kin,youtube}, memo }
 *   · POST { action:"reverse",  pin, date, item:{seq,channel,type,target,url,status,memo} }
 *   · POST { action:"platform", pin, date, item:{platform,status,memo,metrics,rows,biz} }  ← 플랫폼성과 upsert
 *   · POST { action:"blogcheck", pin, checkedAt, items:[{title,url,published,status}] }  ← 블로그노출 탭 전체 갱신
 *          (status: '정상' | '누락의심' | '반영중' — check.sh 0토큰 정기점검이 보냄)
 *   · GET  ?action=dashboard... 응답 data.blogExposure 에 블로그노출 탭 내용 포함
 *   · GET  ?action=contentplan&pin=<DASHBOARD_PIN>  ← 콘텐츠플랜(실행 플래너) 탭만 조회
 *   · GET  ?action=dashboard... 응답 data.contentPlan 에 콘텐츠플랜 탭 내용 포함
 *   · POST { eventType:"track", event, sessionId, src, step, path, ts, ... }  ← 추적(track.js)
 *          추적 요청은 상담 행을 만들지 않고 메일도 보내지 않습니다.
 *
 * ■ 응답 형식
 *   { ok:true, data:{ ... } }  /  { ok:false, code:"bad_pin", message:"..." }
 * ═══════════════════════════════════════════════════════════════════════════
 */

var DASHBOARD_CONFIG = {
  SPREADSHEET_ID: 'YOUR_SPREADSHEET_ID',
  LOG_SHEET: '퍼널유입로그',
  EXTERNAL_SHEET: '외부지표',
  REVERSE_SHEET: '역방향일지',
  PLATFORM_SHEET: '플랫폼성과',
  CONSULT_SHEET: '상담접수',
  BLOG_SHEET: '블로그노출',
  CONTENT_PLAN_SHEET: '콘텐츠플랜',
  TZ: 'Asia/Seoul',
  PIN_PROPERTY: 'DASHBOARD_PIN',
  DEFAULT_PIN: '',
  REVERSE_GOAL: 10,
  STEP_LABELS: ['앱 종류 선택', '불편한 점 선택', '가게·상황 4문항', '이름·연락처 입력']
};

/* 새 탭 머리글 — 기존 `상담접수` 탭과 같은 한글 컬럼명 스타일 */
var LOG_HEADERS = ['기록일시', '이벤트', '단계', '세션ID', '유입채널', 'UTM소스', 'UTM매체', 'UTM캠페인', '페이지', '경로', '유입경로', '체류ms', '사유', '부가정보', '이벤트키'];
var EXTERNAL_HEADERS = ['날짜', '플랫폼', '조회수', '메모', '갱신시각'];
var REVERSE_HEADERS = ['날짜', '순번', '채널', '유형', '대상', 'URL', '상태', '처리시각', '메모'];
/* 블로그노출: apoco21 네이버 블로그 최근 글의 검색 노출 점검 결과 (0토큰 check.sh 가 POST action:blogcheck 로 갱신) */
var BLOG_HEADERS = ['제목', 'URL', '발행일', '노출상태', '최근점검일'];
var BLOG_STATUSES = ['정상', '누락의심', '반영중'];
/* 콘텐츠플랜: 실행 플래너(📅) — 한 행 = 할 일 하나. 상태 표준: 완료/진행중/대기/보류/예정 */
var CONTENT_PLAN_HEADERS = ['id', '카테고리', '항목', '상태', '담당', '갱신시각', '링크', '비고'];
var CONTENT_PLAN_STATUSES = ['완료', '진행중', '대기', '보류', '예정'];
/* 플랫폼성과: 한 행 = 날짜 × 플랫폼 × 상품(크몽 P1~P3). 상품 칸이 빈 행이 플랫폼 요약 행(지표·실적·메모). */
var PLATFORM_HEADERS = ['날짜', '플랫폼', '상품', '노출', '클릭', '비즈머니', '문의', '받은요청', '매칭', '고객열람', '답장', '잔여캐시', '프로필조회', '채팅문의', '단골', '지역광고', '상태', '진단메모', '상담', '계약', '수주금액', '지출', '순수익', '갱신시각'];
var PLATFORM_ORDER = ['kmong', 'soomgo', 'daangn'];
var PLATFORM_LABELS_ = { kmong: '크몽', soomgo: '숨고', daangn: '당근' };
var PLATFORM_KEY_ALIASES_ = {
  '크몽': 'kmong', kmong: 'kmong', 'kmong.com': 'kmong',
  '숨고': 'soomgo', soomgo: 'soomgo', 'soomgo.com': 'soomgo',
  '당근': 'daangn', daangn: 'daangn', '당근마켓': 'daangn', 'daangn.com': 'daangn'
};
var PLATFORM_METRIC_COLS_ = {
  kmong: { exposure: 3, clicks: 4, budget: 5, inquiries: 6 },
  soomgo: { received: 7, matched: 8, viewed: 9, replied: 10, cash: 11 },
  daangn: { profileViews: 12, chats: 13, regulars: 14, adSpent: 15 }
};

var PLATFORM_TO_KEY = { '블로그': 'blog', 'blog': 'blog', 'naver_blog': 'blog', '지식iN': 'kin', '지식in': 'kin', 'kin': 'kin', '유튜브': 'youtube', 'youtube': 'youtube', 'yt': 'youtube' };
var KEY_TO_PLATFORM = { blog: '블로그', kin: '지식iN', youtube: '유튜브' };

/* ═══════════════════════════════════════════════════════════════════════════
   1. 라우터 (기존 스크립트에 붙일 때는 이 두 함수를 복사하지 말 것)
   ═══════════════════════════════════════════════════════════════════════════ */
function doGet(e) {
  var res = dashboardHandleGet_(e);
  if (res) return res;
  return jsonOut_({ ok: false, code: 'unknown_action', message: '지원하지 않는 action 입니다.' });
}

function doPost(e) {
  var body = parsePayload_(e);
  if (isTrackPayload_(body)) return handleTrack_(body);
  var res = dashboardHandlePost_(body);
  if (res) return res;
  return jsonOut_({ ok: false, code: 'unknown_action', message: '지원하지 않는 action 입니다.' });
}

/* ═══════════════════════════════════════════════════════════════════════════
   2. GET — 대시보드 조회 / 핑
   ═══════════════════════════════════════════════════════════════════════════ */
/**
 * 기존 doGet(e) 맨 앞에서 호출. 대시보드 요청이 아니면 null.
 */
function dashboardHandleGet_(e) {
  var p = (e && e.parameter) || {};
  var action = String(p.action || '');
  if (action !== 'ping' && action !== 'dashboard' && action !== 'contentplan') return null;

  if (!checkDashboardPin_(p.pin)) {
    return jsonOut_({ ok: false, code: 'bad_pin', message: 'PIN이 일치하지 않습니다.' });
  }
  if (action === 'ping') {
    return jsonOut_({ ok: true, data: { service: 'marketing-dashboard', time: new Date().toISOString() } });
  }
  if (action === 'contentplan') {
    try {
      return jsonOut_({ ok: true, data: readContentPlan_() });
    } catch (err) {
      return jsonOut_({ ok: false, code: 'contentplan_error', message: String((err && err.message) || err) });
    }
  }
  var days = (p.days === undefined || p.days === '') ? 7 : Number(p.days);
  if (!isFinite(days) || days < 0) days = 7;
  if (days > 365) days = 365;
  var dateParam = /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || '')) ? String(p.date) : '';
  try {
    return jsonOut_({ ok: true, data: buildDashboard_(days, dateParam) });
  } catch (err) {
    return jsonOut_({ ok: false, code: 'dashboard_error', message: String((err && err.message) || err) });
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   3. POST — 추적(track) · 외부지표 · 역방향 상태
   ═══════════════════════════════════════════════════════════════════════════ */
/**
 * 기존 doPost(e)에서 body(JSON.parse 결과)를 만든 직후 호출.
 * 대시보드/추적 요청이 아니면 null.
 */
function dashboardHandlePost_(body) {
  if (!body || typeof body !== 'object') return null;
  if (isTrackPayload_(body)) return handleTrack_(body);
  var action = String(body.action || '');
  if (action !== 'external' && action !== 'reverse' && action !== 'platform' && action !== 'blogcheck') return null;
  if (!checkDashboardPin_(body.pin)) {
    return jsonOut_({ ok: false, code: 'bad_pin', message: 'PIN이 일치하지 않습니다.' });
  }
  if (action === 'external') return saveExternal_(body);
  if (action === 'platform') return savePlatform_(body);
  if (action === 'blogcheck') return saveBlogCheck_(body);
  return saveReverse_(body);
}

/* ── 3-1. 추적 이벤트 → 퍼널유입로그 ─────────────────────────────────── */
function isTrackPayload_(body) {
  if (!body || typeof body !== 'object') return false;
  return body.eventType === 'track' || body.type === 'track' || body.action === 'track';
}

/**
 * builder-studio-lab assets/track.js 가 보내는 그대로 받는다.
 *   { eventType:"track", event:"page_view|funnel_step|funnel_drop|kakao_click|lead_submit",
 *     sessionId, page, path, referrer, src, utm_source, utm_medium, utm_campaign, ts,
 *     step?, reason?, dwellMs?, href?, label?, target?, viewport?, form?, product?, choice?, pain?, ... }
 * 상담접수 탭에는 아무것도 쓰지 않고, 메일도 보내지 않는다.
 */
function handleTrack_(body) {
  try {
    var event = String(body.event || body.event_name || '').slice(0, 40);
    if (!event) return jsonOut_({ ok: false, code: 'bad_event', message: 'event 값이 필요합니다.' });

    var tsRaw = body.ts ? new Date(body.ts) : new Date();
    var tsIso = isNaN(tsRaw.getTime()) ? new Date().toISOString() : tsRaw.toISOString();
    var sessionId = String(body.sessionId || '').slice(0, 60);
    var step = (body.step === undefined || body.step === null || body.step === '') ? '' : (Number(body.step) || '');
    var dedupeKey = [sessionId, event, step, tsIso].join('|');
    var cacheKey = 'mdtrk:' + md5Hex_(dedupeKey);

    var cache = CacheService.getScriptCache();
    if (cache.get(cacheKey)) {
      return jsonOut_({ ok: true, duplicate: true });
    }
    cache.put(cacheKey, '1', 21600); // 6시간 안에 같은 비컨이 또 오면 무시

    var extra = {};
    var keys = ['dwellMs', 'reason', 'href', 'label', 'target', 'viewport', 'form', 'product', 'choice', 'pain', 'maxStep', 'entry', 'utm_content'];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (body[k] !== undefined && body[k] !== null && body[k] !== '') extra[k] = body[k];
    }

    var sheet = ensureSheet_(DASHBOARD_CONFIG.LOG_SHEET, LOG_HEADERS);
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      sheet.appendRow([
        tsIso,
        event,
        step,
        sessionId,
        String(body.src || '').slice(0, 80),
        String(body.utm_source || '').slice(0, 80),
        String(body.utm_medium || '').slice(0, 80),
        String(body.utm_campaign || '').slice(0, 100),
        String(body.page || '').slice(0, 80),
        String(body.path || '').slice(0, 160),
        String(body.referrer || '').slice(0, 300),
        (body.dwellMs === undefined || body.dwellMs === null) ? '' : (Number(body.dwellMs) || 0),
        String(body.reason || '').slice(0, 60),
        JSON.stringify(extra),
        dedupeKey
      ]);
    } finally {
      lock.releaseLock();
    }
    return jsonOut_({ ok: true });
  } catch (err) {
    return jsonOut_({ ok: false, code: 'track_error', message: String((err && err.message) || err) });
  }
}

/* ── 3-2. 외부지표 저장 (날짜 × 플랫폼 upsert) ────────────────────────── */
function saveExternal_(body) {
  try {
    var date = String(body.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return jsonOut_({ ok: false, code: 'bad_date', message: '날짜는 YYYY-MM-DD 형식이어야 합니다.' });
    }
    var v = body.values || body;
    var vals = {
      blog: Math.max(0, Math.round(Number(v.blog !== undefined ? v.blog : v['블로그']) || 0)),
      kin: Math.max(0, Math.round(Number(v.kin !== undefined ? v.kin : v['지식iN']) || 0)),
      youtube: Math.max(0, Math.round(Number(v.youtube !== undefined ? v.youtube : v['유튜브']) || 0))
    };
    var memo = String(body.memo === undefined ? (v.memo || '') : body.memo).slice(0, 60);
    var nowIso = new Date().toISOString();

    var sheet = ensureSheet_(DASHBOARD_CONFIG.EXTERNAL_SHEET, EXTERNAL_HEADERS);
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var lastRow = Math.max(1, sheet.getLastRow());
      var values = sheet.getRange(1, 1, lastRow, EXTERNAL_HEADERS.length).getValues();
      var found = {};
      for (var r = 1; r < values.length; r++) {
        var dStr = normalizeDateCell_(values[r][0]);
        if (dStr !== date) continue;
        var plat = String(values[r][1] || '').trim();
        var key = PLATFORM_TO_KEY[plat];
        if (key) found[key] = r + 1; // 1-based row
      }
      var keys = ['blog', 'kin', 'youtube'];
      for (var k = 0; k < keys.length; k++) {
        var kk = keys[k];
        var platName = KEY_TO_PLATFORM[kk];
        if (found[kk]) {
          sheet.getRange(found[kk], 3, 1, 3).setValues([[vals[kk], memo, nowIso]]);
        } else {
          sheet.appendRow([date, platName, vals[kk], memo, nowIso]);
        }
      }
    } finally {
      lock.releaseLock();
    }
    return jsonOut_({ ok: true, data: { date: date, values: vals, memo: memo, updatedAt: nowIso } });
  } catch (err) {
    return jsonOut_({ ok: false, code: 'external_error', message: String((err && err.message) || err) });
  }
}

/* ── 3-3. 역방향 10건 상태 저장 (날짜 × 순번 upsert) ──────────────────── */
function saveReverse_(body) {
  try {
    var date = String(body.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return jsonOut_({ ok: false, code: 'bad_date', message: '날짜는 YYYY-MM-DD 형식이어야 합니다.' });
    }
    var it = body.item || body;
    var seq = Number(it.seq);
    if (!seq || seq < 1 || seq > 50) {
      return jsonOut_({ ok: false, code: 'bad_seq', message: '순번(seq)이 필요합니다.' });
    }
    var status = String(it.status || '예정');
    if (['예정', '완료', '보류'].indexOf(status) < 0) status = '예정';
    var now = new Date();
    var timeStr = status === '완료' ? Utilities.formatDate(now, DASHBOARD_CONFIG.TZ, 'HH:mm') : String(it.time || '');

    var rowVals = [
      date, seq, String(it.channel || '').slice(0, 20), String(it.type || '').slice(0, 30),
      String(it.target || '').slice(0, 120), String(it.url || '').slice(0, 300),
      status, timeStr, String(it.memo || '').slice(0, 200)
    ];

    var sheet = ensureSheet_(DASHBOARD_CONFIG.REVERSE_SHEET, REVERSE_HEADERS);
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var lastRow = Math.max(1, sheet.getLastRow());
      var values = sheet.getRange(1, 1, lastRow, REVERSE_HEADERS.length).getValues();
      var target = 0;
      for (var r = 1; r < values.length; r++) {
        if (normalizeDateCell_(values[r][0]) === date && Number(values[r][1]) === seq) { target = r + 1; break; }
      }
      if (target) {
        // 기존 대상·URL·채널 등이 비어 있으면 새 값으로 보완
        var cur = values[target - 1];
        var merged = [
          date, seq,
          rowVals[2] || String(cur[2] || ''), rowVals[3] || String(cur[3] || ''),
          rowVals[4] || String(cur[4] || ''), rowVals[5] || String(cur[5] || ''),
          status, timeStr, rowVals[8] || String(cur[8] || '')
        ];
        sheet.getRange(target, 1, 1, REVERSE_HEADERS.length).setValues([merged]);
        rowVals = merged;
      } else {
        sheet.appendRow(rowVals);
      }
    } finally {
      lock.releaseLock();
    }
    return jsonOut_({
      ok: true,
      data: {
        date: date,
        item: { seq: seq, channel: rowVals[2], type: rowVals[3], target: rowVals[4], url: rowVals[5], status: status, time: timeStr, memo: rowVals[8] }
      }
    });
  } catch (err) {
    return jsonOut_({ ok: false, code: 'reverse_error', message: String((err && err.message) || err) });
  }
}

/* ── 3-4. 플랫폼성과 저장 (날짜 × 플랫폼 × 상품 upsert) ───────────────── */
/**
 * 크몽 = 상품 행(P1~P3 노출·클릭·비즈머니·문의) + 플랫폼 요약 행
 * 숨고·당근 = 플랫폼 요약 행에 지표·실적·진단 메모
 * 실적 5종(상담·계약·수주 금액·지출·순수익)은 항상 플랫폼 요약 행에 기록한다.
 */
function savePlatform_(body) {
  try {
    var it = body.item || body;
    var key = platformKey_(it.platform);
    if (!key) return jsonOut_({ ok: false, code: 'bad_platform', message: '플랫폼은 크몽·숨고·당근(kmong/soomgo/daangn) 중 하나여야 합니다.' });
    var todayStr = Utilities.formatDate(new Date(), DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd');
    var date = normalizeDateCell_(String(body.date || it.date || '')) || todayStr;
    var label = PLATFORM_LABELS_[key];
    var memo = String(it.memo || '').slice(0, 200);
    var status = String(it.status || '').slice(0, 20);
    var biz = it.biz || {};
    var revenue = Math.max(0, Math.round(Number(biz.revenue) || 0));
    var spend = Math.max(0, Math.round(Number(biz.spend) || 0));
    var netManual = !!biz.netManual;
    var net = netManual ? Math.round(Number(biz.net) || 0) : (revenue - spend);
    var nowIso = new Date().toISOString();
    var cols = PLATFORM_METRIC_COLS_[key];

    function blank() { var r = []; for (var i = 0; i < PLATFORM_HEADERS.length; i++) r.push(''); return r; }
    function nonNeg(v) { return Math.max(0, Math.round(Number(v) || 0)); }

    var desired = [];

    /* 플랫폼 요약 행 (상품 칸이 빈 행) */
    var prow = blank();
    prow[0] = date; prow[1] = label; prow[2] = '';
    var met = it.metrics || {};
    if (key !== 'kmong') {
      for (var mk in cols) {
        if (Object.prototype.hasOwnProperty.call(cols, mk)) prow[cols[mk]] = nonNeg(met[mk]);
      }
    }
    prow[16] = status; prow[17] = memo;
    prow[18] = nonNeg(biz.consults); prow[19] = nonNeg(biz.contracts);
    prow[20] = revenue; prow[21] = spend; prow[22] = net;
    prow[23] = nowIso;
    desired.push({ key: '', row: prow });

    /* 크몽 상품 행 */
    var rowsOut = [];
    if (key === 'kmong') {
      var rows = it.rows || [];
      for (var ri = 0; ri < rows.length; ri++) {
        var rr = rows[ri] || {};
        var code = String(rr.code || ('P' + (ri + 1))).slice(0, 8);
        var nm = String(rr.name || '').trim().slice(0, 40);
        var rrow = blank();
        rrow[0] = date; rrow[1] = label; rrow[2] = (code + ' ' + nm).trim();
        rrow[cols.exposure] = nonNeg(rr.exposure);
        rrow[cols.clicks] = nonNeg(rr.clicks);
        rrow[cols.budget] = nonNeg(rr.budget);
        rrow[cols.inquiries] = nonNeg(rr.inquiries);
        rrow[23] = nowIso;
        desired.push({ key: code, row: rrow });
        rowsOut.push({
          code: code, name: nm, exposure: nonNeg(rr.exposure), clicks: nonNeg(rr.clicks),
          budget: nonNeg(rr.budget), inquiries: nonNeg(rr.inquiries)
        });
      }
    }

    var sheet = ensureSheet_(DASHBOARD_CONFIG.PLATFORM_SHEET, PLATFORM_HEADERS);
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      var lastRow = Math.max(1, sheet.getLastRow());
      var values = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, PLATFORM_HEADERS.length).getValues() : [];
      var existing = {};
      var stale = [];
      var desiredKeys = desired.map(function (d) { return d.key; });
      for (var i = 0; i < values.length; i++) {
        var r = values[i];
        if (normalizeDateCell_(r[0]) !== date) continue;
        if (platformKey_(r[1]) !== key) continue;
        var k = productCode_(r[2]);
        var idx = i + 2;
        if (desiredKeys.indexOf(k) >= 0 && existing[k] === undefined) existing[k] = idx;
        else stale.push(idx);
      }
      for (var di = 0; di < desired.length; di++) {
        var d = desired[di];
        if (existing[d.key] !== undefined) sheet.getRange(existing[d.key], 1, 1, PLATFORM_HEADERS.length).setValues([d.row]);
        else sheet.appendRow(d.row);
      }
      stale.sort(function (a, b) { return b - a; });
      for (var si = 0; si < stale.length; si++) sheet.deleteRow(stale[si]);
    } finally {
      lock.releaseLock();
    }

    return jsonOut_({
      ok: true,
      data: {
        date: date, platform: key,
        item: {
          platform: key, label: label, status: status, memo: memo, rows: rowsOut,
          metrics: it.metrics || {},
          biz: {
            consults: nonNeg(biz.consults), contracts: nonNeg(biz.contracts),
            revenue: revenue, spend: spend, net: net, netManual: netManual
          },
          updatedAt: nowIso
        }
      }
    });
  } catch (err) {
    return jsonOut_({ ok: false, code: 'platform_error', message: String((err && err.message) || err) });
  }
}

/* ── 3-4. 블로그 노출 점검 결과 저장 → 블로그노출 탭 전체 교체 ──────────────
 * check.sh(0토큰 정기점검)가 공개 RSS + 네이버 블로그 검색으로 확인한 '최근 글' 목록을
 * 통째로 보낸다.  POST { action:'blogcheck', pin, checkedAt:'YYYY-MM-DD HH:mm',
 *                        items:[{title, url, published, status}] }
 *   · status 는 '정상' | '누락의심' | '반영중' 만 허용
 *   · 한 번의 실행 결과가 시트의 현재 상태 — 기존 행을 지우고 새 목록으로 덮어쓴다.
 */
function saveBlogCheck_(body) {
  try {
    var items = body.items;
    if (!Array.isArray(items)) {
      return jsonOut_({ ok: false, code: 'bad_items', message: 'items 배열이 필요합니다.' });
    }
    if (items.length > 200) {
      return jsonOut_({ ok: false, code: 'too_many_items', message: '한 번에 200건까지 저장할 수 있습니다.' });
    }
    var checkedAt = String(body.checkedAt || '').trim().slice(0, 30);
    if (!checkedAt) checkedAt = Utilities.formatDate(new Date(), DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd HH:mm');
    var rows = [];
    var counts = { '정상': 0, '누락의심': 0, '반영중': 0 };
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var title = String(it.title || '').trim().slice(0, 200);
      var url = String(it.url || '').trim().slice(0, 300);
      var published = String(it.published || '').trim().slice(0, 30);
      var status = String(it.status || '').trim();
      if (!title || !url) {
        return jsonOut_({ ok: false, code: 'bad_item', message: 'items[' + i + '] 에 title/url 이 필요합니다.' });
      }
      if (BLOG_STATUSES.indexOf(status) < 0) {
        return jsonOut_({ ok: false, code: 'bad_status', message: 'items[' + i + '] status 는 정상/누락의심/반영중 중 하나여야 합니다.' });
      }
      counts[status]++;
      rows.push([title, url, published, status, checkedAt]);
    }

    var sheet = ensureSheet_(DASHBOARD_CONFIG.BLOG_SHEET, BLOG_HEADERS);
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var lastRow = sheet.getLastRow();
      if (lastRow >= 2) {
        sheet.getRange(2, 1, lastRow - 1, BLOG_HEADERS.length).clearContent();
      }
      if (rows.length) {
        // 발행일·노출상태·최근점검일은 날짜로 해석되지 않게 글자 형식으로 고정 (시트 TZ가 Etc/GMT라 날짜로 들어가면 9시간 밀림)
        sheet.getRange(2, 3, rows.length, 3).setNumberFormat('@');
        sheet.getRange(2, 1, rows.length, BLOG_HEADERS.length).setValues(rows);
      }
    } finally {
      lock.releaseLock();
    }
    return jsonOut_({ ok: true, data: { checkedAt: checkedAt, total: rows.length, counts: counts } });
  } catch (err) {
    return jsonOut_({ ok: false, code: 'blogcheck_error', message: String((err && err.message) || err) });
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   4. 대시보드 데이터 집계 (index.html의 데모 집계와 같은 JSON 모양)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildDashboard_(days, dateParam) {
  var C = DASHBOARD_CONFIG;
  var tz = C.TZ;
  var now = new Date();
  var todayStr = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var fromStr = '';
  if (days > 0) {
    fromStr = Utilities.formatDate(new Date(now.getTime() - (days - 1) * 86400000), tz, 'yyyy-MM-dd');
  }
  var label = days === 0 ? '전체 기간' : (days === 1 ? '오늘' : '최근 ' + days + '일');

  /* ── 4-1. 퍼널유입로그 → 세션별 집계 ── */
  var logRows = readLogRows_(fromStr, todayStr);
  var sessions = {};
  var sessionOrder = [];
  function sess(sid, dStr) {
    if (!sessions[sid]) {
      sessions[sid] = { sid: sid, date: dStr, src: '', maxStep: 0, lead: false, kakao: false };
      sessionOrder.push(sid);
    }
    return sessions[sid];
  }
  for (var i = 0; i < logRows.length; i++) {
    var row = logRows[i];
    var sid = row.sessionId || ('anon-' + i);
    var s = sess(sid, row.dateStr);
    if (!s.src && (row.src || row.utmSource)) s.src = row.src || row.utmSource;
    if (row.event === 'funnel_step') {
      var n = Number(row.step) || 0;
      if (n > s.maxStep) s.maxStep = n;
    } else if (row.event === 'lead_submit') {
      s.lead = true;
    } else if (row.event === 'kakao_click') {
      s.kakao = true;
    }
  }

  var funnelEntry = 0, leadCnt = 0, kakaoCnt = 0, counseling = 0;
  var stepReach = [0, 0, 0, 0];
  var chMap = {};
  var chOrder = [];
  var dayMap = {};
  for (var oi = 0; oi < sessionOrder.length; oi++) {
    var ss = sessions[sessionOrder[oi]];
    var src = ss.src || 'direct';
    if (!chMap[src]) { chMap[src] = { src: src, entries: 0, step1: 0, step2: 0, step3: 0, step4: 0, leads: 0, kakao: 0 }; chOrder.push(src); }
    var c = chMap[src];
    if (!dayMap[ss.date]) dayMap[ss.date] = { entries: 0, leads: 0, kakao: 0 };
    var dm = dayMap[ss.date];
    if (ss.maxStep >= 1) {
      funnelEntry++; c.entries++; dm.entries++;
      for (var k = 1; k <= 4; k++) {
        if (ss.maxStep >= k) { stepReach[k - 1]++; c['step' + k]++; }
      }
    }
    if (ss.lead) { leadCnt++; c.leads++; dm.leads++; }
    if (ss.kakao) { kakaoCnt++; c.kakao++; dm.kakao++; }
    if (ss.lead || ss.kakao) counseling++;
  }

  var channels = [];
  for (var ci = 0; ci < chOrder.length; ci++) {
    var cc = chMap[chOrder[ci]];
    if (!cc.entries && !cc.leads && !cc.kakao) continue;
    cc.conversion = cc.entries ? cc.leads / cc.entries * 100 : 0;
    cc.label = srcLabel_(cc.src);
    channels.push(cc);
  }
  channels.sort(function (a, b) { return (b.entries - a.entries) || (b.leads - a.leads); });

  var steps = [];
  for (var st = 1; st <= 4; st++) {
    var cur = stepReach[st - 1];
    var prev = st > 1 ? stepReach[st - 2] : 0;
    steps.push({
      step: st,
      label: C.STEP_LABELS[st - 1],
      sessions: cur,
      dropRate: st === 1 ? 0 : (prev ? (prev - cur) / prev * 100 : 0)
    });
  }

  /* ── 4-2. 외부지표 ── */
  var extMap = readExternalMap_(fromStr, todayStr);
  var extDates = Object.keys(extMap).sort();
  var byDay = [];
  var views = { blog: 0, kin: 0, youtube: 0, total: 0 };
  for (var di = 0; di < extDates.length; di++) {
    var dstr = extDates[di];
    var e = extMap[dstr];
    var total = (e.blog || 0) + (e.kin || 0) + (e.youtube || 0);
    byDay.push({ date: dstr, blog: e.blog || 0, kin: e.kin || 0, youtube: e.youtube || 0, memo: e.memo || '', total: total });
    views.blog += e.blog || 0; views.kin += e.kin || 0; views.youtube += e.youtube || 0; views.total += total;
  }
  var todayExt = extMap[todayStr] || { blog: 0, kin: 0, youtube: 0, memo: '' };

  /* ── 4-3. 일별 추이 (최대 30일) ── */
  var seriesDays = days ? Math.min(days, 30) : 30;
  var daily = [];
  for (var bi = seriesDays - 1; bi >= 0; bi--) {
    var dd = Utilities.formatDate(new Date(now.getTime() - bi * 86400000), tz, 'yyyy-MM-dd');
    var drow = dayMap[dd] || { entries: 0, leads: 0, kakao: 0 };
    daily.push({ fullDate: dd, entries: drow.entries, leads: drow.leads, kakao: drow.kakao });
  }

  /* ── 4-4. 역방향일지 ── */
  var reverseDate = dateParam || todayStr;
  var revItems = readReverseItems_(reverseDate);
  var revDone = 0;
  for (var ri = 0; ri < revItems.length; ri++) if (revItems[ri].status === '완료') revDone++;

  /* ── 4-4b. 플랫폼성과 (크몽·숨고·당근) — 기간 내 최신 스냅샷 ── */
  var platByDate = readPlatformByDate_(fromStr, todayStr);
  var platDates = Object.keys(platByDate).sort();
  var platDate = platDates.length ? platDates[platDates.length - 1] : '';
  var platItems = [];
  var platTotals = { consults: 0, contracts: 0, revenue: 0, spend: 0, net: 0 };
  if (platDate) {
    var platDay = platByDate[platDate];
    for (var pi = 0; pi < PLATFORM_ORDER.length; pi++) {
      var prec = platDay[PLATFORM_ORDER[pi]];
      if (!prec) continue;
      platItems.push(prec);
      platTotals.consults += prec.biz.consults;
      platTotals.contracts += prec.biz.contracts;
      platTotals.revenue += prec.biz.revenue;
      platTotals.spend += prec.biz.spend;
      platTotals.net += prec.biz.net;
    }
  }

  /* ── 4-5. 상담접수 (읽기 전용) — 최근 신청 · 선시안/수주 ── */
  var consult = readConsultRows_(fromStr, todayStr);
  var presian = 0, won = 0;
  var leadList = [];
  for (var li = 0; li < consult.length; li++) {
    var cr = consult[li];
    if (cr.src === 'client_support') continue; // 고객 수정 요청은 상담 리드가 아님
    var stText = (cr.status || '') + ' ' + (cr.memo || '');
    if (/수주|계약/.test(stText)) won++;
    else if (/선시안/.test(stText)) presian++;
    leadList.push(cr);
  }
  leadList.sort(function (a, b) { return (b.timeMs || 0) - (a.timeMs || 0); });
  var leads = [];
  for (var lj = 0; lj < Math.min(6, leadList.length); lj++) {
    var lr = leadList[lj];
    leads.push({
      time: lr.timeLabel || '', name: maskName_(lr.name || ''), product: lr.product || '상담',
      status: lr.status || '신규', src: lr.src || '', channelLabel: srcLabel_(lr.src || '')
    });
  }

  /* ── 4-6. 합계·전환율 ── */
  var rates = {
    entry: views.total ? funnelEntry / views.total * 100 : 0,
    counseling: funnelEntry ? counseling / funnelEntry * 100 : 0,
    stage4: counseling ? (presian + won) / counseling * 100 : 0
  };

  return {
    source: 'sheet',
    generatedAt: new Date().toISOString(),
    period: { days: days, from: fromStr || (byDay.length ? byDay[0].date : todayStr), to: todayStr, label: label },
    summary: {
      views: views,
      reverse: { done: revDone, goal: C.REVERSE_GOAL },
      funnelEntry: funnelEntry, leads: leadCnt, kakao: kakaoCnt, counseling: counseling,
      presian: presian, won: won, rates: rates, platformBiz: platTotals
    },
    steps: steps,
    channels: channels,
    daily: daily,
    external: {
      today: { date: todayStr, blog: todayExt.blog || 0, kin: todayExt.kin || 0, youtube: todayExt.youtube || 0, memo: todayExt.memo || '' },
      byDay: byDay
    },
    reverse: { date: reverseDate, goal: C.REVERSE_GOAL, done: revDone, items: revItems },
    platforms: { date: platDate, items: platItems, totals: platTotals },
    leads: leads,
    blogExposure: readBlogExposure_(),
    contentPlan: readContentPlan_(),
    logCount: logRows.length
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   5. 시트 읽기 도우미
   ═══════════════════════════════════════════════════════════════════════════ */
/* 블로그노출 탭 → { checkedAt, total, missing, counts, items:[{title,url,published,status,checkedAt}] } */
function readBlogExposure_() {
  var sheet = ensureSheet_(DASHBOARD_CONFIG.BLOG_SHEET, BLOG_HEADERS);
  var lastRow = sheet.getLastRow();
  var items = [];
  var counts = { '정상': 0, '누락의심': 0, '반영중': 0 };
  var latest = '';
  var ssTz = '';
  try { ssTz = sheet.getParent().getSpreadsheetTimeZone(); } catch (tzErr) { ssTz = ''; }
  if (lastRow >= 2) {
    var values = sheet.getRange(2, 1, lastRow - 1, BLOG_HEADERS.length).getValues();
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      var title = blogCellText_(r[0], ssTz);
      var url = blogCellText_(r[1], ssTz);
      if (!title && !url) continue;
      var published = blogCellText_(r[2], ssTz);
      var status = blogCellText_(r[3], ssTz);
      var checkedAt = blogCellText_(r[4], ssTz);
      if (counts[status] !== undefined) counts[status]++;
      if (checkedAt && checkedAt > latest) latest = checkedAt;
      items.push({ title: title, url: url, published: published, status: status, checkedAt: checkedAt });
    }
  }
  return { checkedAt: latest, total: items.length, missing: counts['누락의심'], counts: counts, items: items };
}

function blogCellText_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz || DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd HH:mm');
  return String(v === null || v === undefined ? '' : v).trim();
}

/* 콘텐츠플랜 탭 → { updatedAt, total, counts:{완료,진행중,대기,보류,예정}, items:[{id,category,title,status,owner,updatedAt,link,note}] }
   컬럼: id | 카테고리 | 항목 | 상태 | 담당 | 갱신시각 | 링크 | 비고  (상태: 완료/진행중/대기/보류/예정) */
function readContentPlan_() {
  var sheet = ensureSheet_(DASHBOARD_CONFIG.CONTENT_PLAN_SHEET, CONTENT_PLAN_HEADERS);
  var lastRow = sheet.getLastRow();
  var items = [];
  var counts = { '완료': 0, '진행중': 0, '대기': 0, '보류': 0, '예정': 0 };
  var latest = '';
  var ssTz = '';
  try { ssTz = sheet.getParent().getSpreadsheetTimeZone(); } catch (tzErr) { ssTz = ''; }
  if (lastRow >= 2) {
    var values = sheet.getRange(2, 1, lastRow - 1, CONTENT_PLAN_HEADERS.length).getValues();
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      var id = blogCellText_(r[0], ssTz);
      var title = blogCellText_(r[2], ssTz);
      if (!id && !title) continue;
      var category = blogCellText_(r[1], ssTz);
      var status = blogCellText_(r[3], ssTz);
      var owner = blogCellText_(r[4], ssTz);
      var updatedAt = blogCellText_(r[5], ssTz);
      var link = blogCellText_(r[6], ssTz);
      var note = blogCellText_(r[7], ssTz);
      if (counts[status] !== undefined) counts[status]++;
      if (updatedAt && updatedAt > latest) latest = updatedAt;
      items.push({ id: id, category: category, title: title, status: status, owner: owner, updatedAt: updatedAt, link: link, note: note });
    }
  }
  return { updatedAt: latest, total: items.length, counts: counts, items: items };
}

function readLogRows_(fromStr, toStr) {
  var sheet = ensureSheet_(DASHBOARD_CONFIG.LOG_SHEET, LOG_HEADERS);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, LOG_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[1] && !r[0]) continue; // 이벤트도 시각도 없으면 빈 줄
    var d = toDate_(r[0]);
    var dStr = d ? Utilities.formatDate(d, DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd') : '';
    if (fromStr && (!dStr || dStr < fromStr)) continue;
    if (dStr && dStr > toStr) continue;
    out.push({
      dateStr: dStr || '',
      event: String(r[1] || ''),
      step: r[2],
      sessionId: String(r[3] || ''),
      src: String(r[4] || ''),
      utmSource: String(r[5] || '')
    });
  }
  return out;
}

function readExternalMap_(fromStr, toStr) {
  var sheet = ensureSheet_(DASHBOARD_CONFIG.EXTERNAL_SHEET, EXTERNAL_HEADERS);
  var lastRow = sheet.getLastRow();
  var map = {};
  if (lastRow < 2) return map;
  var values = sheet.getRange(2, 1, lastRow - 1, EXTERNAL_HEADERS.length).getValues();
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    var dStr = normalizeDateCell_(r[0]);
    if (!dStr) continue;
    if (fromStr && dStr < fromStr) continue;
    if (dStr > toStr) continue;
    var key = PLATFORM_TO_KEY[String(r[1] || '').trim()];
    if (!key) continue;
    if (!map[dStr]) map[dStr] = { blog: 0, kin: 0, youtube: 0, memo: '' };
    map[dStr][key] = Math.max(0, Number(r[2]) || 0);
    if (r[3]) map[dStr].memo = String(r[3]);
  }
  return map;
}

function readReverseItems_(dateStr) {
  var sheet = ensureSheet_(DASHBOARD_CONFIG.REVERSE_SHEET, REVERSE_HEADERS);
  var lastRow = sheet.getLastRow();
  var items = [];
  if (lastRow < 2) return items;
  var values = sheet.getRange(2, 1, lastRow - 1, REVERSE_HEADERS.length).getValues();
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (normalizeDateCell_(r[0]) !== dateStr) continue;
    var seq = Number(r[1]);
    if (!seq) continue;
    items.push({
      seq: seq, channel: String(r[2] || ''), type: String(r[3] || ''), target: String(r[4] || ''),
      url: String(r[5] || ''), status: String(r[6] || '예정'), time: String(r[7] || ''), memo: String(r[8] || '')
    });
  }
  items.sort(function (a, b) { return a.seq - b.seq; });
  return items;
}

/**
 * 플랫폼성과 탭 → { 'YYYY-MM-DD': { kmong:{...}, soomgo:{...}, daangn:{...} } }
 * 플랫폼 요약 행(상품 빈칸)에서 지표·실적·메모를, 상품 행에서 노출·클릭·비즈머니·문의를 읽는다.
 */
function readPlatformByDate_(fromStr, toStr) {
  var sheet = ensureSheet_(DASHBOARD_CONFIG.PLATFORM_SHEET, PLATFORM_HEADERS);
  var lastRow = sheet.getLastRow();
  var byDate = {};
  if (lastRow < 2) return byDate;
  var values = sheet.getRange(2, 1, lastRow - 1, PLATFORM_HEADERS.length).getValues();
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    var dStr = normalizeDateCell_(r[0]);
    if (!dStr) continue;
    if (fromStr && dStr < fromStr) continue;
    if (dStr > toStr) continue;
    var key = platformKey_(r[1]);
    if (!key) continue;
    if (!byDate[dStr]) byDate[dStr] = {};
    var rec = byDate[dStr][key];
    if (!rec) {
      rec = byDate[dStr][key] = {
        platform: key, label: PLATFORM_LABELS_[key], status: '', memo: '', updatedAt: '',
        rows: [], metrics: {}, biz: { consults: 0, contracts: 0, revenue: 0, spend: 0, net: null, netManual: false }
      };
      var mc = PLATFORM_METRIC_COLS_[key];
      for (var mk in mc) if (Object.prototype.hasOwnProperty.call(mc, mk)) rec.metrics[mk] = 0;
    }
    var cols = PLATFORM_METRIC_COLS_[key];
    var code = productCode_(r[2]);
    if (code) {
      rec.rows.push({
        code: code, name: productName_(r[2]),
        exposure: intNum_(r[cols.exposure]), clicks: intNum_(r[cols.clicks]),
        budget: intNum_(r[cols.budget]), inquiries: intNum_(r[cols.inquiries])
      });
      continue;
    }
    if (String(r[16] || '').trim()) rec.status = String(r[16]).trim();
    if (String(r[17] || '').trim()) rec.memo = String(r[17]).trim();
    rec.biz.consults = intNum_(r[18]);
    rec.biz.contracts = intNum_(r[19]);
    rec.biz.revenue = intNum_(r[20]);
    rec.biz.spend = intNum_(r[21]);
    var netCell = r[22];
    rec.biz.net = (netCell === '' || netCell === null || netCell === undefined) ? null : Math.round(Number(netCell) || 0);
    if (key !== 'kmong') {
      for (var k2 in cols) if (Object.prototype.hasOwnProperty.call(cols, k2)) rec.metrics[k2] = intNum_(r[cols[k2]]);
    }
    var upd = toDate_(r[23]);
    if (upd) rec.updatedAt = upd.toISOString();
  }
  Object.keys(byDate).forEach(function (d) {
    Object.keys(byDate[d]).forEach(function (k) {
      var rec = byDate[d][k];
      var auto = rec.biz.revenue - rec.biz.spend;
      if (rec.biz.net === null) { rec.biz.net = auto; rec.biz.netManual = false; }
      else rec.biz.netManual = rec.biz.net !== auto;
      rec.rows.sort(function (a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : 0; });
    });
  });
  return byDate;
}

/* 플랫폼명(크몽/숨고/당근, kmong/soomgo/daangn) → 내부 키 */
function platformKey_(v) {
  var s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) return '';
  return PLATFORM_KEY_ALIASES_[s] || PLATFORM_KEY_ALIASES_[s.toLowerCase()] || '';
}

/* "P1 클릭업" → "P1" / 빈칸(플랫폼 요약 행) → '' */
function productCode_(v) {
  var s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) return '';
  var m = /^([A-Za-z]+\d{1,3})/.exec(s);
  return m ? m[1].toUpperCase() : '';
}

function productName_(v) {
  var s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) return '';
  var m = /^[A-Za-z]+\d{1,3}\s*(.*)$/.exec(s);
  return m ? m[1] : s;
}

function intNum_(v) {
  var n = Number(v);
  return isFinite(n) ? Math.round(n) : 0;
}

function readConsultRows_(fromStr, toStr) {
  var ss = SpreadsheetApp.openById(DASHBOARD_CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName(DASHBOARD_CONFIG.CONSULT_SHEET);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(1, 1, lastRow, Math.max(16, sheet.getLastColumn())).getValues();
  var hdr = values[0].map(function (x) { return String(x || '').trim(); });
  function findCol(names, fallback) {
    for (var i = 0; i < hdr.length; i++) {
      for (var j = 0; j < names.length; j++) if (hdr[i].indexOf(names[j]) >= 0) return i;
    }
    return fallback;
  }
  var cDate = findCol(['접수일', '일시'], 0);
  var cName = findCol(['성함', '업체명', '이름'], 1);
  var cProduct = findCol(['희망 상품', '상품'], 4);
  var cSrc = findCol(['utm_source'], 6);
  var cStatus = findCol(['상태'], 11);
  var cMemo = findCol(['메모'], 12);

  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (!row[cDate] && !row[cName] && !row[cProduct]) continue;
    var d = toDate_(row[cDate]);
    var dStr = d ? Utilities.formatDate(d, DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd') : '';
    if (fromStr && (!dStr || dStr < fromStr)) continue;
    if (dStr && dStr > toStr) continue;
    out.push({
      timeMs: d ? d.getTime() : 0,
      timeLabel: d ? Utilities.formatDate(d, DASHBOARD_CONFIG.TZ, 'MM-dd HH:mm') : '',
      name: String(row[cName] || ''),
      product: String(row[cProduct] || ''),
      status: String(row[cStatus] || '신규'),
      memo: String(row[cMemo] || ''),
      src: String(row[cSrc] || '')
    });
  }
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════════
   6. 공통 도우미
   ═══════════════════════════════════════════════════════════════════════════ */
function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function parsePayload_(e) {
  try {
    if (e && e.postData && e.postData.contents) {
      var parsed = JSON.parse(e.postData.contents);
      if (parsed && typeof parsed === 'object') return parsed;
    }
    if (e && e.parameter) {
      var o = {};
      var any = false;
      for (var k in e.parameter) { if (Object.prototype.hasOwnProperty.call(e.parameter, k)) { o[k] = e.parameter[k]; any = true; } }
      if (any) return o;
    }
  } catch (err) { /* 아래 null 반환 */ }
  return null;
}

function checkDashboardPin_(pin) {
  var saved = PropertiesService.getScriptProperties().getProperty(DASHBOARD_CONFIG.PIN_PROPERTY);
  if (!saved) saved = DASHBOARD_CONFIG.DEFAULT_PIN;
  if (!saved) return false; // 스크립트 속성 DASHBOARD_PIN 미설정 시 PIN 검증 거부
  return String(pin === undefined || pin === null ? '' : pin) === String(saved);
}

function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.openById(DASHBOARD_CONFIG.SPREADSHEET_ID);
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#eef0fa');
    sh.setFrozenRows(1);
    return sh;
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#eef0fa');
    sh.setFrozenRows(1);
  }
  return sh;
}

function toDate_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) return null;
  var d = new Date(s);
  if (isNaN(d.getTime())) d = new Date(s.replace(/\./g, '-').replace(/\//g, '-'));
  return isNaN(d.getTime()) ? null : d;
}

function normalizeDateCell_(v) {
  if (v instanceof Date) {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd');
  }
  var s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) return '';
  var m = /^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/.exec(s);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  var d = toDate_(s);
  return d ? Utilities.formatDate(d, DASHBOARD_CONFIG.TZ, 'yyyy-MM-dd') : '';
}

function srcLabel_(src) {
  var map = {
    home_hero: '홈 히어로', blog1: '블로그 1', blog2: '블로그 2', blog3: '블로그 3', blog4: '블로그 4', blog5: '블로그 5',
    youtube_short: '유튜브 쇼츠', youtube: '유튜브', kin: '지식iN', direct: '직접 유입'
  };
  if (!src) return '직접 유입';
  return map[src] || src;
}

function maskName_(name) {
  var s = String(name || '').trim();
  if (!s) return '';
  if (s.indexOf('*') >= 0) return s;
  return s.slice(0, 1) + '**';
}

function md5Hex_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(s), Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var v = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (v < 16 ? '0' : '') + v.toString(16);
  }
  return out;
}
