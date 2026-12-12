"""VaultGuard가 쓰는 공개 API가 실제로 응답하는지 확인한다(배포 전 스모크 테스트).

    python3 scripts/check_apis.py
"""
import json
import urllib.request

WALLET = "0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296"


def get(url, headers=None, timeout=25):
    req = urllib.request.Request(url, headers=headers or {"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, json.loads(r.read().decode())


def is_unlimited(amount) -> bool:
    s = str(amount or "").strip()
    if s.lower() in {"unlimited", "infinite", "max"}:
        return True
    return s.isdigit() and len(s.lstrip("0")) >= 40


def main():
    print("1) GoPlus 승인 목록")
    status, data = get(f"https://api.gopluslabs.io/api/v2/token_approval_security/1?addresses={WALLET}")
    tokens = data.get("result") or []
    approvals = sum(len(t.get("approved_list") or []) for t in tokens)
    unlimited = sum(1 for t in tokens for a in (t.get("approved_list") or []) if is_unlimited(a.get("approved_amount")))
    print(f"   http {status} · code {data.get('code')} · 토큰 {len(tokens)} · 승인 {approvals} · 무제한 {unlimited}")

    print("2) GoPlus 주소 평판")
    status, data = get(f"https://api.gopluslabs.io/api/v1/address_security/{WALLET}?chain_id=1")
    flags = [k for k, v in (data.get("result") or {}).items() if v == "1"]
    print(f"   http {status} · code {data.get('code')} · 켜진 플래그 {flags or '없음'}")

    print("3) RDAP 도메인 등록일")
    status, data = get("https://rdap.org/domain/github.com")
    reg = next((e["eventDate"] for e in data.get("events", []) if e.get("eventAction") == "registration"), None)
    print(f"   http {status} · github.com 등록일 {reg}")

    print("4) Cloudflare DoH (MX)")
    status, data = get(
        "https://cloudflare-dns.com/dns-query?name=gmail.com&type=MX",
        headers={"Accept": "application/dns-json"},
    )
    print(f"   http {status} · MX 레코드 {len(data.get('Answer') or [])}개")


if __name__ == "__main__":
    main()
