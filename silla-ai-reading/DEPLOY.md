# 🚀 배포 가이드 — 5분 만에 무료로 링크 열기

『신라의 속삭임 · AI 실전 리딩 치트키』(`web/silla-ai-reading/`)를
**Vercel 무료 플랜**에 그대로 올려 구매자·유튜버·상담사에게 링크로 보낼 수 있는 정식 웹앱으로 만드는 방법입니다.
빌드 도구도, npm 패키지 설치도 필요 없습니다. (순수 HTML/CSS/JS + Vercel Serverless 함수 1개)

---

## 0. 먼저 내 컴퓨터에서 10초 미리보기 (선택)

```bash
cd web/silla-ai-reading
node server.js        # → http://localhost:3000
```

- AI 키가 없어도 앱은 그대로 열립니다. 이때는 **`🔑 AI 키 미연결 — 미리보기 모드`**로 카드 원형과 출력 구조만 정직하게 보여 줍니다(가짜 문장을 지어내지 않습니다).
- 실시간 AI 리딩을 로컬에서도 보려면 `.env.example`을 `.env`로 복사하고 `GEMINI_API_KEY=발급키` 한 줄만 넣은 뒤 서버를 다시 켜세요.

---

## 1. Google AI Studio에서 무료 Gemini 키 발급 (2분)

1. [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey) 에 Google 계정으로 로그인합니다.
2. **Create API key** → 프로젝트 선택(없으면 자동 생성) → 키가 만들어지면 **복사**해 둡니다. (`AIza...`로 시작)
3. 이 키는 **서버(Vercel 환경변수)에만** 넣습니다. 앱 화면·HTML·GitHub에는 절대 들어가지 않습니다.

> 💡 무료 티어에는 분당·하루 요청 한도가 있습니다. 한도에 걸리면 앱에 “AI 사용량이 잠시 한도에 걸렸어요”가 뜨고, 잠시 뒤 다시 시도하면 됩니다.
> 기본 모델은 `gemini-2.5-flash`이며, 다른 모델을 쓰려면 환경변수 `GEMINI_MODEL`로 바꿀 수 있습니다.
> OpenAI를 쓰고 싶다면 `GEMINI_API_KEY` 없이 `OPENAI_API_KEY`만 넣어도 자동으로 `gpt-4o-mini`를 사용합니다. (`OPENAI_MODEL`로 변경 가능)

---

## 2. GitHub에 올리기 (2분)

**새 저장소**(예: `silla-ai-reading`, Private 가능)를 만든 뒤, **`web/silla-ai-reading/` 폴더의 내용물을 저장소 루트에 그대로** 올립니다.

```bash
cd web/silla-ai-reading
git init
git add .
git commit -m "신라의 속삭임 · AI 실전 리딩 v1"
git branch -M main
git remote add origin https://github.com/<내계정>/silla-ai-reading.git
git push -u origin main
```

- GitHub 웹에서 올린다면: 저장소 → **Add file → Upload files** → 이 폴더의 `api`, `lib`, `public`, `package.json`, `vercel.json`, `server.js` 등을 드래그해서 커밋합니다. (`public/cards`의 59장 WebP 포함)
- ⚠️ `.env` 파일은 `.gitignore`에 걸려 있어 올라가지 않습니다. **키가 든 `.env`는 절대 커밋하지 마세요.**

---

## 3. Vercel에 배포 + 환경변수 1개 (2분)

1. [https://vercel.com](https://vercel.com) → GitHub 계정으로 로그인 → **Add New… → Project**.
2. 방금 만든 저장소 **Import**.
3. 설정은 건드릴 것이 거의 없습니다 (`vercel.json`이 자동 인식됨):
   - Framework Preset: **Other**
   - Root Directory: `./` (저장소 루트)
   - Build Command: 비움 · Output Directory: `public`
4. **Environment Variables** 펼치기 → 한 줄 추가:

   | Name | Value | 적용 환경 |
   |---|---|---|
   | `GEMINI_API_KEY` | 1단계에서 복사한 키 | Production · Preview · Development 모두 체크 |

   (선택) `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `ALLOWED_ORIGINS`, `RATE_LIMIT_MAX`

5. **Deploy** → 1~2분 뒤 `https://<프로젝트명>.vercel.app` 주소가 발급됩니다.

### 배포 직후 꼭 확인
- 사이트를 열고 **리딩** 탭 → 질문 입력 → **일·사업** → **자점 볼 때** → 카드 펼치기 → 카드 선택 → **뒤집어 보기**.
- 10~20초 안에 `✨ Gemini · gemini-2.5-flash` 배지와 함께 질문에 꼭 맞춘 심화 리딩이 나오면 성공입니다.
- `🔑 AI 키 미연결 — 미리보기 모드`가 나오면 → Vercel → Project → **Settings → Environment Variables**에 키 이름이 정확히 `GEMINI_API_KEY`인지 확인 → **Deployments → ⋯ → Redeploy**.
- (`503 no_api_key`는 키가 아직 그 배포에 없을 때 나오는 정직한 안내입니다.)

### 내 도메인 붙이기 (선택)
Vercel → Project → **Settings → Domains** → `reading.내도메인.com` 추가 → 안내된 **CNAME** 값을 도메인 업체 DNS에 등록 → HTTPS 자동 발급.
붙인 뒤 `ALLOWED_ORIGINS`에 `https://reading.내도메인.com`을 넣어 두면 다른 사이트에서 내 API를 직접 부르는 것도 막을 수 있습니다.

---

## 4. 스마트폰 홈 화면에 추가 (PWA)

같은 링크 하나로 앱처럼 설치됩니다. (`manifest.webmanifest` + 서비스 워커 + 아이콘 3종 탑재)

- **iPhone (Safari)**: 링크 열기 → 하단 **공유(□↑)** → **홈 화면에 추가** → 이름 `신라 리딩` 확인 → 추가. 홈 화면 아이콘을 누르면 주소창 없는 앱 화면으로 열립니다.
- **Android (Chrome)**: 링크 열기 → 우측 상단 **⋮** → **앱 설치** 또는 **홈 화면에 추가**.
- 한 번 열어 두면 앱 껍데기와 카드 이미지는 기기에 캐시되고, **AI 리딩만 실시간으로 서버에 요청**합니다.

---

## 5. 예상 비용

| 항목 | 비용 | 비고 |
|---|---|---|
| Vercel Hobby | **$0** | 개인·비상업 용도 무료. **상업적 판매 서비스에 쓸 때는 Vercel 약관상 Pro($20/월)가 필요할 수 있으니** 배포 전 약관을 확인하세요. |
| Google Gemini API | **무료 티어 범위면 $0** | 무료 한도는 모델·지역·시점에 따라 달라집니다. 초과 시 종량 과금(Flash 계열은 1회 리딩당 입력 3~4천 토큰·출력 1천 토큰 안팎으로 매우 저렴). |
| OpenAI (선택) | 종량제 | `gpt-4o-mini` 사용 시 1회 리딩 대략 몇 원 수준. |
| 도메인 (선택) | 연 1~2만 원대 | Vercel 발급 `*.vercel.app` 주소는 무료 |

- 실제 지출 전에 Google AI Studio의 사용량 화면에서 한도·과금 여부를 한 번 확인해 두면 안전합니다.
- 앱 자체에 간단한 IP 레이트 리밋이 있어(`10분에 30회` 기본) 링크가 퍼져도 한 사람이 무한정 호출하지는 못합니다. 필요하면 `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`로 조절하세요.

---

## 6. 구매자 · 유튜버 · 상담사에게 연결하는 팁

- **아임웹 상품에 연결**: 상품 상세 하단에 `AI 실전 리딩 체험하기 →` 버튼(외부 링크 `https://<내주소>.vercel.app`)을 넣거나, 구매 완료 **자동 안내 메일/카톡 알림**에 링크와 사용법 3줄(① 질문 입력 ② `자점 볼 때`/`상담 할 때` 선택 ③ 카드 뽑고 복사)을 넣습니다.
- **도감·카드 이미지 안내**: 앱 안에 57장 도감이 함께 있어 구매자가 카드 의미를 바로 찾아볼 수 있습니다. 별도 PDF 링크를 함께 보내도 좋습니다.
- **QR 코드**: 위 주소를 네이버 QR·아임웹 배너 등으로 만들어 카드 박스에 동봉하면 오프라인 구매자도 바로 접속합니다.
- **유튜버·상담사 시연**: 링크만 주면 설치 없이 휴대폰에서 바로 시연됩니다. 상담사는 `상담 할 때` 모드의 **`상담 멘트만 복사`** 버튼으로 카톡에 바로 붙여넣을 수 있습니다.
- **2027 초기창업패키지 발표용**: `오늘의 오행 → 리딩(자점/상담) → 도감 → 기록` 4탭을 순서대로 보여 주면 “K-타로 콘텐츠 × AI 실전 리딩”의 실물 MVP로 바로 쓰입니다. 키 없는 환경에서도 미리보기 모드로 전체 동선이 동작합니다.

---

## 7. 운영 · 문제 해결

| 증상 | 원인 / 해결 |
|---|---|
| `🔑 AI 키 미연결 — 미리보기 모드` | 그 배포에 `GEMINI_API_KEY`(또는 `OPENAI_API_KEY`)가 없음 → Vercel 환경변수 추가 후 Redeploy |
| “AI 사용량이 잠시 한도에 걸렸어요” | Gemini/OpenAI 429 → 1분 뒤 다시 시도, 또는 모델·플랜 확인 |
| “요청이 너무 잦아요” | 앱 자체 레이트 리밋(기본 10분 30회) → `RATE_LIMIT_MAX` 조절 |
| 403 `forbidden_origin` | 다른 도메인에서 API를 직접 부른 경우 → 같은 도메인으로 앱을 열거나 `ALLOWED_ORIGINS`에 추가 |
| 카드 이미지를 바꾸고 싶을 때 | `public/cards/`의 같은 파일명(`01.webp`~`57.webp`, `back.webp`, `back2.webp`)을 그대로 교체. **14번은 1612:2836, 나머지는 1653:2836 비율** 유지 |
| 카드 해설 데이터를 고칠 때 | `public/readings.js`(화면용) 수정 후 `python3 scripts/build-data.py`로 `lib/cards-data.js`(서버 프롬프트용) 재생성 |
| 로그 보기 | Vercel → Project → **Logs** (Functions) |

---

## 8. 파일 구조

```
web/silla-ai-reading/
├─ public/                 # 정적 프론트엔드 (Vercel Output Directory)
│  ├─ index.html           # 4탭 앱 화면
│  ├─ styles.css           # 에메랄드 + 연핑크 + 골드 디자인
│  ├─ app.js               # 앱 로직 (오늘의 오행·리딩·도감·기록·AI 호출)
│  ├─ readings.js          # 57장 공식 데이터 (원본 그대로)
│  ├─ modes.js             # 57장 자점/상담 한 줄 치트키 (SINRA_MODES)
│  ├─ cards/               # 카드 59장 WebP (01~57, back, back2) — 원본 무변형
│  ├─ icons/               # PWA 아이콘 192/512/maskable + OG 커버 + icon.svg
│  ├─ manifest.webmanifest # PWA 매니페스트
│  └─ sw.js                # 서비스 워커 (오프라인 셸, /api 는 항상 실시간)
├─ api/reading.js          # POST /api/reading (Vercel Serverless)
├─ lib/prompt.js           # 시스템 프롬프트·JSON 스키마·금지어 승화 필터
├─ lib/cards-data.js       # 서버용 카드 데이터 (자동 생성)
├─ server.js               # 로컬 개발 서버 (zero-dependency)
├─ vercel.json             # 라우팅·함수·캐시·보안 헤더
├─ .env.example            # 환경변수 예시 (.env 는 커밋 금지)
├─ DEPLOY.md · README.md
├─ scripts/                # 아이콘 생성 · 데이터 재생성
└─ tests/                  # run-tests.js (단위·API) / e2e_check.py (헤드리스 실캡처)
```
