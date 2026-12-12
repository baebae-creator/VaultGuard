/**
 * 인앱결제(Pro 구독) 연결 지점.
 *
 * MVP 에서는 스토어 빌드가 없으므로 로컬 모의 구매로 동작하고 Pro 상태는 기기에 저장된다.
 * 실제 출시 때 바꿀 곳은 두 곳뿐이다.
 *  1) `purchasePro` / `restorePro` 안에서 RevenueCat SDK 로 교체
 *     - 상품 ID: vg.pro.monthly / vg.pro.yearly / vg.pro.lifetime
 *     - 구독 그룹: vaultguard_pro
 *  2) Play Console·App Store Connect 에 위 상품 등록 + 영수증 검증(서버 또는 RevenueCat)
 *
 * 화면은 이 모듈의 결과만 보고 동작하므로 UI 는 그대로 쓸 수 있다.
 */
import { translate, type Lang } from './i18n';
import { PLANS, planPerMonth, planPrice, type PlanId } from '../store';

export type PurchaseResult = 'purchased' | 'cancelled' | 'failed';
export type { PlanId };

export interface Offer {
  plan: PlanId;
  productId: string;
  /** 통화 단위 그대로의 숫자(달러 또는 원) */
  price: number;
  /** 화면에 그대로 쓰는 가격 문자열 */
  label: string;
  perks: string[];
}

/** 언어권에 맞는 요금제 목록. 영어는 달러, 한국어는 원. */
export function offers(lang: Lang): Offer[] {
  const price = (p: PlanId) => planPrice(lang, p);
  return [
    {
      plan: 'monthly',
      productId: PLANS.monthly.id,
      price: lang === 'ko' ? PLANS.monthly.krw : PLANS.monthly.usd,
      label: price('monthly'),
      perks: [translate(lang, 'pro.perksMonthly', { price: price('monthly') })],
    },
    {
      plan: 'yearly',
      productId: PLANS.yearly.id,
      price: lang === 'ko' ? PLANS.yearly.krw : PLANS.yearly.usd,
      label: price('yearly'),
      perks: [translate(lang, 'pro.perksYearly', { per: planPerMonth(lang, 'yearly') })],
    },
    {
      plan: 'lifetime',
      productId: PLANS.lifetime.id,
      price: lang === 'ko' ? PLANS.lifetime.krw : PLANS.lifetime.usd,
      label: price('lifetime'),
      perks: [translate(lang, 'pro.perksLifetime')],
    },
  ];
}

export async function purchasePro(plan: PlanId): Promise<PurchaseResult> {
  if (__DEV__) {
    await new Promise((r) => setTimeout(r, 350));
    return PLANS[plan] ? 'purchased' : 'failed';
  }
  // 출시 빌드에서는 실제 결제만 통과시킨다.
  return 'failed';
}

export async function restorePro(): Promise<boolean> {
  return false;
}
