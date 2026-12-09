export const dashboardCookie = "__Host-panellist-dashboard";
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const dashboardRole = "panellist_dashboard_role";

type Config = { origin: string; serviceKey: string; publishableKey?: string };
type User = { app_metadata?: Record<string, unknown> };

export function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validDashboardToken(token: unknown): token is string {
  return typeof token === "string" && token.length <= 3800 && jwt.test(token);
}

export function dashboardAccounts(config: Config, send = fetch) {
  async function service(path: string, body?: unknown) {
    return send(config.origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        apikey: config.serviceKey,
        ...(config.serviceKey.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + config.serviceKey }),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  }

  async function session(path: string, init: RequestInit) {
    if (!config.publishableKey) throw new Error("dashboard_auth_unavailable");
    return send(config.origin + "/auth/v1/" + path, {
      ...init,
      headers: { apikey: config.publishableKey, "Content-Type": "application/json", ...init.headers },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  }

  return {
    async ownsSuperadmin(id: string | undefined, email: string) {
      if (!id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || !validEmail(email)) return false;
      const query = new URLSearchParams({ select: "email", id: "eq." + id, role: "eq.Admin", disabled_at: "is.null", limit: "1" });
      try {
        const response = await service("/rest/v1/pocket_hr_accounts?" + query);
        if (!response.ok) return false;
        const accounts = await response.json();
        return typeof accounts?.[0]?.email === "string" && accounts[0].email.trim().toLowerCase() === email;
      } catch {
        return false;
      }
    },

    async signIn(email: string, password: string) {
      try {
        const response = await session("token?grant_type=password", {
          method: "POST", body: JSON.stringify({ email, password }),
        });
        if (!response.ok) return { status: response.status === 400 || response.status === 401 ? 401 : 503 } as const;
        const result = await response.json() as { user?: User; access_token?: unknown; expires_in?: unknown };
        if (result.user?.app_metadata?.[dashboardRole] !== "admin") return { status: 403 } as const;
        if (!validDashboardToken(result.access_token) || typeof result.expires_in !== "number" ||
            !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0) return { status: 503 } as const;
        return { status: 200, token: result.access_token, maxAge: Math.min(result.expires_in, 3600) } as const;
      } catch {
        return { status: 503 } as const;
      }
    },

    async verify(token: string) {
      if (!validDashboardToken(token)) return 401;
      try {
        const response = await session("user", { headers: { Authorization: "Bearer " + token } });
        if (response.status === 401 || response.status === 403) return response.status;
        if (!response.ok) return 503;
        const user = await response.json() as User;
        return user?.app_metadata?.[dashboardRole] === "admin" ? 200 : 403;
      } catch {
        return 503;
      }
    },

    async signOut(token: string) {
      if (!validDashboardToken(token)) return;
      await session("logout?scope=local", { method: "POST", headers: { Authorization: "Bearer " + token } }).catch(() => null);
    },

    async createAdmin(email: string, password: string) {
      try {
        const response = await service("/auth/v1/admin/users", {
          email, password, email_confirm: true, app_metadata: { [dashboardRole]: "admin" },
        });
        if (response.ok) return 201;
        const body = await response.json().catch(() => null);
        if (response.status === 409 || body?.code === "email_exists" || body?.code === "user_already_exists" || body?.error_code === "email_exists") return 409;
        if (body?.code === "weak_password" || body?.error_code === "weak_password") return 422;
        return 503;
      } catch {
        return 503;
      }
    },
  };
}
