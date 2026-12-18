/**
 * 양자보안 정책 문구 테스트 — 2026-12-18 확정 내용이 영·한 화면에 모두 남아 있는지 지킨다.
 *
 * · 무료: 단일 주소 양자 점검 하루 1회 / Pro: ML-KEM 백업·복구, 다중 지갑, 변동·푸시 감시
 * · ML-KEM 백업은 이 기기(Android Keystore) 전용 — 앱 삭제·초기화·기기 변경 시 복구 불가
 * · 100% 읽기 전용(개인키·시드구문 미수집) 원칙과 같은 말을 쓴다
 */
import { describe, expect, it } from 'vitest';
import { translate, type Key, type Lang } from '../src/lib/i18n';

const LANGS: Lang[] = ['en', 'ko'];

const text = (lang: Lang, key: Key) => translate(lang, key);

describe('무료 / Pro 구분 공지', () => {
  it('양자 탭에 무료·Pro 카드 문구가 두 언어 모두 있다', () => {
    for (const lang of LANGS) {
      expect(text(lang, 'q.fpTitle').length).toBeGreaterThan(5);
      expect(text(lang, 'q.fpFree')).toMatch(/one|1|하루|한/);
      expect(text(lang, 'q.fpPro')).toMatch(/ML-KEM/);
      expect(text(lang, 'q.fpPro')).toMatch(/wallet|지갑/);
    }
  });

  it('시작 배지·버튼 문구가 무료 하루 1회를 말한다', () => {
    expect(text('en', 'q.free')).toMatch(/1/);
    expect(text('ko', 'q.free')).toMatch(/1/);
    expect(text('en', 'q.pillFree')).toMatch(/\{n\}/);
    expect(text('ko', 'q.pillFree')).toMatch(/\{n\}/);
  });

  it('Pro 한도 페이월이 양자 점검 1회를 빠뜨리지 않는다', () => {
    expect(text('en', 'pro.body.quota')).toMatch(/quantum/);
    expect(text('ko', 'pro.body.quota')).toMatch(/양자/);
  });
});

describe('ML-KEM 백업 — 이 기기 전용 경고', () => {
  it('경고 제목과 본문이 두 언어 모두 있다', () => {
    for (const lang of LANGS) {
      expect(text(lang, 'q.bk.warnTitle').length).toBeGreaterThan(10);
      expect(text(lang, 'q.bk.warnBody').length).toBeGreaterThan(60);
      // 기기 전용 · 삭제/초기화/변경 시 복구 불가
      expect(text(lang, 'q.bk.warnBody')).toMatch(/Keystore/);
      expect(text(lang, 'q.bk.warnBody')).toMatch(/delete|삭제/);
      // 원본 시드구문 오프라인 보관
      expect(text(lang, 'q.bk.warnBody')).toMatch(/seed phrase|시드구문/);
      expect(text(lang, 'q.bk.warnBody')).toMatch(/offline|오프라인/);
    }
  });

  it('백업 생성 직후에도 같은 경고가 다시 나온다', () => {
    expect(text('en', 'q.bk.created')).toMatch(/device only/);
    expect(text('ko', 'q.bk.created')).toMatch(/이 기기 전용/);
    expect(text('en', 'q.bk.createdWarn')).toMatch(/this device only/);
    expect(text('ko', 'q.bk.createdWarn')).toMatch(/이 기기/);
  });

  it('영어·한국어 문구가 서로 다르다(번역 누락 없음)', () => {
    const keys: Key[] = ['q.bk.warnTitle', 'q.bk.warnBody', 'q.bk.proTitle', 'q.bk.proBody', 'q.bk.proCta'];
    for (const key of keys) expect(text('en', key)).not.toBe(text('ko', key));
  });
});

describe('읽기 전용 원칙', () => {
  it('백업 화면 안내가 개인키·시드구문 미수집을 밝힌다', () => {
    expect(text('en', 'q.bk.readOnly')).toMatch(/read-only/i);
    expect(text('en', 'q.bk.readOnly')).toMatch(/private key|seed phrase/);
    expect(text('ko', 'q.bk.readOnly')).toMatch(/읽기 전용/);
    expect(text('ko', 'q.bk.readOnly')).toMatch(/개인키|시드구문/);
    expect(text('en', 'q.fpNote')).toMatch(/private key/);
    expect(text('ko', 'q.fpNote')).toMatch(/개인키/);
  });
});
