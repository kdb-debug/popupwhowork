# 매장 근태관리

3개 매장 직원 출퇴근 관리 시스템입니다. 직원은 휴대폰(모바일 웹)으로 인증번호 로그인을 하고, 매장 태블릿에 3분마다 바뀌는 QR 을 휴대폰 카메라로 찍어 출퇴근합니다.

## 동작 요약

| 구분 | 내용 |
|---|---|
| 로그인 | 미리 등록된 휴대폰 번호만, 인증번호(SMS). Supabase Auth + Send SMS Hook(솔라피) |
| QR | 태블릿마다 다른 비밀키로 3분마다 새 코드(TOTP). 창이 바뀐 뒤 1분까지만 직전 코드를 받아, 코드 하나는 최대 약 4분 유효. 인터넷이 끊겨도 태블릿에서 계속 생성 |
| 출퇴근 판정 | 출근 상태가 아니면 출근, 출근 중이면 퇴근. 같은 3분 창에서 중복 처리 차단 |
| 위치 | 반경 밖이어도 기록하고 '위치 불일치' 표시. 권한 거부는 '위치 없음' |
| 대리출근 감지 | 위치 불일치, 새 기기, 한 기기 여러 명 → 관리자 화면 표시 + 점장 문자 |
| 스케줄 판정 | 정상·지각·조퇴·결근·미퇴근·타매장·스케줄 외 (매장별 지각 유예) |
| 수정 | 직원 요청 → 점장 승인. 원본은 지우지 않고 보정 기록을 추가. 관리자 직접 추가·무효 처리도 사유와 함께 감사 로그 |
| 알림(5분마다) | 미퇴근 직원 문자, 근무 시간 중 태블릿 10분 이상 끊김 → 점장 문자 |
| 엑셀 | 월별 직원별·매장별 요약 + 일자별 상세 |
| 권한 | 본사(전체) / 점장(자기 매장) / 직원(본인). 모든 데이터는 서버를 거치고 DB는 RLS 로 직접 접근 차단 |

## 화면

- `/setup` 첫 본사 계정 만들기(1회) · `/login` 로그인 · `/me` 내 기록 · `/me/request` 수정 요청
- `/tablet` 태블릿 QR 화면 (처음엔 등록 코드 입력)
- `/c` QR 스캔 진입 → `/punch` 출퇴근 확인
- `/admin` 오늘 현황 · `/admin/records` 기록(지도·수정) · `/admin/schedules` 주간 스케줄 · `/admin/requests` 수정 요청 · `/admin/staff` 직원 · `/admin/stores` 매장·태블릿 · `/admin/export` 엑셀

## 로컬 개발

필요: Node 22+, Docker

```bash
npm install
npx supabase start        # 로컬 DB·인증 (처음엔 이미지 내려받기로 몇 분 걸림)
cp .env.example .env.local  # supabase start 출력값과 새 비밀값으로 채우기
```

`supabase/.env` 에 Send SMS Hook 설정이 필요합니다.

```
SEND_SMS_HOOK_URI=http://host.docker.internal:3000/api/hooks/send-sms
SEND_SMS_HOOK_SECRET=v1,whsec_<base64 32바이트>   # .env.local 의 값과 같게
SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN=dummy        # 로컬 CLI 가 전화 로그인을 켜기 위한 더미 값
```

```bash
npm run db:reset   # 스키마 적용 + 샘플 데이터 (매장 3곳, 본사·점장·직원)
npm run dev
```

샘플 계정: 본사 `010-0000-0001`, 강남 점장 `010-1000-0001`, 직원 `010-2000-0001`.
개발 모드(`SMS_PROVIDER=console`)에서는 문자를 실제로 보내지 않고 서버 로그에 인증번호가 찍힙니다.
인증번호 문자 마지막 줄 `@도메인 #번호`(도메인은 `APP_URL`)는 휴대폰 자동 입력용입니다. 안드로이드 Chrome 은 '허용' 한 번, 아이폰은 키보드 위 추천 번호로 채워지고, 6자리가 채워지면 바로 로그인됩니다.

### 테스트

```bash
npm test           # 단위 테스트 (QR·위치·근태 판정·번호)
npm run test:e2e   # 브라우저 전체 흐름 (dev 서버와 로컬 Supabase 가 떠 있어야 함, 실행 전 db:reset 권장)
```

## 운영 배포

### 1. Supabase 프로젝트

1. 새 프로젝트 생성 (리전: 서울 `ap-northeast-2`)
2. 마이그레이션 적용: `npx supabase link --project-ref <ref>` → `npx supabase db push`
3. **Authentication → Sign In / Providers**
   - Phone 켜기, 'Allow new users to sign up' 끄기
   - SMS OTP 만료 300초 권장
4. **Authentication → Auth Hooks → Send SMS hook**: HTTPS, URL `https://<도메인>/api/hooks/send-sms`, 비밀값 생성 → Vercel `SEND_SMS_HOOK_SECRET` 에 넣기
5. **Database → Extensions**: `pg_cron`, `pg_net` 켜기 (마이그레이션이 켜지만 확인)
6. SQL Editor 에서 정기 작업 주소 등록:
   ```sql
   insert into public.app_config(key, value) values
     ('cron_url', 'https://<도메인>/api/cron/tick'),
     ('cron_secret', '<CRON_SECRET 과 같은 값>')
   on conflict (key) do update set value = excluded.value;
   ```

### 2. Vercel

1. 저장소 연결 후 `.env.example` 의 값을 모두 환경변수로 등록 (`SMS_PROVIDER=solapi`)
2. 상업적 이용은 Pro 플랜 대상인지 약관 확인 필요

### 3. 외부 서비스

- **문자(네이버 클라우드 SENS)**: 가입 → SENS 프로젝트 생성(Service ID) → 발신번호 등록 → 인증키 발급 → Vercel 에 `NCP_ACCESS_KEY`, `NCP_SECRET_KEY`, `NCP_SENS_SERVICE_ID`, `NCP_SENS_SENDER`, `SMS_PROVIDER=sens`
- **문자(솔라피 + 고정 IP 중계, `SMS_PROVIDER=relay`)**: 솔라피 키는 허용 IP 등록이 필수인데 Vercel 은 IP 가 고정되지 않습니다.
  서울 Lightsail 고정 IP 서버의 Caddy 가 `X-Relay-Token` 헤더가 맞는 요청만 `api.solapi.com` 으로 넘깁니다.
  Vercel 에 `RELAY_URL`(https://…sslip.io), `RELAY_TOKEN`, `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_SENDER` 를 넣고, 솔라피 허용 IP 에 서버 고정 IP 를 등록합니다.
- **카카오 개발자**: 앱 생성 → JavaScript 키 → 플랫폼에 운영 도메인 등록

### 4. 첫 본사 계정

Vercel 환경변수 `SETUP_SECRET` 에 비밀번호를 넣고 배포한 뒤 `https://<도메인>/setup` 에서 만듭니다.
계정이 하나라도 생기면 `/setup` 은 자동으로 닫힙니다. 끝나면 `SETUP_SECRET` 을 지워도 됩니다.

스크립트로 만들 수도 있습니다.

```bash
NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run create-user -- 010-1234-5678 홍길동 hq
```

이후 매장·점장·직원은 관리자 화면에서 등록합니다.

### 5. 태블릿

1. 태블릿 Chrome 에서 `https://<도메인>/tablet`
2. 관리자 화면 → 매장·태블릿 → '등록 코드 만들기' 의 6자리 코드 입력
3. Chrome '홈 화면에 추가' → 앱 고정(해제 시 PIN) + 개발자 옵션 '충전 중 화면 켜짐 유지'

## 알아둘 점

- 브라우저 GPS 는 가짜 위치 앱으로 속일 수 있습니다. 출근의 근거는 QR 이고, 위치는 보조 표시입니다.
- `QR_MASTER_KEY` 를 바꾸면 모든 태블릿 QR 이 무효가 되므로 태블릿을 다시 등록해야 합니다. 태블릿 하나만 무효로 하려면 관리자 화면의 'QR 키 재발급'을 쓰세요.
- 휴게(4시간 30분, 8시간 60분 자동 차감), 연장(하루 8시간 초과), 야간(22~06시) 산정 기준과 위치정보·개인정보 수집 동의, 근태 기록 보존 기간은 **전문가 검토가 필요**합니다.
- 주 40시간 초과 연장은 엑셀에 따로 계산하지 않습니다.
