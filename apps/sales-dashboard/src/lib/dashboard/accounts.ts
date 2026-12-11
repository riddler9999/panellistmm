export const dashboardCookie = "__Host-panellist-dashboard";
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const dashboardRole = "panellist_dashboard_role";

type Config = { origin: string; serviceKey: string; publishableKey?: string; superadminEmail?: string };
type User = { email?: unknown; app_metadata?: Record<string, unknown> };

export function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validDashboardToken(token: unknown): token is string {
  return typeof token === "string" && token.length <= 3800 && jwt.test(token);
}

function validRefreshToken(token: unknown): token is string {
  return typeof token === "string" && token.length >= 8 && token.length <= 2048 && !/[\x00-\x1f\x7f]/.test(token);
}

export function dashboardAccounts(config: Config, send = fetch) {
  function trustedRole(user: User | undefined) {
    const role = user?.app_metadata?.[dashboardRole];
    if (role === "admin") return role;
    if (role === "superadmin" && typeof user?.email === "string" &&
        user.email.trim().toLowerCase() === config.superadminEmail) return role;
    return null;
  }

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
    async signIn(email: string, password: string) {
      try {
        const response = await session("token?grant_type=password", {
          method: "POST", body: JSON.stringify({ email, password }),
        });
        if (!response.ok) return { status: response.status === 400 || response.status === 401 ? 401 : 503 } as const;
        const result = await response.json() as { user?: User; access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
        if (!trustedRole(result.user)) return { status: 403 } as const;
        if (!validDashboardToken(result.access_token) || typeof result.expires_in !== "number" ||
            !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0 ||
            !validRefreshToken(result.refresh_token)) return { status: 503 } as const;
        return { status: 200, token: result.access_token, refreshToken: result.refresh_token,
          maxAge: Math.min(result.expires_in, 3600) } as const;
      } catch {
        return { status: 503 } as const;
      }
    },

    async refresh(refreshToken: string) {
      if (!validRefreshToken(refreshToken)) return { status: 401 } as const;
      try {
        const response = await session("token?grant_type=refresh_token", {
          method: "POST", body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!response.ok) return { status: response.status === 400 || response.status === 401 ? 401 : 503 } as const;
        const result = await response.json() as { user?: User; access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
        if (!trustedRole(result.user)) return { status: 403 } as const;
        if (!validDashboardToken(result.access_token) || typeof result.expires_in !== "number" ||
            !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0 ||
            !validRefreshToken(result.refresh_token)) return { status: 503 } as const;
        return { status: 200, token: result.access_token, refreshToken: result.refresh_token,
          maxAge: Math.min(result.expires_in, 3600) } as const;
      } catch {
        return { status: 503 } as const;
      }
    },

    async verify(token: string): Promise<{ status: 200; superadmin: boolean } | { status: 401 | 403 | 503 }> {
      if (!validDashboardToken(token)) return { status: 401 };
      try {
        const response = await session("user", { headers: { Authorization: "Bearer " + token } });
        if (response.status === 401 || response.status === 403) return { status: response.status };
        if (!response.ok) return { status: 503 };
        const role = trustedRole(await response.json() as User);
        return role ? { status: 200, superadmin: role === "superadmin" } : { status: 403 };
      } catch {
        return { status: 503 };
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
