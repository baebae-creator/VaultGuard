"""VaultGuard가 실제로 쓰는 공개 API가 지금도 응답하는지 한 번에 확인한다.

    python3 scripts/check_apis.py

30개 코인 지원 중 '실시간 조회를 붙인' 항목만 검사한다. 실패가 있으면 종료코드 1.
"""
import json
import sys
import urllib.error
import urllib.request

WALLET = "0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296"
SOL_WALLET = "CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq"
USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
BTC = "bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97"
XRP = "rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH"
XLM = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7"
TRX = "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"
DOGE = "DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L"
LTC = "LdP8Qox1VAhCzLJNqrr74YovaWYyNBUWvL"
TON = "EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N"
HBAR = "0.0.2"

failures = []


def get(url, headers=None, timeout=25):
    req = urllib.request.Request(url, headers=headers or {"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, json.loads(r.read().decode())


def post(url, body, timeout=25):
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, json.loads(r.read().decode())


def check(name, fn):
    try:
        detail = fn()
        print(f"  OK   {name} — {detail}")
    except Exception as e:  # noqa: BLE001 - 스모크 테스트는 모든 예외를 보고한다
        failures.append(name)
        print(f"  FAIL {name} — {type(e).__name__}: {str(e)[:160]}")


def is_unlimited(amount) -> bool:
    s = str(amount or "").strip()
    if s.lower() in {"unlimited", "infinite", "max"}:
        return True
    return s.isdigit() and len(s.lstrip("0")) >= 40


# ---------------------------------------------------------------------------
# EVM (GoPlus)
# ---------------------------------------------------------------------------
def evm_approvals():
    status, data = get(f"https://api.gopluslabs.io/api/v2/token_approval_security/1?addresses={WALLET}")
    assert data.get("code") == 1, f"code {data.get('code')}"
    tokens = data.get("result") or []
    approvals = sum(len(t.get("approved_list") or []) for t in tokens)
    unlimited = sum(1 for t in tokens for a in (t.get("approved_list") or []) if is_unlimited(a.get("approved_amount")))
    return f"http {status} · 토큰 {len(tokens)} · 승인 {approvals} · 무제한 {unlimited}"


def evm_avalanche_risk():
    # GoPlus 승인 API는 Ethereum·BNB·Polygon·Base·Arbitrum만 지원한다.
    # Avalanche 등은 주소 평판(address_security)만 조회한다.
    status, data = get(f"https://api.gopluslabs.io/api/v1/address_security/{WALLET}?chain_id=43114")
    assert data.get("code") == 1, f"code {data.get('code')}"
    return f"http {status} · Avalanche 평판 조회 정상"


def evm_address_risk():
    status, data = get(f"https://api.gopluslabs.io/api/v1/address_security/{WALLET}?chain_id=1")
    assert data.get("code") == 1, f"code {data.get('code')}"
    flags = [k for k, v in (data.get("result") or {}).items() if v == "1"]
    return f"http {status} · 플래그 {flags or '없음'}"


# ---------------------------------------------------------------------------
# 솔라나
# ---------------------------------------------------------------------------
def solana_rpc():
    status, data = post("https://api.mainnet-beta.solana.com", {"jsonrpc": "2.0", "id": 1, "method": "getBalance", "params": [SOL_WALLET]})
    lamports = (data.get("result") or {}).get("value")
    assert lamports is not None, data.get("error")
    status2, data2 = post(
        "https://api.mainnet-beta.solana.com",
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getTokenAccountsByOwner",
            "params": [
                SOL_WALLET,
                {"programId": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"},
                {"encoding": "jsonParsed"},
            ],
        },
    )
    vals = (data2.get("result") or {}).get("value") or []
    delegates = sum(1 for v in vals if "delegate" in v["account"]["data"]["parsed"]["info"])
    return f"http {status}/{status2} · SOL {lamports / 1e9:.4f} · 토큰계정 {len(vals)} · 위임 {delegates}"


def goplus_solana():
    status, data = get(f"https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses={USDC_MINT}")
    assert data.get("code") == 1, f"code {data.get('code')}"
    row = (data.get("result") or {}).get(USDC_MINT) or {}
    return f"http {status} · 보유자 {row.get('holder_count')} · freezable {row.get('freezable', {}).get('status')}"


# ---------------------------------------------------------------------------
# 비트코인 계열
# ---------------------------------------------------------------------------
def bitcoin():
    status, data = get(f"https://mempool.space/api/address/{BTC}")
    st = data["chain_stats"]
    status2, txs = get(f"https://mempool.space/api/address/{BTC}/txs")
    bal = (st["funded_txo_sum"] - st["spent_txo_sum"]) / 1e8
    return f"http {status}/{status2} · 잔액 {bal:.8f} BTC · 거래 {st['tx_count']} · 최근 {len(txs)}"


def blockcypher():
    out = []
    for coin, addr in (("doge", DOGE), ("ltc", LTC)):
        status, data = get(f"https://api.blockcypher.com/v1/{coin}/main/addrs/{addr}?limit=5")
        out.append(f"{coin} http {status} · 잔액 {data.get('balance', 0) / 1e8:.6f} · tx {data.get('n_tx')}")
    return " | ".join(out)


# ---------------------------------------------------------------------------
# 계정형 체인
# ---------------------------------------------------------------------------
def xrp():
    status, data = post(
        "https://xrplcluster.com",
        {"jsonrpc": "2.0", "id": 1, "method": "account_info", "params": [{"account": XRP, "ledger_index": "validated"}]},
    )
    acc = (data.get("result") or {}).get("account_data")
    assert acc, data.get("error") or data.get("result", {}).get("error")
    return f"http {status} · 잔액 {int(acc['Balance']) / 1e6:.2f} XRP · seq {acc['Sequence']}"


def stellar():
    status, data = get(f"https://horizon.stellar.org/accounts/{XLM}")
    native = next((b for b in data.get("balances", []) if b.get("asset_type") == "native"), None)
    return f"http {status} · 잔액 {native['balance'] if native else '?'} XLM"


def tron():
    status, data = get(f"https://api.trongrid.io/v1/accounts/{TRX}")
    row = (data.get("data") or [{}])[0]
    status2, appr = get(f"https://apilist.tronscanapi.com/api/account/approve/list?address={TRX}&start=0&limit=20")
    return f"http {status}/{status2} · TRX {(row.get('balance') or 0) / 1e6:.2f} · 승인 {appr.get('total', len(appr.get('data') or []))}"


def ton():
    status, data = get(f"https://tonapi.io/v2/accounts/{TON}")
    return f"http {status} · {data.get('balance', 0) / 1e9:.4f} TON · {data.get('status')}"


def hedera():
    status, data = get(f"https://mainnet-public.mirrornode.hedera.com/api/v1/accounts/{HBAR}")
    return f"http {status} · {(data.get('balance') or {}).get('balance', 0) / 1e8:.2f} HBAR"


# ---------------------------------------------------------------------------
# 기타(도메인·메일)
# ---------------------------------------------------------------------------
def rdap():
    status, data = get("https://rdap.org/domain/github.com")
    reg = next((e["eventDate"] for e in data.get("events", []) if e.get("eventAction") == "registration"), None)
    return f"http {status} · github.com 등록일 {reg}"


def doh():
    status, data = get("https://cloudflare-dns.com/dns-query?name=gmail.com&type=MX", headers={"Accept": "application/dns-json"})
    return f"http {status} · MX {len(data.get('Answer') or [])}개"


def main():
    print("VaultGuard 공개 API 스모크 테스트")
    check("1) GoPlus EVM 승인(Ethereum)", evm_approvals)
    check("2) GoPlus 주소 평판(Avalanche)", evm_avalanche_risk)
    check("3) GoPlus 주소 평판", evm_address_risk)
    check("4) Solana RPC 잔액·토큰계정·위임", solana_rpc)
    check("5) GoPlus Solana 토큰 위험", goplus_solana)
    check("6) mempool.space 비트코인", bitcoin)
    check("7) BlockCypher 도지·라이트코인", blockcypher)
    check("8) XRP Ledger(ripplecluster)", xrp)
    check("9) 스텔라 Horizon", stellar)
    check("10) 트론 TronGrid·TronScan", tron)
    check("11) 톤 tonapi", ton)
    check("12) 헤데라 미러노드", hedera)
    check("13) RDAP 도메인 등록일", rdap)
    check("14) Cloudflare DoH (MX)", doh)

    if failures:
        print(f"\n실패 {len(failures)}건: {', '.join(failures)}")
        return 1
    print("\n모두 정상")
    return 0


if __name__ == "__main__":
    sys.exit(main())
