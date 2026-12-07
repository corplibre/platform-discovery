import assert from "node:assert/strict";
import test from "node:test";
import { discover, type Env } from "../src/index.ts";

const env: Env = {
	OIDC_ISSUER: "https://idp.test/oidc",
	TENANTS: JSON.stringify([
		{ tenant: "acme", emailDomains: ["acme.example"], services: { jmap: { url: "https://mail.acme.example/" } } },
		{ tenant: "globex", organizations: ["org_g"], services: { jmap: { url: "https://mail.globex.example/" } } },
	]),
};
const TOKEN = "opaque-token-0123456789-abcdef";
const idp = (claims: object | null) => async () => (claims ? Response.json(claims) : new Response("{}", { status: 401 }));
const call = (token: string | null, claims: object | null, e: Env = env) =>
	discover(new Request("https://d.test/", { headers: token ? { authorization: `Bearer ${token}` } : {} }), e, idp(claims) as unknown as typeof fetch);

test("the verified e-mail domain decides the tenant", async () => {
	const r = await call(TOKEN, { sub: "s1", email: "a@Acme.example", email_verified: true });
	assert.equal(r.status, 200);
	assert.deepEqual(await r.json(), { tenant: "acme", services: { jmap: { url: "https://mail.acme.example/" } } });
});
test("an organization claim decides the tenant, before the e-mail domain", async () => {
	const r = await call(TOKEN, { sub: "s2", email: "a@acme.example", email_verified: true, organizations: ["org_g"] });
	assert.equal(((await r.json()) as { tenant: string }).tenant, "globex");
});
test("an unverified e-mail does not pick a tenant", async () => {
	assert.equal((await call(TOKEN, { sub: "s3", email: "a@acme.example", email_verified: false })).status, 403);
});
test("no token, a refused token and a missing configuration are refused", async () => {
	assert.equal((await call(null, null)).status, 401);
	assert.equal((await call(TOKEN, null)).status, 401);
	assert.equal((await call(TOKEN, { sub: "s" }, {})).status, 404);
});
