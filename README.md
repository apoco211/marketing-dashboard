# 📊 마케팅 성과 대시보드 (PWA)

빌더스튜디오랩의 마케팅 성과를 한 화면에서 확인하는 **PWA(홈 화면 설치형 웹앱)**입니다.
단일 `index.html`(외부 라이브러리 0건) + Google Apps Script(`Code.gs`) + 스프레드시트 조합으로 동작합니다.

- **배포 주소**: `https://apoco211.github.io/marketing-dashboard/` (GitHub Pages · `main` 브랜치 `/`)
- **홈 화면 설치**: 아이폰은 Safari에서 주소를 열고 공유 → `홈 화면에 추가`, 안드로이드는 Chrome 메뉴 → `앱 설치`
- **PIN 잠금 화면**: 4자리 PIN 키패드 · 5회 오답 시 잠금 · 30분 무사용 시 자동 잠금
- **데모 모드**: Apps Script 엔드포인트가 비어 있으면 샘플(가상) 데이터로 화면 전체가 동작합니다 (체험 PIN `1234`)
- **화면 6개**: 요약(4단계 깔때기) · 채널·이탈 · 역방향·지표 · 플랫폼·실적 · 블로그 노출(검색 노출 정기점검) · 📅 실행 플래너
- **실행 플래너**: 공개 저장소 3곳(`marketing-archive` · `marketing-dashboard` · `sudataxi-k`)의 열린 PR·최근 main 커밋·Pages 상태를 `api.github.com`에서 직접 조회(0토큰)하고, 마스터 시트 `콘텐츠플랜` 탭을 필터 칩(`전체 / 진행중·대기 / 완료 / 예정·보류`)과 3개 그룹(`⏳ 대기 · 진행 중` → `📅 예정 · 보류` → `✅ 완료 · 라이브`)으로 표시합니다. Apps Script가 `data.contentPlan`을 내려주지 않으면(재배포 전) 2026-12-22 18:37 KST 스냅샷을 `스냅샷 폴백` 배지와 함께 보여 주고, 실시간이면 `실시간 시트` 배지를 붙입니다. `marketing-setup-wizard`는 Private라 API 대신 시트 상태 줄로 표시합니다.
- **블로그 노출 알람**: Apps Script v9의 `data.blogExposure`를 읽어, `누락의심` 글이 있으면 대시보드 최상단에 빨간 경고 배너와 탭·카드 빨간 배지를 띄웁니다. 점검 시각(`checkedAt`)이 48시간 이상 오래됐거나 점검 데이터가 없으면 주황 경고, 모두 정상이면 초록 상태 바(`✅ 최근 30일 블로그 N편 모두 정상 노출 · 최근 점검 HH:MM`)를 보여 줍니다.

## 파일

| 파일 | 설명 |
| --- | --- |
| `index.html` | 대시보드 웹앱 본체 (CSS/JS 인라인 · 외부 요청 0건 · `noindex`) |
| `manifest.json` · `sw.js` | PWA 매니페스트 · 서비스 워커 |
| `icon-192.png` · `icon-512.png` · `apple-touch-icon.png` | 앱 아이콘 |
| `Code.gs` | Apps Script용 백엔드 코드 (PIN 검증 · 집계 JSON · 시트 저장). 시트 ID와 PIN은 본인 환경에 맞게 설정 |
| `README.md` | 본 문서 |

## 보안 구조

- `index.html`에는 비밀키·토큰·스프레드시트 ID·실데이터가 들어 있지 않습니다. 화면에 보이는 값은 데모 모드의 샘플 데이터입니다.
- 실제 데이터는 `index.html` 상단 `CONFIG.ENDPOINT`에 Apps Script 웹앱 `/exec` 주소를 넣었을 때만, 서버의 PIN 검증(`DASHBOARD_PIN` 스크립트 속성)을 통과해야 불러옵니다.
- PIN 잠금 화면은 UI 게이트이고, 실제 데이터 보호는 Apps Script의 `pin` 검증이 담당합니다. `Code.gs`의 `SPREADSHEET_ID`와 스크립트 속성 `DASHBOARD_PIN`은 배포하는 사람이 직접 설정합니다.
- 검색엔진에는 노출되지 않도록 `noindex,nofollow` 메타를 둡니다.

## Apps Script 연결

1. `Code.gs`를 Apps Script 프로젝트에 넣고 `DASHBOARD_CONFIG.SPREADSHEET_ID`에 본인 스프레드시트 ID를 입력합니다.
2. 프로젝트 설정 → 스크립트 속성에 `DASHBOARD_PIN`(운영 PIN)을 등록합니다.
3. 웹앱으로 배포(실행: 나 / 액세스: 모든 사용자)하고 `/exec` 주소를 `index.html`의 `CONFIG.ENDPOINT`에 넣습니다.
4. 웹앱을 새 버전으로 재배포하면 대시보드가 실제 데이터와 연동됩니다.

### API 요약 (`{ ok:true, data }` / `{ ok:false, code, message }`)

| 메서드 | 요청 | 설명 |
| --- | --- | --- |
| GET | `?action=ping&pin=…` | PIN 확인 |
| GET | `?action=dashboard&pin=…&days=7&date=YYYY-MM-DD` | 대시보드 전체 집계 JSON (`data.blogExposure` 에 `블로그노출` 탭 · `data.contentPlan` 에 `콘텐츠플랜` 탭 포함) |
| GET | `?action=contentplan&pin=…` | `콘텐츠플랜`(실행 플래너) 탭만 JSON으로 조회 |
| POST | `{ "action":"external", "pin":…, "date":…, "values":{…}, "memo":"" }` | 외부지표 저장 |
| POST | `{ "action":"reverse", "pin":…, "date":…, "item":{…} }` | 역방향 일지 상태 저장 |
| POST | `{ "action":"platform", "pin":…, "date":…, "item":{…} }` | 플랫폼 성과 저장 |
| POST | `{ "action":"blogcheck", "pin":…, "checkedAt":…, "items":[{title,url,published,status}] }` | `블로그노출` 탭 전체 갱신 (0토큰 정기 노출 점검 스크립트가 호출 · status: `정상`/`누락의심`/`반영중`) |
| POST | `{ "eventType":"track", … }` | 유입 추적 이벤트 기록 |

## 실행 플래너 (`콘텐츠플랜` 탭)

`콘텐츠플랜` 탭은 실행 플래너의 할 일 목록입니다. 컬럼은 `id` · `카테고리` · `항목` · `상태` · `담당` · `갱신시각` · `링크` · `비고`이고, 상태 표준은 `완료` / `진행중` / `대기` / `보류` / `예정`입니다. `data.contentPlan`은 `{ updatedAt, total, counts:{완료,진행중,대기,보류,예정}, items:[{id,category,title,status,owner,updatedAt,link,note}] }` 모양입니다. 시트에 행을 추가·수정하면 대시보드 실행 플래너에 바로 반영됩니다(Apps Script 재배포 후).

GitHub 카드는 저장소별로 `pulls?state=open`(열린 PR 목록) · `commits?per_page=1`(최근 main 커밋) · `actions/runs?per_page=5`(최근 Pages 배포 실행)을 조회합니다. 인증 없는 공개 API라 시간당 60회 제한이 있으며, 5분 캐시 · 실패 시 안내 문구(한도 초과 시 리셋 시각 포함)와 `다시 확인` 버튼을 보여 줍니다.

## 블로그 노출 점검 (`블로그노출` 탭)

`apoco21` 네이버 블로그 최근 글(공개 RSS 기준)이 네이버 블로그 검색에 노출되는지 0토큰 스크립트가 점검해 `블로그노출` 탭에 기록합니다. 컬럼은 `제목` · `URL` · `발행일` · `노출상태` · `최근점검일`이며, `data.blogExposure` 는 `{ checkedAt, total, missing, counts:{정상,누락의심,반영중}, items:[{title,url,published,status,checkedAt}] }` 모양입니다.
