export const pocketHrCookie = "pocket_hr_session";
export const validSession = /^[0-9a-f]{64}$/;

export function httpsOrigin(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    if (url.protocol === "https:" && !url.username && !url.password &&
        url.pathname === "/" && !url.search && !url.hash) return url.origin;
  } catch {
    return null;
  }
  return null;
}

export function liveKnowledgeMode() {
  return process.env.SALES_PREVIEW !== "1" && process.env.HR_KB_MODE === "supabase";
}

export function pocketHrSettings() {
  const origin = httpsOrigin(process.env.HR_KB_POCKET_HR_ORIGIN);
  const dashboard = httpsOrigin(process.env.HR_KB_DASHBOARD_ORIGIN);
  return liveKnowledgeMode() && origin && dashboard ? { origin, dashboard } : null;
}

export async function pocketHrRequest(origin: string, endpoint: "login" | "session", options: RequestInit = {}) {
  return fetch(origin + "/api/pocket-hr-" + endpoint, {
    ...options,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
}

export async function pocketHrPrincipal(origin: string, token: string): Promise<
  { status: 200; email: string } | { status: 401 | 403 | 503 }
> {
  if (!validSession.test(token)) return { status: 401 };
  try {
    const result = await pocketHrRequest(origin, "session", { headers: { cookie: pocketHrCookie + "=" + token } });
    if (result.status === 401 || result.status === 403) return { status: result.status };
    if (!result.ok) return { status: 503 };
    const principal = await result.json();
    if (principal?.role !== "Admin") return { status: 403 };
    if (typeof principal.email !== "string") return { status: 503 };
    return { status: 200, email: principal.email.trim().toLowerCase() };
  } catch {
    return { status: 503 };
  }
}
