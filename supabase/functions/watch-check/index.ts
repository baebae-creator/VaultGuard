// VaultGuard — 실시간 지갑 감시 워커 (Supabase Edge Function · Deno)
//
// 하는 일 (30분 크론)
//  1) 감시가 켜진 Pro 기기의 지갑을 가져온다 (기기별 확인 주기 존중).
//  2) GoPlus 공개 API 로 지갑의 토큰 승인 목록을 다시 조회한다.
//  3) 직전 스냅샷(vg_approval_snapshots)과 비교해
//       · 새 승인          (new_approval)
//       · 무제한 승인      (unlimited)
//       · 악성 주소 승인   (malicious)
//     을 찾아 vg_alerts 에 넣고 Expo Push 로 보낸다.
//  4) 스냅샷을 갱신하고 last_checked_at 을 남긴다.
//
// 배포
//   supabase functions deploy watch-check --no-verify-jwt
//   supabase secrets set EXPO_ACCESS_TOKEN=...        (선택)
//   cron: .github/workflows/watch-check.yml 또는 pg_cron
//
// 보안
//  · 이 함수는 service_role 키로만 호출한다(아래에서 Authorization 검사).
//  · 저장·전송하는 것은 공개 지갑 주소·체인·푸시 토큰뿐이다. 서명·개인키는 다루지 않는다.
//  · GoPlus 는 무인증 공개 API 라 키가 필요 없다. EXPO_ACCESS_TOKEN 은 푸시 보안 강화용 선택 값.

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EXPO_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";

// 앱은 네트워크 키('eth'·'bnb'…)를 보낸다. GoPlus 승인 API는 EVM 체인 숫자만 받으므로 여기서 매핑한다.
// 솔라나·트론·비트코인 등은 이 워커가 아직 승인 감시를 하지 않는다(앱에서 수동 점검).
const CHAIN_IDS: Record<string, string> = {
  eth: "1",
  bnb: "56",
  pol: "137",
  base: "8453",
  arb: "42161",
  op: "10",
  avax: "43114",
  etc: "61",
};
const MAX_WALLETS_PER_RUN = 60;
const CHAINS_LEGACY = new Set(["1", "10", "56", "61", "137", "8453", "42161", "43114"]);

interface DeviceRow {
  expo_push_token: string;
  is_pro: boolean;
  watch_enabled: boolean;
  interval_min: number;
  alert_approval: boolean;
  alert_phishing: boolean;
}

interface WalletRow {
  id: string;
  device_id: string;
  address: string;
  chain_id: string;
  label: string | null;
  last_checked_at: string | null;
  vg_devices: DeviceRow | DeviceRow[] | null;
}

interface GpApproval {
  approved_contract: string;
  approved_amount: string;
  address_info?: {
    contract_name?: string | null;
    tag?: string | null;
    doubt_list?: number;
    trust_list?: number;
    is_open_source?: number;
  } | null;
}

interface GpToken {
  token_address: string;
  token_symbol: string;
  decimals: number;
  malicious_address: number;
  malicious_behavior?: string[] | null;
  approved_list: GpApproval[];
}

interface Snapshot {
  wallet_id: string;
  token_address: string;
  token_symbol: string | null;
  spender: string;
  approved_amount: string | null;
  unlimited: boolean;
  malicious: boolean;
  risk_level: string | null;
}

interface NewAlert {
  wallet_id: string;
  device_id: string;
  kind: string;
  severity: string;
  dedupe_key: string;
  title: string;
  body: string;
  push: boolean;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
  });

async function sb(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`supabase ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

const short = (a: string, n = 4) => (a.length <= n * 2 + 2 ? a : `${a.slice(0, n + 2)}…${a.slice(-n)}`);

function isUnlimited(amount: string | null | undefined): boolean {
  if (!amount) return false;
  const t = String(amount).trim();
  if (/^(unlimited|infinite|max)$/i.test(t)) return true;
  return t.replace(/^0+/, "").length >= 40;
}

/** GoPlus 승인 목록 조회(최대 3회 재시도). */
async function fetchApprovals(chainId: string, address: string): Promise<GpToken[]> {
  const url = `https://api.gopluslabs.io/api/v2/token_approval_security/${chainId}?addresses=${address}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`goplus ${res.status}`);
      const data = (await res.json()) as { code: number; result: GpToken[] | null };
      if (data.code !== 1) throw new Error(`goplus code ${data.code}`);
      return data.result ?? [];
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  return [];
}

function flatten(tokens: GpToken[], walletId: string): Snapshot[] {
  const out: Snapshot[] = [];
  for (const t of tokens) {
    for (const a of t.approved_list ?? []) {
      const info = a.address_info ?? {};
      const unlimited = isUnlimited(a.approved_amount);
      const malicious =
        Number(info.doubt_list ?? 0) > 0 ||
        Number(t.malicious_address ?? 0) > 0 ||
        (t.malicious_behavior ?? []).length > 0;
      out.push({
        wallet_id: walletId,
        token_address: t.token_address,
        token_symbol: t.token_symbol || null,
        spender: a.approved_contract,
        approved_amount: a.approved_amount ?? null,
        unlimited,
        malicious,
        risk_level: malicious ? "danger" : unlimited ? "warn" : "safe",
      });
    }
  }
  return out;
}

const keyOf = (s: { token_address: string; spender: string }) => `${s.token_address}:${s.spender}`;

/** Expo Push 발송. 반환값: 토큰이 더 이상 유효하지 않은지(앱 삭제 등). */
async function sendPush(messages: unknown[]): Promise<{ sent: number; deadToken: boolean }> {
  let sent = 0;
  let deadToken = false;
  if (!messages.length) return { sent, deadToken };
  for (let i = 0; i < messages.length; i += 90) {
    const chunk = messages.slice(i, i + 90);
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(EXPO_TOKEN ? { Authorization: `Bearer ${EXPO_TOKEN}` } : {}),
        },
        body: JSON.stringify(chunk),
      });
      const body = (await res.json().catch(() => ({}))) as {
        data?: { status?: string; details?: { error?: string } }[];
      };
      for (const t of body.data ?? []) {
        if (t.status === "ok") sent++;
        if (t.details?.error === "DeviceNotRegistered") deadToken = true;
      }
    } catch {
      // 네트워크 실패: 알림 행은 delivered_at 이 비어 있는 채로 남는다(기록 용도).
    }
  }
  return { sent, deadToken };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, content-type, x-cron-secret",
      },
    });
  }
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "supabase env missing" }, 500);

  const auth = req.headers.get("Authorization") ?? "";
  const cronSecret = req.headers.get("x-cron-secret") ?? "";
  const allowed = auth === `Bearer ${SERVICE_KEY}` || (SERVICE_KEY && cronSecret === SERVICE_KEY);
  if (!allowed) return json({ error: "unauthorized" }, 401);

  const now = Date.now();
  const stats = { wallets: 0, tokens: 0, approvals: 0, alerts: 0, pushed: 0, skipped: 0 };

  try {
    // 1) 감시 중인 지갑 + 기기 설정
    // 감시 대상만 서버에서 거르고(inner join), 가장 오래 확인 안 한 지갑부터 가져온다.
    // (예전에는 전체를 받아 앞 60개만 봐서, 꺼진 기기의 지갑이 자리를 차지하면 뒤 지갑이 영영 확인되지 않았다.)
    const walletsRes = await sb(
      "/rest/v1/vg_watch_wallets?active=eq.true" +
        "&select=id,device_id,address,chain_id,label,last_checked_at,vg_devices!inner(expo_push_token,is_pro,watch_enabled,interval_min,alert_approval,alert_phishing)" +
        "&vg_devices.is_pro=eq.true&vg_devices.watch_enabled=eq.true&vg_devices.alert_approval=eq.true" +
        `&order=last_checked_at.asc.nullsfirst&limit=${MAX_WALLETS_PER_RUN * 3}`,
    );
    const all = (await walletsRes.json()) as WalletRow[];
    // 확인 주기가 지난 지갑만 남기고, 이번 실행 처리량을 제한한다.
    const due = all.filter((w) => {
      const d = Array.isArray(w.vg_devices) ? w.vg_devices[0] : w.vg_devices;
      if (!d || !w.last_checked_at) return true;
      const elapsedMin = (now - Date.parse(w.last_checked_at)) / 60000;
      return elapsedMin >= Math.max(5, d.interval_min - 2);
    });
    stats.skipped += all.length - due.length;
    const wallets = due.slice(0, MAX_WALLETS_PER_RUN);

    for (const w of wallets) {
      const devRaw = w.vg_devices;
      const dev = Array.isArray(devRaw) ? devRaw[0] : devRaw;
      if (!dev || !dev.is_pro || !dev.watch_enabled || !dev.alert_approval) {
        stats.skipped++;
        continue;
      }
      const chain = CHAIN_IDS[w.chain_id] ?? (CHAINS_LEGACY.has(w.chain_id) ? w.chain_id : null);
      if (!chain) {
        stats.skipped++;
        continue;
      }
      // 확인 주기는 위 due 필터에서 이미 지켰다.

      stats.wallets++;
      let tokens: GpToken[];
      try {
        tokens = await fetchApprovals(chain, w.address);
      } catch {
        continue; // 이 지갑은 다음 실행에서 다시 시도
      }
      stats.tokens += tokens.length;
      const current = flatten(tokens, w.id);
      stats.approvals += current.length;

      // 2) 직전 스냅샷
      const snapRes = await sb(
        `/rest/v1/vg_approval_snapshots?wallet_id=eq.${w.id}&select=wallet_id,token_address,token_symbol,spender,approved_amount,unlimited,malicious,risk_level`,
      );
      const prev = (await snapRes.json()) as Snapshot[];
      const prevMap = new Map(prev.map((s) => [keyOf(s), s]));
      // 감시를 처음 켠 지갑: 기존 승인 전부를 '새 승인'으로 푸시하면 알림 폭탄이 된다.
      // 첫 확인은 기준선(스냅샷)만 저장하고, 악성 승인만 알린다.
      const baseline = !w.last_checked_at && prev.length === 0;

      const alerts: NewAlert[] = [];
      const today = new Date(now).toISOString().slice(0, 10);

      for (const cur of current) {
        const old = prevMap.get(keyOf(cur));
        const symbol = cur.token_symbol || short(cur.token_address);
        const walletLabel = w.label || short(w.address);

        if (!old) {
          // 새 승인: 무제한·악성만 푸시한다(일반 승인은 기록만).
          const risky = cur.malicious || cur.unlimited;
          alerts.push({
            wallet_id: w.id,
            device_id: w.device_id,
            kind: cur.malicious ? "malicious" : cur.unlimited ? "unlimited" : "new_approval",
            severity: cur.malicious ? "high" : cur.unlimited ? "warn" : "info",
            dedupe_key: `new:${w.id}:${keyOf(cur)}`,
            title: cur.malicious
              ? `악성 주소에 ${symbol} 승인이 생겼습니다`
              : cur.unlimited
                ? `${symbol} 무제한 승인이 새로 생겼습니다`
                : `${walletLabel}에 ${symbol} 승인이 추가됐습니다`,
            body: cur.malicious
              ? `승인 대상 ${short(cur.spender, 5)} 가 악성/의심 주소로 표시됩니다. Revoke.cash에서 즉시 회수하세요.`
              : cur.unlimited
                ? `승인 대상 ${short(cur.spender, 5)} 가 ${symbol} 전량을 가져갈 수 있습니다. 쓰지 않는 승인이면 회수하세요.`
                : `새 승인 대상 ${short(cur.spender, 5)}`,
            push: baseline ? cur.malicious : risky,
          });
        } else {
          // 기존 승인이 무제한으로 바뀌었거나 악성으로 새로 표시됨
          if (cur.unlimited && !old.unlimited) {
            alerts.push({
              wallet_id: w.id,
              device_id: w.device_id,
              kind: "unlimited",
              severity: "high",
              dedupe_key: `unl:${w.id}:${keyOf(cur)}:${today}`,
              title: `${symbol} 승인이 무제한으로 바뀌었습니다`,
              body: `승인 대상 ${short(cur.spender, 5)} 가 이제 ${symbol} 전량을 가져갈 수 있습니다.`,
              push: true,
            });
          }
          if (cur.malicious && !old.malicious) {
            alerts.push({
              wallet_id: w.id,
              device_id: w.device_id,
              kind: "malicious",
              severity: "high",
              dedupe_key: `mal:${w.id}:${keyOf(cur)}:${today}`,
              title: `${symbol} 승인 대상이 악성으로 표시됐습니다`,
              body: `${short(cur.spender, 5)} — Revoke.cash에서 회수하세요.`,
              push: true,
            });
          }
        }
      }

      // 3) 스냅샷 교체 (사라진 승인은 삭제, 현재 승인은 저장)
      await sb("/rest/v1/rpc/vg_replace_snapshots", {
        method: "POST",
        body: JSON.stringify({
          p_wallet_id: w.id,
          p_rows: current.map((c) => ({
            token_address: c.token_address,
            token_symbol: c.token_symbol,
            spender: c.spender,
            approved_amount: c.approved_amount,
            unlimited: c.unlimited,
            malicious: c.malicious,
            risk_level: c.risk_level,
          })),
        }),
      });

      // 4) 알림 저장 (+ 푸시)
      const pushMessages: { to: string; title: string; body: string; data: unknown; sound: string; channelId: string }[] = [];
      for (const a of alerts) {
        try {
          await sb("/rest/v1/vg_alerts?on_conflict=dedupe_key", {
            method: "POST",
            headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
            body: JSON.stringify({
              wallet_id: a.wallet_id,
              device_id: a.device_id,
              kind: a.kind,
              severity: a.severity,
              dedupe_key: a.dedupe_key,
              title: a.title,
              body: a.body,
            }),
          }).then(async (r) => {
            const rows = (await r.json()) as { id: string }[];
            if (rows.length && a.push) {
              stats.alerts++;
              pushMessages.push({
                to: dev.expo_push_token,
                title: a.title,
                body: a.body,
                data: { walletId: a.wallet_id, kind: a.kind },
                sound: "default",
                channelId: "vaultguard-alerts",
              });
            }
          });
        } catch {
          // 중복(dedupe) 이면 조용히 넘어간다.
        }
      }

      const pushed = await sendPush(pushMessages);
      stats.pushed += pushed.sent;
      if (pushed.deadToken) {
        // 앱이 삭제됐거나 토큰이 바뀜 → 이 기기 감시를 끈다(앱을 다시 열면 vg_sync_watch 가 되살린다).
        await sb(`/rest/v1/vg_devices?device_id=eq.${encodeURIComponent(w.device_id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ watch_enabled: false }),
        }).catch(() => {});
      }

      const level = current.some((c) => c.malicious)
        ? "danger"
        : current.filter((c) => c.unlimited).length >= 10
          ? "danger"
          : current.some((c) => c.unlimited)
            ? "warn"
            : "safe";
      await sb(`/rest/v1/vg_watch_wallets?id=eq.${w.id}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ last_checked_at: new Date().toISOString(), last_risk_level: level }),
      });
    }

    return json({ ok: true, ...stats });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
