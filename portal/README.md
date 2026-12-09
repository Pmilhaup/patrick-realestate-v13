# Private client portal (server side)

patrick.realestate/portal/<page>: one private page per client home, each behind its own password. Pages Functions
(`functions/portal/[[path]].js`) hands every /portal request to `server.js`. The page's scripts and styles are in
`public/portal/`.

- **Store:** Cloudflare D1, bound to the Pages project as `PORTAL_DB` (`schema.sql`). Homes, snapshots, held
  letters and password hashes live there only, never in this repo.
- **Admin:** /portal/admin, behind the Pages secret `PORTAL_ADMIN_PASSWORD`. Add a home, make its password (shown
  once), open any page as the client sees it, read held Friday letters, lock a page.
- **Figures:** written each morning by the client-portal agent in claude-os (`_system/agents/client-portal`), which
  reads the market data and writes each snapshot through the Cloudflare connector. A snapshot is accepted only when
  D1's fingerprint of it matches the source's; otherwise the last good one stays. The website itself never reads
  any other database.
- **Fails closed:** no D1 binding, no pages; no admin secret, no admin. A wrong page address and a wrong password
  get the same card; six misses in fifteen minutes lock a page for fifteen minutes.
- **Letters:** each Friday the agent freezes a copy of every snapshot as a held letter. Nothing is emailed.
- **Timeline map** (`public/portal/timeline.js`, geo desk): the area's listings over time on a basemap drawn from
  the site's own `/atlas/tiles`, from the agreement date (`portal_home.agreement_on`; upgrade line in `schema.sql`)
  through the list date and ahead, with the odds of a contract. Data: the snapshot's `timeline` key; no addresses.

Local test: `wrangler pages dev public` with a local D1 bound as `PORTAL_DB` and the schema applied.
