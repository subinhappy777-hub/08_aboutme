# 08_aboutme: 패스키 보호 자기소개 페이지

07 과제와 분리된 독립 폴더입니다. 공개 소개 화면은 로그인 없이 볼 수 있고, 비공개 API는 패스키 검증과 서버 세션을 통과해야 자료를 반환합니다. 자료는 전부 가상입니다.

## 파일 안내

- `public/index.html`, `public/styles.css`: 공개 자기소개 및 인증 UI
- `public/app.js`: 브라우저의 패스키 등록·로그인 흐름과 화면 동작
- `server.js`: Express API, WebAuthn 서명 검증, 세션 및 접근 제어
- `db.js`: 서버에서만 사용하는 Supabase 데이터 저장소 연결
- `supabase/schema.sql`: 새 Supabase 프로젝트에 실행할 테이블·계정 설정
- `.env.example`: 필요한 서버 환경 변수 이름 예시 (실제 키를 넣지 않음)

## 무료 구성

Vercel Hobby와 Supabase Free로 개인 과제 데모를 시작할 수 있습니다. 무료 요금제에는 사용량 한도와 비활성 프로젝트 일시중지 등 제약이 있으므로 제출 직전에 사이트가 응답하는지 확인하세요. 유료 기능이나 한도를 넘는 사용량은 별도 비용이 생길 수 있습니다.

## 먼저 알아둘 점

`npm`은 Node.js 프로젝트의 라이브러리를 설치하는 도구입니다. `npm install`은 이 폴더에서만 실행하며, 07 프로젝트의 파일·설정과 연결되어 있지 않습니다. 현재 컴퓨터에 Node.js와 npm이 없다면 Node.js LTS 설치가 먼저 필요합니다.

## 로컬 실행

1. 이 프로젝트용으로 **새 Supabase 프로젝트**를 만들고 SQL Editor에서 `supabase/schema.sql` 전체를 한 번 실행합니다.
2. Supabase 프로젝트 설정에서 Project URL과 서버 전용 Secret key를 준비합니다. Secret key는 절대 `public/` 파일이나 GitHub에 넣지 않습니다.
3. 이 폴더의 `.env.example`을 복사해 `.env`로 이름을 바꾸고 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`에 값을 입력합니다. 기본 `ORIGIN`과 `RP_ID`는 로컬 값 그대로 둡니다.
4. 터미널에서 `08_aboutme` 폴더로 이동해 `npm install`, 이어 `npm start`를 실행합니다.
5. `http://localhost:3000`을 열어 확인합니다. 로컬호스트는 개발용 패스키 테스트가 가능하지만 실제 제출 검증은 HTTPS 배포 주소에서 해야 합니다.

## 별도 Vercel 배포

1. `08_aboutme`만 담은 **새 GitHub 저장소**를 만듭니다. 기존 07 저장소를 선택하거나 덮어쓰지 않습니다. 소스 URL을 로그인 없이 확인해야 한다면 저장소 공개 범위를 Public으로 설정합니다.
2. Vercel에서 새 프로젝트를 만들고 이 새 저장소만 가져옵니다. Framework preset은 Express 또는 Other로 두고 Root Directory를 `08_aboutme` 저장소의 루트로 설정합니다. Vercel은 `server.js`의 Express 앱을 함수로 실행하고 `public/`의 정적 파일도 제공합니다.
3. Vercel 프로젝트의 Settings → Environment Variables에 아래 값을 Production으로 입력합니다.
   - `SUPABASE_URL`: 새 Supabase 프로젝트의 URL
   - `SUPABASE_SECRET_KEY`: 새 Supabase 프로젝트의 서버 전용 Secret key (`sb_secret_...`). 구형 프로젝트에서만 `SUPABASE_SERVICE_ROLE_KEY`를 사용할 수 있습니다.
   - `ORIGIN`: 실제 배포 주소 전체, 예: `https://08-aboutme-example.vercel.app` (끝에 `/` 없이)
   - `RP_ID`: 주소에서 `https://`와 경로를 뺀 도메인, 예: `08-aboutme-example.vercel.app`
   - `RP_NAME`: `나를 소개합니다`
   - `NODE_ENV`: `production`
4. Deploy 후 실제 고정 도메인을 확인해 `ORIGIN`과 `RP_ID`를 맞추고 다시 배포합니다. Preview 주소와 실제 제출 주소는 달라질 수 있으므로 제출용 Production 도메인을 사용합니다.
5. 배포 주소에서 `/api/health`가 `{"ok":true}`를 반환하는지 먼저 확인한 뒤, 패스키 등록·로그인을 테스트합니다.

Vercel과 Supabase 모두 07 과제와 별도 프로젝트로 생성해야 합니다. 이 폴더는 아직 사용자의 GitHub, Vercel, Supabase 계정에 업로드·연결·배포되지 않았습니다.

## 인증·보안 설계

- 비공개 샘플은 `server.js` 내부에만 있으며 HTML과 브라우저 JavaScript에는 포함하지 않습니다.
- Supabase 서버 전용 키는 `db.js`에서만 읽습니다. `public/app.js`로 보내지 않습니다. DB 테이블은 RLS를 켜고 브라우저 역할 권한을 제거했습니다.
- 서버에는 패스키 공개키, credential ID, 카운터, 전송 정보만 저장합니다. 패스키 개인키는 인증 장치에 남고 서버로 전송되지 않습니다.
- 등록·로그인마다 새 WebAuthn 챌린지를 만들고, DB의 조건부 갱신으로 만료·재사용을 막습니다.
- 서버가 challenge, origin, RP ID, 서명, 사용자 확인을 검증합니다.
- 세션 쿠키는 HttpOnly, SameSite=Strict이고 HTTPS 배포에서 Secure입니다. DB에는 세션 토큰 원문 대신 SHA-256 해시만 저장합니다.
- `/api/private`는 세션의 계정으로 자료를 결정합니다. 요청 계정이 다르면 403을 반환합니다.
- 과제용으로 두 데모 계정의 최초 패스키 등록을 허용합니다. 계정을 먼저 등록하는 사람에게 점유될 위험이 있습니다. 실제 서비스에서는 초대나 별도 신원 확인이 필요합니다.

## 검증 및 제출 기록

실제 배포 뒤 개발자도구 Network에서 결과를 확인하고 `docs/증거기록.md`에 상태 코드와 자료 없는 거절 응답을 적으세요. 성공 기록과 실패 기록을 모두 남기되 WebAuthn 응답, 쿠키, 토큰, 개인키는 기록에 붙이지 않습니다.

| 시나리오 | 조작 | 기대 결과 |
|---|---|---|
| 비인증 조회 | 로그아웃 후 `GET /api/private` | 401, 비공개 자료 없음 |
| 계정 분리 | A/B 각각 로그인 후 조회 | 각자 다른 자료 3개 |
| 계정 바꿔치기 | A 로그인 후 `/api/private?account=demo-guest` | 403, B 자료 없음 |
| 패스키 삭제 | 두 패스키 등록 후 하나 삭제 | 남은 패스키 로그인 성공, 삭제 키 거절 |
| 챌린지 재사용 | 이미 검증한 challenge 요청 재전송 | 거절 |
| 로그아웃 재요청 | 로그아웃 뒤 이전 세션으로 조회 | 401, 자료 없음 |
| 공개 소스 | 시크릿 창에서 공개 저장소 열기 | 로그인 없이 열림 |

`docs/인증구현설명서.md`에는 안내된 6개 항목, 4줄 확인 방법 및 AI와 본인 판단을 사실대로 채웁니다. 아직 직접 수행하지 않은 검증을 성공했다고 적지 마세요.
