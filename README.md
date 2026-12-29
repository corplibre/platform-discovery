# platform-discovery

Service discovery for a platform with one identity provider (OIDC) and several tenants.

A client signs in at the identity provider, then calls this endpoint with its access token:

    GET /   Authorization: Bearer <access token>
    -> { "tenant": "acme", "services": { "jmap": { "url": "https://mail.acme.example/" } } }

The tenant is decided here from the token (organization claim, then verified e-mail domain). The client only has to
know the identity provider and this endpoint, not the tenants' service addresses.

Configuration (Worker variables or secrets): `OIDC_ISSUER`, `TENANTS` (see `src/index.ts`).
Mail clients can also use the standard JMAP bootstrap: `https://<mail domain>/.well-known/jmap` (RFC 8620 §2.2).

    pnpm test      # unit tests
    pnpm exec wrangler deploy

MIT license.
