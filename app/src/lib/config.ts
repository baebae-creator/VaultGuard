/**
 * 백엔드 연결 설정.
 *
 * 여기 들어가는 값은 공개되어도 되는 Supabase URL/anon 키다(앱 번들에 원래 들어가는 값).
 * 절대 넣지 않는 것: GoPlus 유료 키, HIBP API 키, service_role 키, 결제 시크릿.
 * 그런 키가 필요하면 Supabase Edge Function(서버) 안에서만 쓴다.
 */
export const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
export const SUPABASE_ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const backendConfigured = () => SUPABASE_URL.length > 0 && SUPABASE_ANON.length > 0;
