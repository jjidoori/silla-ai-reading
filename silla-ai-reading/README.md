# 『신라의 속삭임 · AI 실전 리딩 치트키』

『천년의 이야기, 신라의 속삭임』 57장 오라클 카드 × AI 실전 리딩 — 배포용 풀스택 웹앱 MVP.

- **배포**: Vercel (정적 `public/` + Serverless `api/reading.js`) — [DEPLOY.md](./DEPLOY.md) 5분 가이드
- **핵심 원칙**: “이 카드가 질문자의 실제 상황에 얼마나 잘 어우러지는가”
  - **자점 볼 때 (`self`)**: “나의 시선으로 「질문」에 대해서 이렇게 전개한다” — headline · deepReading · flowSteps(3단계) · relevantKeywords · selfQuestion
  - **상담 할 때 (`consult`)**: “이러한 이유 때문에 「질문」은 이렇게 흘러갈 거예요” — headline · evidence · script(그대로 읽는 상담 멘트) · relevantKeywords · followUp · caution
  - **쓰리카드(과거→현재→미래)**: interaction(대비·연결·전환점) + cardRoles(카드별 역할 한 줄)
  - 질문과 무관한 문자적 키워드(임신·성적 반응·애액·질병 등)는 **서버에서 카드 데이터 단계부터 승화·배제** + 응답도 재필터
  - 어조 선택 없음 · 잠금/유료 블러/판매 배너 없음 · 카드 원본 이미지 무변형(`object-fit: contain`)

## 4탭

1. **오늘의 오행** — 양력 생년월일 → 일진·일간 오행·오늘 기운·쉬운 한글 십성 배지(`재성 · 내가 극하는 기운 (水→火)`) + 십성 5종 범례 + 오늘의 카드 3D 뒤집기(조커 53–57 전용 뒷면 `back2`) + 자점/상담 치트키
2. **리딩** — 주제 6칩(연애·일·사업·재물·인간관계·학업/진로·마음·운세) · 연애 세부 칩(썸/연인/짝사랑/재회) · 질문(500자) · 예시 질문 · `자점 볼 때`/`상담 할 때` · 원카드/쓰리카드 · 부채꼴 카드 선택 3D 플립 → `/api/reading` 실시간 심화 리딩 · 로딩 애니메이션 · 원클릭 복사 · 키 미연결 시 정직한 미리보기 모드
3. **도감** — 57장 갤러리 · 검색 · 그룹 필터 · 번호 점프 · 뽑은 카드 표시 · 뒷면 미리보기(조커 back2) · 카드 상세 시트(앞면/뒷면 토글 + 공식 원형 의미 전체)
4. **기록** — localStorage 히스토리(최대 50) · 다시 보기 · 복사 · 삭제 · JSON 백업/복원

## 로컬 실행

```bash
cd web/silla-ai-reading
node server.js          # http://localhost:3000 (Node 20+ / 의존성 0)
```

AI 키가 없으면 `503 no_api_key` → 앱은 **🔑 AI 키 미연결 — 미리보기 모드**로 카드 원형과 출력 구조(샘플)만 보여 줍니다.
실제 AI를 쓰려면 `.env.example` → `.env` 복사 후 `GEMINI_API_KEY=` 값 입력.

## 테스트

```bash
node tests/run-tests.js                 # 데이터·자산·프롬프트·API·CORS·레이트리밋 (32 checks)
python3 tests/e2e_check.py              # 헤드리스 Chromium 실캡처 (75 checks, 모바일 390×844 DPR2 + 데스크톱 1280×800)
```

`tests/e2e_check.py`는 이 환경에서 Chromium 라이브러리 경로가 필요할 수 있습니다:
`LD_LIBRARY_PATH=/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu python3 tests/e2e_check.py`

## API 계약 — `POST /api/reading`

요청:
```json
{
  "question": "오늘 네이버 패널티가 사라질까요?",
  "topic": "work",
  "subTopic": "",
  "mode": "self",
  "spread": "one",
  "cards": [{ "num": 35, "orientation": "upright" }],
  "todayEnergy": { "ganji": "丙子(병자)", "ohaeng": "火", "relation": "재성 · 내가 극하는 기운 (水→火)", "advice": "…" }
}
```

- `topic`: `love | work | money | people | study | mind`
- `mode`: `self | consult`, `spread`: `one | three` (`three`는 서로 다른 카드 3장)
- 카드 텍스트는 클라이언트가 보내지 않습니다 — 서버가 `lib/cards-data.js`의 공식 데이터를 직접 주입합니다.

응답(성공):
```json
{ "ok": true, "provider": "gemini", "model": "gemini-2.5-flash", "mock": false,
  "result": { "mode": "self", "spread": "one", "headline": "…", "deepReading": "…",
              "flowSteps": [{ "title": "① 흐름 읽기", "text": "…" }, "…"],
              "relevantKeywords": ["…"], "selfQuestion": "…" } }
```
- 상담: `headline · evidence · script · relevantKeywords · followUp · caution`
- 쓰리카드: 위 필드 + `interaction`, `cardRoles: [{ num, role }]`

오류 코드:
| HTTP | code | 의미 |
|---|---|---|
| 400 | `bad_request` | 요청 형식·카드 번호(1~57)·장수 오류 |
| 403 | `forbidden_origin` | 허용되지 않은 Origin (`ALLOWED_ORIGINS`) |
| 405 | `method_not_allowed` | POST 외 |
| 413 | `payload_too_large` | 본문 64KB 초과 |
| 429 | `rate_limited` / `ai_busy` | 자체 레이트 리밋 / AI 제공자 한도 |
| 502 | `ai_provider_error` / `ai_bad_response` / `ai_blocked` / `ai_unreachable` | AI 호출·응답 오류 |
| 503 | `no_api_key` | `GEMINI_API_KEY`·`OPENAI_API_KEY` 둘 다 없음 (가짜 리딩 생성 안 함) |

## 환경변수

`.env.example` 참고 — `GEMINI_API_KEY`, `GEMINI_MODEL`(기본 `gemini-2.5-flash`), `OPENAI_API_KEY`, `OPENAI_MODEL`(기본 `gpt-4o-mini`), `ALLOWED_ORIGINS`, `RATE_LIMIT_MAX`(기본 30), `RATE_LIMIT_WINDOW_MS`(기본 600000), `MOCK_AI`(로컬 테스트 전용 — **배포 금지**).

## 자산 · 라이선스 메모

- 카드 이미지 59장(`public/cards/`): `apps/silla-reading/cards/`의 최종본을 **바이트 그대로** 복사. `14.webp`(화랑)만 880×1548(≈1612:2836), 나머지 880×1510(≈1653:2836), 뒷면 880×1459.
- 공식 데이터: `public/readings.js`(57장) 원문 그대로, `public/modes.js`는 `SINRA_MODES` 부분만 유지.
- 폰트: Hahmlet(Google Fonts) · Pretendard(CDN) — 오프라인 시 시스템 폰트로 폴백.
