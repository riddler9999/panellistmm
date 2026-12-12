type User = { id?: unknown; email?: unknown; app_metadata?: Record<string, unknown> };
type Session = (path: string, init: RequestInit) => Promise<Response>;

export async function changePassword(
  session: Session, trustedRole: (user: User | undefined) => unknown,
  validToken: (token: unknown) => token is string,
  token: unknown, current: unknown, next: unknown,
): Promise<200 | 401 | 403 | 422 | 429 | 503> {
  if (!validToken(token)) return 401;
  if (typeof current !== "string" || !current || current.length > 128 ||
      typeof next !== "string" || next.length < 8 || next.length > 128 || current === next) return 422;
  let fresh: string | undefined;
  try {
    const existing = await session("user", { headers: { Authorization: "Bearer " + token } });
    if (!existing.ok) return existing.status === 401 ? 401 : existing.status === 403 ? 403 : 503;
    const user = await existing.json() as User;
    if (!trustedRole(user) || typeof user.id !== "string" || typeof user.email !== "string") return 403;
    const signed = await session("token?grant_type=password", {
      method: "POST", body: JSON.stringify({ email: user.email, password: current }),
    });
    if (!signed.ok) return signed.status === 429 ? 429 : [400, 401].includes(signed.status) ? 401 : 503;
    const result = await signed.json() as { user?: User; access_token?: unknown };
    if (!validToken(result.access_token)) return 503;
    fresh = result.access_token;
    if (result.user?.id !== user.id || !trustedRole(result.user)) return 403;
    const updated = await session("user", {
      method: "PUT", headers: { Authorization: "Bearer " + fresh },
      body: JSON.stringify({ password: next, current_password: current }),
    });
    if (!updated.ok) return updated.status === 429 ? 429 : [400, 422].includes(updated.status) ? 422 : 503;
    return 200;
  } catch {
    return 503;
  } finally {
    if (fresh) await session("logout?scope=local", { method: "POST", headers: { Authorization: "Bearer " + fresh } }).catch(() => null);
  }
}
