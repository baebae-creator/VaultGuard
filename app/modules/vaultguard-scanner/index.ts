import { requireNativeModule } from 'expo-modules-core';

/**
 * VaultGuard 기기 점검 모듈 (안드로이드).
 *
 * 읽기 전용이다 — 접근성 서비스 목록, 알려진 원격제어 앱 설치 여부, 화면 덮기/출처 미상 설치/개발자 옵션 같은
 * 시스템 설정 값을 읽기만 하고, 어떤 권한도 새로 요구하지 않는다.
 */
export default requireNativeModule('VaultGuardScanner');
