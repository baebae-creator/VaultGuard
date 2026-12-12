// VaultGuard — 이메일 유출 이력(HIBP) 서버 프록시 (Supabase Edge Function · Deno)
//
// 왜 서버를 거치나
//   HIBP API 는 유료 키가 필요하다. 그 키를 앱 번들(EXPO_PUBLIC_*)에 넣으면 누구나 꺼내 쓸 수 있으므로,
//   키는 이 함수의 서버 환경변수(HIBP_API_KEY)에만 두고 앱은 이 함수만 호출한다.
//
// 배포
//   supabase secrets set HIBP_API_KEY=...      (https://haveibeenpwned.com/API/Key)
//   supabase functions deploy vaultguard-hibp
//
// 요청  POST { "email": "name@example.com" }
// 응답  { "breaches": [{name,title,date,dataClasses}], "count": n }  또는 { "breaches": [], "count": 0 }
//
// 개인정보
//  · 이메일은 HIBP 에 조회할 때만 쓰고 이 함수는 저장·로깅하지 않는다.
//  · 응답은 5분 캐시(같은 주소 반복 조회로 인한 과금·레이트리밋 방지).

const HIBP_KEY = Deno.env.get("HIBP_API_KEY") ?? "";
const HIBP_UA = Deno.env.get("HIBP_USER_AGENT") ?? "VaultGuard-MVP";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=300", ...CORS },
  });

// 남용 방지: anon 키는 앱 번들에 공개돼 있어 누구나 이 함수를 부를 수 있다.
// 그대로 두면 남의 유료 HIBP 한도를 대신 쓰는 '공짜 조회기'가 된다 → IP당 시간 10회로 제한.
// (Edge Function 인스턴스별 메모리 기준이라 완벽하진 않지만, 대량 남용은 막는다.)
const WINDOW_MS = 60 * 60 * 1000;
const PER_IP = Number(Deno.env.get("HIBP_PER_IP_HOURLY") ?? "10");
const hits = new Map<string, number[]>();
const cacheMap = new Map<string, { at: number; body: unknown }>();

function limited(ip: string): boolean {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= PER_IP) {
    hits.set(ip, arr);
    return true;
  }
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return false;
}

interface Breach {
  Name: string;
  Title: string;
  BreachDate: string;
  DataClasses: string[];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!HIBP_KEY) return json({ error: "HIBP_API_KEY is not configured on the server" }, 503);

  let email = "";
  try {
    const body = (await req.json()) as { email?: string };
    email = (body.email ?? "").trim().toLowerCase();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) {
    return json({ error: "invalid email" }, 400);
  }

  const cached = cacheMap.get(email);
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return json(cached.body);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return json({ error: "조회가 너무 잦습니다. 1시간 뒤 다시 시도하세요" }, 429);

  const url = `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`;
  try {
    const res = await fetch(url, {
      headers: { "hibp-api-key": HIBP_KEY, "user-agent": HIBP_UA, Accept: "application/json" },
    });

    if (res.status === 404) {
      const body = { breaches: [], count: 0 };
      cacheMap.set(email, { at: Date.now(), body });
      return json(body);
    }
    if (res.status === 429) return json({ error: "HIBP rate limit — 잠시 후 다시 시도하세요" }, 429);
    if (res.status === 401) return json({ error: "HIBP key rejected" }, 502);
    if (!res.ok) return json({ error: `HIBP ${res.status}` }, 502);

    const rows = (await res.json()) as Breach[];
    const breaches = rows.map((b) => ({
      name: b.Name,
      title: b.Title,
      date: b.BreachDate,
      dataClasses: b.DataClasses ?? [],
    }));
    const body = { breaches, count: breaches.length };
    if (cacheMap.size > 2000) cacheMap.clear();
    cacheMap.set(email, { at: Date.now(), body });
    return json(body);
  } catch {
    return json({ error: "HIBP request failed" }, 502);
  }
});
