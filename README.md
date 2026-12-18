# 🛡️ VaultGuard (볼트가드) — 1차 MVP

폰과 지갑을 한 번에 점검하는 다크 핀테크 보안 앱입니다. 구루픽(`gurufollow`)과 같은 디자인 톤(딥 다크 `#0B0D12` · 에메랄드/앰버/레드)으로 만들었고, 화면에 보이는 위험은 **실제 공개 데이터**로 조회합니다.

| 탭 | 하는 일 |
| --- | --- |
| **홈** | 10초 원탭 통합 진단 — 기기(접근성·원격제어) + 지갑 승인 + 피싱 평판을 한 번에 점수화 |
| **지갑** | ① 지갑 주소 Approve 스캔 + 토큰·컨트랙트 위험 검사(GoPlus) ② 송금 주소 바꿔치기 대조(EIP-55 + 평판) ③ 실시간 감시(Pro) |
| **기기** | 안드로이드 실기기에서 켜진 접근성 서비스·설치된 원격제어 앱·시스템 노출을 **읽기 전용**으로 점검 |
| **보호** | ① 스미싱·피싱 링크 검사(RDAP 도메인 나이 + 패턴) ② 이메일 유출·2FA 점검(DNS + 서버 HIBP) |

설정(Pro 구독·알림·지갑 관리·기록)은 홈 우상단 톱니에서 엽니다.

---

## 1. 보안 원칙 (코드·UI에 모두 반영)

1. **개인키·시드구문 절대 미수집 (Read-Only)**
   - 입력받는 것은 공개 지갑 주소(`0x` + 40자리)뿐입니다. 서명·트랜잭션 생성 코드가 없습니다.
   - 지갑 화면·홈·설정 곳곳에 "개인키·시드구문은 절대 요구하지 않습니다"를 명시합니다.
   - 권한 회수(Revoke)는 앱 내부 서명 대신 **공식 Revoke.cash 링크**(`revoke.cash/address/0x…?chainId=…`)로만 안내합니다.
2. **앱 자체의 고위험 권한 금지**
   - 앱은 `BIND_ACCESSIBILITY_SERVICE`, `SYSTEM_ALERT_WINDOW`를 **선언하지 않습니다**.
   - 기기 점검은 `Settings.Secure`·`PackageManager` **읽기**와, 사용자가 직접 설정을 열어 끄는 가이드로만 합니다.
   - 설치 앱 전체 목록을 훑지 않습니다(`QUERY_ALL_PACKAGES` 미사용). `<queries>`로 원격제어 앱 9종과 접근성 서비스만 조회합니다.
   - CI(`build-apk.yml`)가 병합된 매니페스트에서 세 권한이 없는지 검사하고, 있으면 빌드를 실패시킵니다.
3. **클라이언트 비밀 키 금지**
   - 쓰는 API는 모두 무인증 공개: GoPlus Security, RDAP(rdap.org), Cloudflare DNS-over-HTTPS.
   - 유료 키가 필요한 HIBP는 **서버(Edge Function `vaultguard-hibp`)** 에만 `HIBP_API_KEY`를 두고, 앱은 함수만 호출합니다.
   - 서버 미연결이어도 이메일 점검은 도메인·2FA 기준으로 동작합니다(기능이 막히지 않음).
   - 저장소·앱 번들에 service_role 키, HIBP 키, GoPlus 유료 키가 없습니다.

---

## 2. 실제로 동작하는 데이터

| 기능 | 호출 | 비고 |
| --- | --- | --- |
| 지갑 승인 목록 | `GET api.gopluslabs.io/api/v2/token_approval_security/{chain}?addresses={wallet}` | 무제한 승인(`Unlimited`/2^128↑), 악성·의심 컨트랙트, 미검증, 승인 시각 |
| 주소 평판 | `GET api.gopluslabs.io/api/v1/address_security/{addr}?chain_id=` | 피싱·자금세탁·제재·믹서 등 18개 플래그 |
| 토큰 위험 | `GET api.gopluslabs.io/api/v1/token_security/{chain}?contract_addresses=` | 허니팟·세금·무한발행·숨은 소유자 등 |
| 승인 대상 컨트랙트 | `GET api.gopluslabs.io/api/v1/approval_security/{chain}?contract_addresses=` | 승인 남용 패턴·의심 목록 |
| 도메인 나이 | `GET rdap.org/domain/{domain}` | 등록일·등록기관 → "만든 지 N일" |
| 메일 인증 | `GET cloudflare-dns.com/dns-query` (DoH) | MX · SPF · DMARC 정책 |
| 유출 이력 | `POST /functions/v1/vaultguard-hibp` | 서버에 HIBP 키 필요. 미연결 시 안내만 |
| 양자 노출(EVM) | `eth_getTransactionCount` · `eth_getBalance` · `eth_getCode` (publicnode/drpc 무인증 RPC) | nonce ≥ 1 = 서명 이력 = 공개키 온체인 노출. 코드가 있으면 컨트랙트(키 없음), `0xef0100` 이면 EIP-7702 위임 |
| 양자 노출(BTC) | `GET mempool.space/api/address/{addr}` | `spent_txo_count` > 0 = 지출(서명) 이력 = 공개키 노출 |
| 양자 노출(DOGE/LTC/BCH) | `GET api.blockcypher.com/v1/{coin}/main/addrs/{addr}` | `total_sent` > 0 |
| 양자 노출(TRON) | `GET apilist.tronscanapi.com/api/account?address=` | `transactions_out` / `transactions_in` / 토큰 보유 |
| 양자 노출(XRP) | `POST xrplcluster.com account_info` | `Sequence` = 서명 횟수, `Balance` |
| 양자 노출(SOL) | `getBalance` · `getSignaturesForAddress` | 솔라나는 주소가 곧 Ed25519 공개키 → 구조적 노출 |
| 기기 점검 | 네이티브 모듈 `VaultGuardScanner` | 켜진 접근성 서비스, 원격제어 앱 설치 여부, 화면 덮기/출처 미상/개발자 옵션/USB 디버깅/화면 잠금 |

지원 체인: 이더리움(1) · BNB(56) · 폴리곤(137) · 베이스(8453) · 아비트럼(42161).

### 점수 모델
- **기기**: 100에서 항목별 감점(3자 접근성 −30, 원격제어 앱 −12, 화면 덮기 −12, 출처 미상 −10, 개발자 옵션 −8/ADB −20, 화면 잠금 없음 −25).
- **지갑 승인**: `100 − 92 × √(가중 위험 / (승인 수 × 34))` — 승인이 많다고 무조건 0점이 되지 않게 비율로 계산. 악성 승인은 −34, 무제한 −13, 미검증 −6. 피싱 플래그가 있으면 상한 45.
- **피싱**: 플래그 1개당 −25(최소 15).
- **홈 종합**: 기기 45% + 승인 35% + 피싱 20%.
- **링크**: 도메인 나이(<30일 −45, <90일 −30, <1년 −12) · 단축URL −18 · 의심 TLD −20 · 푸니코드 −30 · IP −30 · HTTP −12 · 브랜드 사칭 −28 · 스미싱 단어 −6/개.
- **이메일**: 도메인(MX·SPF·DMARC·나이) + 2FA 체크리스트(총 100점) + 유출 이력. 2FA를 아직 확인하지 않으면 점수에서 제외(미확인 표시).
- **주소 대조**: 원본/붙여넣기 비교 + EIP-55 체크섬(keccak-256) + 앞6/뒤4 일치 여부 + GoPlus 평판.
- **양자 내성**: 100에서 감점 — 서명 이력으로 공개키 노출 −55 · 솔라나 구조적 노출 −40 · 수신 재사용 −8 · 노출된 주소에 잔액 −10 · 서명 10건 이상 −8 · EIP-7702 위임 −5. 컨트랙트(키 없음)는 100. 가중치는 `src/lib/quantum-core.ts` 의 `QUANTUM_WEIGHTS`.

---

## 3. 앱 구조

```
app/
  App.tsx                 4탭 셸(홈/지갑/기기/보호) + 설정 스택 + Pro 모달
  src/
    theme.ts              다크 토큰 · 등급 색 · levelOf()
    store.tsx             AsyncStorage 상태(지갑·기록·한도·2FA·알림)
    components/           Icon, UI(Card/Pill/ScoreRing/ScoreBar…), Controls, ProModal
    screens/              Home, Wallet(Approve/대조/감시), Device, Protect(링크/이메일), Settings
    lib/
      goplus.ts           GoPlus 호출 + 승인 위험 분석 + 점수
      checksum.ts         EIP-55 · 주소 대조
      phishing.ts         링크 추출 · RDAP · 패턴 점수
      emailcheck.ts       DoH(MX/SPF/DMARC) · 도메인 · 2FA
      leaks.ts            HIBP 서버 프록시 호출
      device.ts           네이티브 모듈 브리지 + 웹 예시 + 위험 분석
      push.ts             Expo Push 토큰 · vg_sync_watch RPC
      http.ts, config.ts, format.ts, pro.ts
  modules/vaultguard-scanner/   안드로이드 로컬 Expo 모듈(Kotlin)
    android/src/main/AndroidManifest.xml   <queries> 만 선언(권한 없음)
    …/VaultGuardScannerModule.kt           읽기 전용 점검 + 설정 열기
supabase/
  migrations/001_vaultguard_watch.sql   기기·감시 지갑·스냅샷·알림 + RPC
  functions/watch-check/index.ts        30분 워커(GoPlus 재조회 → 새/무제한/악성 승인 → Expo Push)
  functions/vaultguard-hibp/index.ts    HIBP 서버 프록시(키는 서버에만)
.github/workflows/
  build-apk.yml          prebuild + release APK + 권한 검사
  watch-check.yml        30분 크론으로 워커 호출
```

### Pro / 무료
- 무료: 지갑 1개, 승인 스캔 하루 2회, 링크 3회, 이메일 1회, **양자 내성 점검은 단일 주소 하루 1회**. 기기 점검·주소 대조는 무제한.
- Pro: **월 2,900원 / 연 24,000원(31% 할인, 월 2,000원꼴) / 평생 49,000원** · 미국 **$4.99/월 · $29.99/년 · $59.99 평생** — 승인·양자 스캔·링크·이메일 무제한, 다중 지갑, 실시간 감시 푸시, 접근성 변화 알림, **ML-KEM-768 암호화 백업 생성/복구**.
- 결제는 `src/lib/pro.ts`의 모의 구현이며, 출시 시 RevenueCat/Play Billing으로 교체합니다(상품 ID `vg.pro.monthly` / `vg.pro.yearly` / `vg.pro.lifetime`).

### 양자 내성 스캐너 · ML-KEM-768 백업 (0.2.0)
- **지갑 탭 → `Quantum`**: 공개 주소만 넣으면 그 주소의 **공개키가 이미 온체인에 드러났는지**를 0~100 Quantum Readiness Score로 보여 주고, 감점 내역(`왜 이 점수인가`)과 대응 가이드(새 주소로 분산, 수신 전용 유지, ML-DSA 지갑 대기, EIP-7702 위임 해제 등)를 함께 표시합니다. 판정 규칙은 `src/lib/quantum-core.ts`(순수 함수) · 조회는 `src/lib/quantum.ts`.
- **양자내성 백업(Pro)**: 진단 리포트 + 복구 체크리스트를 **NIST FIPS 203 ML-KEM-768**로 캡슐화하고 HKDF-SHA256으로 만든 AES-256-GCM 키로 본문을 잠급니다(`src/lib/pqc.ts`). 64바이트 시드는 `expo-secure-store`(Android Keystore)에, 암호문은 AsyncStorage에 둡니다(`src/lib/pqc-store.ts`). 화면에는 `Powered by NIST FIPS 203 (ML-KEM-768)` 표기. 암호문은 `VGQ1:` 문자열로 내보내고 다시 붙여넣어 복호화할 수 있습니다. **만들기·복구는 Pro 기능**이고, 백업 섹션 맨 위에 '이 기기 전용 — 앱 삭제·초기화·기기 변경 시 복구 불가, 원본 시드구문 오프라인 보관' 경고를 상시 띄웁니다.
- **테스트**: `npm test` (vitest) — 판정 규칙·응답 해석 27건 + ML-KEM 봉인/해제·변조 탐지·규격 크기 17건 + 무료/Pro·기기 전용 경고 문구 7건 = 51건. 푸시마다 `ci.yml`이 `tsc --noEmit`과 웹 번들을 검사합니다.

---

## 4. 실행·검증

```bash
cd app
npm install
npx tsc --noEmit                      # 타입 검사
npx expo export --platform web        # 웹 번들(dist/)
npx expo export --platform android --output-dir dist-android   # 안드로이드 JS 번들
```

디자인 검수 스크린샷:

```bash
python3 scripts/shoot.py              # app/dist 를 8095 포트로 띄우고 shots/*.png 저장
python3 scripts/shoot_brand.py        # 브랜드(심볼·워드마크·서체) 적용 화면 확인 → shots/01*_v2.png
python3 scripts/shoot_safe.py         # 360x740·390x844·412x915 에서 상·하단 인셋을 흉내 내고 촬영 → shots/safe/
python3 scripts/check_layout.py       # 같은 조건에서 상단 인셋·스크롤 영역·가로 넘침을 숫자로 확인
python3 scripts/check_apis.py         # GoPlus·RDAP·DoH 실응답 스모크 테스트
```

- 웹 빌드에서는 네이티브 기기 점검이 **예시 값**(Galaxy S23+ · 웹 미리보기 배지)으로 표시됩니다.
  Android 실기기에서는 같은 화면이 실제 값으로 바뀝니다.
- 웹 미리보기에서는 일부 TLD의 RDAP 응답에 CORS 헤더가 없어 "등록 정보 없음"으로 표시될 수 있습니다(앱에서는 정상 조회).

### 브랜드(로고·서체)

- 심볼: 흰색 + 에메랄드(`#10B981`) 육각 자물쇠 프리즘 + 열쇠구멍. 원본 벡터는 `app/assets/brand/vaultguard-mark.svg`,
  화면에서는 `app/src/components/Brand.tsx`의 `VaultGuardMark`·`Wordmark`·`BrandLockup`이 같은 경로로 그립니다(둘 다 고칠 것).
- 서체: 테크 산세리프 **Oxanium**(Google Fonts, OFL) 800/600 — 워드마크·점수 숫자에만 쓰고 한글 본문은 시스템 산세리프를 유지합니다.
  폰트 파일은 `app/assets/fonts/`에 있고 `App.tsx`의 `useFonts`로 불러옵니다.
- 앱 아이콘·적응형 아이콘·모노크롬·스플래시·파비콘:
  - 바탕화면(런처) 아이콘만 **순수 타이포그래피 `VG.`** — `#0B0D12` 판 위 굵은 흰 Oxanium + 오른쪽 아래 에메랄드 점. 구루픽(`G.`)과 같은 규칙입니다.
  - 앱 안쪽 헤더는 그대로 **자물쇠 프리즘 + `VAULTGUARD`**(`Brand.tsx`)입니다.

```bash
python3 scripts/launcher_assets.py    # app/assets/{icon,android-icon-*,splash-icon,favicon}.png 재생성
python3 scripts/brand_assets.py       # (예전) 심볼 SVG 기반 아이콘 — 지금은 런처 아이콘에 쓰지 않음
```

### 화면 안전여백(SafeArea)

엣지투엣지(Android 15+) + New Architecture 조합에서 `react-native-safe-area-context`가 `insets.top`을
0으로 보고하는 기기가 있어(갤럭시 S23+ 실측) 헤더가 상태바에 반쯤 잘렸습니다. 지금은 `app/src/lib/insets.ts`가
세 가지를 합쳐 상·하단 여백을 정합니다.

1. **네이티브 `windowInsets()`** (`modules/vaultguard-scanner`): 액티비티 창의 `rootWindowInsets`를 읽어
   **앱 내용 뷰 기준**으로 돌려줍니다(엣지투엣지면 상태바 높이, 창이 이미 들어가 있으면 0). 읽기 전용·권한 없음.
2. 라이브러리 인셋(`useSafeAreaInsets`) — 값이 있으면 1번과 함께 최댓값.
3. 둘 다 없을 때만 `status_bar_height` 리소스(최소 24dp).

`SafeAreaProvider`는 `App` 최상단에 두고 폰트 로딩과 무관하게 항상 마운트합니다(`initialMetrics`는 쓰지 않습니다).
바텀시트(SOS·네트워크·Pro)는 `상단 인셋 + 시트 높이 = 화면 높이`로 묶어 작은 화면에서도 위가 화면 밖으로 나가지 않습니다.

---

### APK 빌드
```bash
# GitHub Actions (권장)
gh workflow run build-apk.yml
# 또는 로컬(Android SDK·JDK17 필요)
cd app && npx expo prebuild --platform android --clean && cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```
결과 APK는 Release `apk-N` 에 첨부됩니다. 실기기에서 확인할 것:
1. 기기 탭이 **실기기 실측** 배지로 바뀌는지
2. 켜진 접근성 서비스/설치된 AnyDesk 등이 실제로 잡히는지
3. "접근성 설정 열기"·"앱 정보 열기" 버튼이 시스템 설정으로 이동하는지

---

## 5. 백엔드(실시간 감시) 설정

```bash
supabase link --project-ref <ref>
supabase db push                                  # 001_vaultguard_watch.sql
supabase functions deploy watch-check --no-verify-jwt
supabase functions deploy vaultguard-hibp
supabase secrets set HIBP_API_KEY=<hibp-key>      # 선택(이메일 유출 조회)
supabase secrets set EXPO_ACCESS_TOKEN=<expo-token>  # 선택(푸시 보안 강화)
```

앱 환경변수(`app/.env` 또는 EAS env):

```
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
```

- 위 두 값은 공개되어도 되는 값이며 앱 번들에 들어갑니다. DB는 RLS로 직접 접근이 막혀 있고,
  `vg_sync_watch`·`vg_delete_watch` 두 SECURITY DEFINER 함수만 anon에 열려 있습니다.
- GitHub Secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 넣으면 `watch-check.yml` 크론이 30분마다 워커를 호출합니다.
- 푸시 토큰은 EAS `projectId`가 필요합니다(`app.json`의 `extra.eas.projectId`). EAS 없이 빌드하면 토큰 발급이 실패하고
  앱은 "이 기기에만 저장됨 (서버 미연결)"로 표시합니다.

### 감시 동작
1. 앱이 지갑·알림 설정을 `vg_sync_watch`로 올립니다(Pro + 감시 ON일 때만 서버가 처리).
2. 워커가 기기별 주기(15/60/180분)를 지키며 GoPlus에서 승인을 다시 조회합니다.
3. 직전 스냅샷과 비교해 **새 승인 / 무제한으로 바뀐 승인 / 악성으로 표시된 승인**을 찾습니다.
4. `vg_alerts`에 중복 방지 키로 넣고, 위험한 것만 Expo Push로 보냅니다.
5. 일반 새 승인은 기록만 하고 푸시하지 않습니다(알림 피로 방지).

---

## 6. 알려진 한계 / 다음 단계
- 지갑은 EVM 5개 체인만 지원합니다(솔라나·비트코인 미지원).
- GoPlus v2 승인 API는 토큰 단위 응답이라 승인 수가 매우 많은 지갑은 응답이 큽니다(스캔 1회 1~2회 호출).
- "유출 이력"은 HIBP 키가 없으면 비어 있습니다 — 도메인·2FA 점수는 그대로 동작.
- 기기 점검은 Android 전용입니다(iOS는 예시 화면).
- 실시간 감시의 `is_pro`는 아직 앱이 보낸 값을 신뢰합니다. 출시 전 서버 영수증 검증이 필요합니다.
- 양자 노출 조회는 EVM 전 체인 · BTC · DOGE/LTC/BCH · SOL · TRX · XRP 만 실시간입니다(ADA·XLM·TON·NEAR·APT 등은 화면에 '연결 준비 중'으로 정확히 표시).
- ML-KEM 백업은 이 기기 키로만 열립니다 — 앱을 삭제하거나 기기를 초기화·변경하면 저장된 백업도 열 수 없습니다. 원본 시드구문은 오프라인으로 따로 보관해야 합니다(볼트가드는 시드구문을 보관하지 않습니다).
- 다음: 접근성 서비스 변화 실시간 감지(WorkManager), NFT 승인(ERC-721/1155), Solana 지원, Revoke 딥링크 정확도 개선.

---

## 7. 고지
VaultGuard는 보안 정보를 제공하는 도구이며 자산 손실을 보상하지 않습니다. 표시되는 위험은 공개 데이터 기반 추정치이므로, 최종 확인과 자산 이동은 지갑·거래소 공식 앱에서 직접 하세요. 개인키·시드구문을 요구하지 않으며, 어떤 경우에도 그것을 입력하지 마세요.
