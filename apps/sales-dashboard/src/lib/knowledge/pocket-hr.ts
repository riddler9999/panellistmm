export const pocketHrCookie = "pocket_hr_session";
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
  const dashboard = httpsOrigin(process.env.HR_KB_DASHBOARD_ORIGIN);
  return liveKnowledgeMode() && dashboard ? { dashboard } : null;
}
