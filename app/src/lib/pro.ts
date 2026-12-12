/**
 * 인앱결제(Pro 구독) 연결 지점.
 *
 * MVP 에서는 스토어 빌드가 없으므로 로컬 모의 구매로 동작하고 Pro 상태는 기기에 저장된다.
 * 실제 출시 때 바꿀 곳은 두 곳뿐이다.
 *  1) `purchasePro` / `restorePro` 안에서 RevenueCat SDK 로 교체
 *     - 상품 ID: vg.pro.monthly (월 2,900원) / vg.pro.yearly (연 24,000원)
 *     - 구독 그룹: vaultguard_pro
 *  2) Play Console 에 위 상품 등록 + 영수증 검증(서버 또는 RevenueCat)
 *
 * 화면은 이 모듈의 결과만 보고 동작하므로 UI 는 그대로 쓸 수 있다.
 */
import { PLANS, YEARLY_PER_MONTH } from '../store';

export type PurchaseResult = 'purchased' | 'cancelled' | 'failed';
export type PlanId = keyof typeof PLANS;

export interface Offer {
  plan: PlanId;
  productId: string;
  price: number;
  label: string;
  perks: string[];
}

export const OFFERS: Offer[] = [
  {
    plan: 'monthly',
    productId: PLANS.monthly.id,
    price: PLANS.monthly.price,
    label: PLANS.monthly.label,
    perks: ['지갑 승인 스캔 무제한', '다중 지갑 · 실시간 감시', '링크·이메일 점검 무제한', '위험 승인 즉시 푸시'],
  },
  {
    plan: 'yearly',
    productId: PLANS.yearly.id,
    price: PLANS.yearly.price,
    label: PLANS.yearly.label,
    perks: [`월 ${YEARLY_PER_MONTH.toLocaleString('en-US')}원꼴`, '모든 Pro 기능 1년'],
  },
];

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
