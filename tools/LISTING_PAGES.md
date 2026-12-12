# Listing pages — /listings/<slug>

One template, `src/pages/listings/[slug].astro`, builds a page for each entry in
`src/data/listing-pages.json`. 999 Lake Road keeps its own hand-built page.

## Which listings get a page
Only the principal's own listings that are public on MLS. A page builds only while its key is in the
generated `listings.json` (active, under contract or sold), so a held, private, premarket or withdrawn
listing never builds, even if an entry is left in `listing-pages.json`. Every new page goes to Patrick
for approval as a branch preview before it merges; main deploys to production.

## Adding one
1. Photographs: only the deal's approved photos (the deal page in the cockpit). Put them in a scratch
   folder outside this repo, named so a sort gives the page order, then run
   `python tools/listing_media.py <scratch-folder> <short-slug>`. It writes the web sizes, the hero and
   the social card to `public/media/listings/<short-slug>/` and records sizes in `media.json`.
   Never commit the originals, their file names or where they came from.
2. Copy: add an entry to `listing-pages.json` — key (as in `listings.json`), slug, folder, MLS number,
   list and contract dates, a one-line summary, two short story paragraphs, the facts ledger and one
   caption + alt per photo. Facts come from the MLS record; describe only what the photos show.
   No client names, no seller circumstances, no commission.
3. Link the Properties tile: add `"href": "/listings/<slug>"` to the address in `listing-display.json`
   (the PC listings sync copies it into `listings.json`; mirror it there by hand in the same PR).
4. `npm run build`, check the page on desktop and phone, open a draft PR, send Patrick the preview.

## Tracking
Pages under `/listings/` load Google Analytics 4 and the Google Ads tag (`src/components/GoogleTag.astro`,
IDs in `src/data/tracking.json`) on the production host only. A delivered inquiry counts as GA4
`generate_lead`; tel: and mailto: taps count as `contact_call` / `contact_email`. Set `adsLeadLabel`
once a Google Ads conversion action for listing inquiries exists.
