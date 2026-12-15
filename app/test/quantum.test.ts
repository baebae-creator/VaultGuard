/**
 * 양자 내성 판정 규칙·응답 해석 테스트.
 * 네트워크를 타지 않는다 — 실제 API 응답 모양을 그대로 넣고 숫자만 검증한다.
 */
import { describe, expect, it } from 'vitest';
import {
  QUANTUM_WEIGHTS,
  blockcypherFacts,
  evmFacts,
  exposureOf,
  guidanceFor,
  hexToBigInt,
  hexToNumber,
  mempoolFacts,
  modelForFamily,
  scoreQuantum,
  solanaFacts,
  tronscanFacts,
  xrpFacts,
  type QuantumFacts,
} from '../src/lib/quantum-core';

const facts = (over: Partial<QuantumFacts> = {}): QuantumFacts => ({
  model: 'revealed-on-sign',
  signed: false,
  outgoing: 0,
  incoming: 0,
  balanceAtRisk: false,
  delegated: false,
  ...over,
});

describe('hex 해석', () => {
  it('0x 접두 유무를 모두 받는다', () => {
    expect(hexToBigInt('0x10')).toBe(16n);
    expect(hexToBigInt('10')).toBe(16n);
    expect(hexToBigInt('0x0')).toBe(0n);
    expect(hexToBigInt(undefined)).toBe(0n);
    expect(hexToBigInt('0xzz')).toBe(0n);
  });

  it('큰 잔액도 정밀도 손실 없이 bigint 로 읽는다', () => {
    // 1,234,567 ETH 상당(wei)
    expect(hexToBigInt('0x1056e02dc4bb2ddbc0000')).toBe(1234567000000000000000000n);
  });

  it('nonce 는 숫자로, 이상값은 null 로', () => {
    expect(hexToNumber('0x7e9')).toBe(2025);
    expect(hexToNumber('0x0')).toBe(0);
    expect(hexToNumber(null)).toBeNull();
    expect(hexToNumber('0x')).toBeNull();
    expect(hexToNumber('0xGG')).toBeNull();
  });
});

describe('체인별 사실 해석', () => {
  it('EVM — 서명 이력이 없는 주소는 hidden, 잔액이 있으면 자금 위험', () => {
    const f = evmFacts({ nonce: '0x0', balance: '0xde0b6b3a7640000', code: '0x' });
    expect(f).toMatchObject({ model: 'revealed-on-sign', signed: false, outgoing: 0, balanceAtRisk: true, delegated: false });
    expect(exposureOf(f)).toBe('hidden');
  });

  it('EVM — 한 번이라도 서명했으면 exposed', () => {
    const f = evmFacts({ nonce: '0x1', balance: '0x0', code: '0x' });
    expect(f.signed).toBe(true);
    expect(f.outgoing).toBe(1);
    expect(exposureOf(f)).toBe('exposed');
  });

  it('EVM — 컨트랙트 계정은 키가 없다', () => {
    const f = evmFacts({ nonce: '0x0', balance: '0x0', code: '0x6080604052' });
    expect(f.model).toBe('no-key');
    expect(scoreQuantum(f).exposure).toBe('none');
    expect(scoreQuantum(f).score).toBe(100);
  });

  it('EVM — EIP-7702 위임 EOA 는 코드가 있어도 키가 살아 있다', () => {
    const f = evmFacts({ nonce: '0x5', balance: '0x0', code: '0xef0100' + 'ab'.repeat(20) });
    expect(f.model).toBe('revealed-on-sign');
    expect(f.delegated).toBe(true);
    expect(f.signed).toBe(true);
  });

  it('EVM — RPC 가 nonce 를 못 주면 판정 불가', () => {
    const f = evmFacts({ nonce: null, balance: '0x0', code: '0x' });
    expect(f.signed).toBeNull();
    expect(scoreQuantum(f).score).toBeNull();
  });

  it('비트코인 — spent_txo_count 가 곧 "서명한 적 있음"', () => {
    const spent = mempoolFacts({
      chain_stats: { funded_txo_count: 366, funded_txo_sum: 533475984316343, spent_txo_count: 296, spent_txo_sum: 517774975978040, tx_count: 358 },
    });
    expect(spent.signed).toBe(true);
    expect(spent.outgoing).toBe(296);
    expect(spent.balanceAtRisk).toBe(true);

    const fresh = mempoolFacts({ chain_stats: { funded_txo_count: 3, funded_txo_sum: 5000, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 3 } });
    expect(fresh.signed).toBe(false);
    expect(fresh.balanceAtRisk).toBe(true);
    expect(exposureOf(fresh)).toBe('hidden');
  });

  it('도지·라이트코인·비캐시 — total_sent 로 판단', () => {
    const f = blockcypherFacts({ total_sent: 4385328250307366598, total_received: 4385334473845834264, balance: 6223538467666, n_tx: 1488 });
    expect(f.signed).toBe(true);
    expect(f.outgoing).toBeNull();
    expect(f.balanceAtRisk).toBe(true);
    expect(blockcypherFacts({ total_sent: 0, balance: 0, n_tx: 0 }).signed).toBe(false);
  });

  it('트론 — transactions_out 으로 판단, 토큰 보유도 자금', () => {
    const f = tronscanFacts({ transactions_out: 8, transactions_in: 2334, balance: 0, trc20token_balances: [{}] });
    expect(f.signed).toBe(true);
    expect(f.outgoing).toBe(8);
    expect(f.incoming).toBe(2334);
    expect(f.balanceAtRisk).toBe(true);
  });

  it('XRP — 활성화 전 계정은 서명 0회, Sequence 가 서명 횟수', () => {
    expect(xrpFacts({ account_data: null })).toMatchObject({ signed: false, outgoing: 0, balanceAtRisk: false });
    const f = xrpFacts({ account_data: { Sequence: 45, Balance: '1115551346' } });
    expect(f.signed).toBe(true);
    expect(f.outgoing).toBe(45);
    expect(f.balanceAtRisk).toBe(true);
  });

  it('솔라나 — 주소가 곧 공개키라 구조적 노출', () => {
    const f = solanaFacts({ lamports: 15568700, signatures: 100 });
    expect(f.model).toBe('always-onchain');
    expect(exposureOf(f)).toBe('structural');
    expect(f.balanceAtRisk).toBe(true);
  });

  it('체인 계열 → 노출 방식', () => {
    expect(modelForFamily('solana')).toBe('always-onchain');
    expect(modelForFamily('evm')).toBe('revealed-on-sign');
    expect(modelForFamily('btc')).toBe('revealed-on-sign');
    expect(modelForFamily('tron')).toBe('revealed-on-sign');
    expect(modelForFamily('near', 'a'.repeat(64))).toBe('always-onchain');
    expect(modelForFamily('near', 'alice.near')).toBe('revealed-on-sign');
    expect(modelForFamily('ada')).toBe('unknown');
    expect(modelForFamily('xmr')).toBe('unknown');
  });
});

describe('Quantum Readiness Score', () => {
  it('서명 0회 + 입금 0회 = 100점(안전)', () => {
    const v = scoreQuantum(facts());
    expect(v.score).toBe(100);
    expect(v.level).toBe('safe');
    expect(v.exposure).toBe('hidden');
    expect(v.deductions).toHaveLength(0);
  });

  it('서명 0회지만 같은 주소로 계속 받았으면 재사용 감점만', () => {
    const v = scoreQuantum(facts({ incoming: 12 }));
    expect(v.score).toBe(100 - QUANTUM_WEIGHTS.incomeReuse);
    expect(v.level).toBe('safe');
    expect(v.deductions.map((d) => d.id)).toEqual(['reuse-incoming']);
  });

  it('서명 1회 = 공개키 영구 노출 → 위험', () => {
    const v = scoreQuantum(facts({ signed: true, outgoing: 1 }));
    expect(v.exposure).toBe('exposed');
    expect(v.score).toBe(45);
    expect(v.level).toBe('danger');
  });

  it('노출 + 잔액 = 자금 위험까지 반영', () => {
    const v = scoreQuantum(facts({ signed: true, outgoing: 3, balanceAtRisk: true }));
    expect(v.score).toBe(45 - QUANTUM_WEIGHTS.valueExposed);
    expect(v.deductions.map((d) => d.id)).toEqual(['exposed', 'value-at-risk']);
  });

  it('노출 + 잔액 + 10건 이상 서명 = 가장 낮은 구간', () => {
    const v = scoreQuantum(facts({ signed: true, outgoing: 25, balanceAtRisk: true }));
    expect(v.score).toBe(100 - QUANTUM_WEIGHTS.exposedBySigning - QUANTUM_WEIGHTS.valueExposed - QUANTUM_WEIGHTS.heavyReuse);
    expect(v.level).toBe('danger');
  });

  it('솔라나(구조적 노출) — 빈 계정도 주의, 자금이 있으면 위험', () => {
    const empty = scoreQuantum(facts({ model: 'always-onchain', signed: null, outgoing: null }));
    expect(empty.exposure).toBe('structural');
    expect(empty.score).toBe(60);
    expect(empty.level).toBe('warn');

    const funded = scoreQuantum(facts({ model: 'always-onchain', signed: null, balanceAtRisk: true }));
    expect(funded.score).toBe(50);
    expect(funded.level).toBe('danger');
  });

  it('EIP-7702 위임은 추가 감점', () => {
    const v = scoreQuantum(facts({ signed: true, outgoing: 1, delegated: true }));
    expect(v.score).toBe(100 - QUANTUM_WEIGHTS.exposedBySigning - QUANTUM_WEIGHTS.delegated);
  });

  it('점수는 0 아래로 내려가지 않는다', () => {
    const v = scoreQuantum(facts({ signed: true, outgoing: 99, balanceAtRisk: true, incoming: 500, delegated: true }));
    expect(v.score).toBeGreaterThanOrEqual(0);
    expect(v.level).toBe('danger');
  });

  it('컨트랙트(키 없음)는 100점이되 노출 없음으로 표시', () => {
    const v = scoreQuantum(facts({ model: 'no-key', signed: null, outgoing: null }));
    expect(v.score).toBe(100);
    expect(v.exposure).toBe('none');
  });
});

describe('대응 가이드', () => {
  it('아직 드러나지 않은 주소는 "계속 수신만" 안내', () => {
    const f = facts({ incoming: 0 });
    expect(guidanceFor(f, scoreQuantum(f))).toContain('keep-hidden');
    expect(guidanceFor(f, scoreQuantum(f))).not.toContain('move-funds');
  });

  it('노출 + 잔액이면 자금 이동이 첫 안내', () => {
    const f = facts({ signed: true, outgoing: 4, balanceAtRisk: true });
    const g = guidanceFor(f, scoreQuantum(f));
    expect(g[0]).toBe('move-funds');
    expect(g).toContain('fresh-address');
  });

  it('솔라나는 새 주소·결제별 새 계정·스마트 월렛 안내', () => {
    const f = facts({ model: 'always-onchain', signed: null, balanceAtRisk: true });
    const g = guidanceFor(f, scoreQuantum(f));
    expect(g).toEqual(expect.arrayContaining(['move-funds', 'fresh-address', 'per-payment', 'pq-wallet', 'smart-wallet']));
  });

  it('컨트랙트는 키 없음 안내 하나', () => {
    const f = facts({ model: 'no-key', signed: null });
    expect(guidanceFor(f, scoreQuantum(f))).toEqual(['no-key']);
  });
});
