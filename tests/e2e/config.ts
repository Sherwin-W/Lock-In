export const STUB_PORT = 54399;
export const APP_PORT = 3105;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
export const APP_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: STUB_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
  NEXT_PUBLIC_SITE_URL: `http://localhost:${APP_PORT}`,
  NEXT_PUBLIC_PORTFOLIO_URL: "",
  NODE_ENV: "production" as const,
};
