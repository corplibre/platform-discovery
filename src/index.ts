/**
 * Platform service discovery.
 *
 * A client that signed in at the platform's identity provider calls this endpoint with its access token.
 * The tenant is decided here, from the token (verified e-mail domain, or an organization claim), and the answer
 * lists that tenant's service endpoints:
 *
 *   { "tenant": "acme", "services": { "jmap": { "url": "https://mail.acme.example/" } } }
 *
 * Configuration (Worker variables):
 *   OIDC_ISSUER  issuer of the identity provider; the token is checked at its userinfo endpoint (`<issuer>/me`)
 *   TENANTS      JSON array: [{ "tenant": "acme", "emailDomains": ["acme.example"], "organizations": ["org_1"],
 *                               "services": { "jmap": { "url": "https://mail.acme.example/" } } }]
 */
export interface Env {
	OIDC_ISSUER?: string;
	TENANTS?: string;
}

export interface TenantEntry {
	tenant: string;
	emailDomains?: string[];
	organizations?: string[];
	services: Record<string, { url: string }>;
}

type Claims = { sub?: string; email?: string; email_verified?: boolean; organizations?: string[] };

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export function parseTenants(raw: string | undefined): TenantEntry[] {
	try {
		const value = JSON.parse(raw ?? "[]");
		return Array.isArray(value) ? (value as TenantEntry[]) : [];
	} catch {
		return [];
	}
}

/** The tenant a verified identity belongs to: an organization match wins, then the verified e-mail domain. */
export function pickTenant(claims: Claims, tenants: TenantEntry[]): TenantEntry | null {
	const orgs = new Set(claims.organizations ?? []);
	const byOrg = tenants.find((t) => t.organizations?.some((o) => orgs.has(o)));
	if (byOrg) return byOrg;
	if (claims.email_verified !== true || !claims.email) return null;
	const domain = claims.email.toLowerCase().split("@")[1];
	return tenants.find((t) => t.emailDomains?.some((d) => d.toLowerCase() === domain)) ?? null;
}

export async function discover(request: Request, env: Env, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<Response> {
	if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
	const issuer = env.OIDC_ISSUER?.trim().replace(/\/+$/, "");
	const token = /^Bearer (.{20,4096})$/.exec(request.headers.get("authorization") ?? "")?.[1];
	if (!issuer) return json({ error: "not_configured" }, 404);
	if (!token) return json({ error: "invalid_token" }, 401);
	const response = await fetchImpl(`${issuer}/me`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
	if (!response?.ok) return json({ error: "invalid_token" }, 401);
	const claims = (await response.json().catch(() => null)) as Claims | null;
	if (!claims?.sub) return json({ error: "invalid_token" }, 401);
	const tenant = pickTenant(claims, parseTenants(env.TENANTS));
	if (!tenant) return json({ error: "no_tenant" }, 403);
	return json({ tenant: tenant.tenant, services: tenant.services });
}

export default {
	fetch: (request: Request, env: Env) => discover(request, env),
};
