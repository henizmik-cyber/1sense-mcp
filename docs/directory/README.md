# Anthropic connector directory — update package for 1Sense

Prepared 2026-11-30 for updating the 1Sense listing at
**https://claude.ai/directory/manage** (the first submission is in review;
reviewers write to bl@1sensedata.com). Nothing here has been submitted. The
portal steps follow claude.com/docs/connectors/building/submission and
managing-your-listing.

## Before you open the portal

1. **Privacy policy — needs your action.** https://1sensedata.com/privacy covers
   only the pre-launch website, not the connector or the map. Anthropic rejects
   incomplete policies. Review `privacy-section-draft.md` (factual description of
   what the connector and map process), fill in the two retention periods, and
   add it to the policy on the landing site. I don't touch the landing site.
2. **Decide on `request_access`.** All tools have a title; 7 are marked
   read-only. `request_access` records an email + use case, so it is marked
   *not read-only, not destructive*. The review criteria say every tool needs
   "readOnlyHint: true or destructiveHint: true". If the portal flags it, the
   choices are: mark it `destructiveHint: true` (inaccurate — it deletes
   nothing), or remove the tool and point users to 1sensedata.com/access. Tell me
   which and I change it.

## What to paste / upload where

| Portal step | Field | Use |
|---|---|---|
| Connection | Server URL | `https://1sensedata.com/mcp` (Universal URL) |
| Tools | — | Syncs automatically from the server (8 tools, titles + annotations live). |
| Listing | Name | `listing.md` → *Server name* |
| Listing | One-liner (≤ 200) | `listing.md` → *One-liner* (140 chars) |
| Listing | Description (≤ 2,000) | `listing.md` → *Description* (1,497 chars) |
| Listing | Categories | `listing.md` → *Categories* (pick from the portal's list) |
| Listing | Documentation URL | `https://1sensedata.com/mcp/docs` (live) |
| Listing | Privacy policy URL | `https://1sensedata.com/privacy` — after step 1 above |
| Listing | Support contact | `bl@1sensedata.com` |
| Listing | Icon | `icon-512.png` (512×512 PNG; `icon.svg` is the source). The directory icon spec is not documented; if the portal asks for another size, `icon.svg` scales. |
| Listing | URL slug | e.g. `1sense` — **permanent once published** |
| Listing | MCP App screenshots (3–5, PNG ≥ 1000 px, cropped to the app response, prompt separately) | `screenshots/01…04` with the prompts in `listing.md` → *Screenshot prompts* |
| Use cases | Use cases, prerequisites, reads/writes | `listing.md` → *Use cases* |
| Company | Name, website, contact | `listing.md` → *Company* |
| Authentication | Requirement / method | No authentication (authless; public data) |
| Data handling | API ownership, health data, sponsored content | `listing.md` → *Data handling* |
| Test & launch | Confirmation | Tested as a custom connector in Claude on 2026-11-30 (map view loads). |
| Compliance | Seven acknowledgments | Yours to read and accept. |

Screenshots (all real renders of the live view and data, 2× resolution):

- `screenshots/01-map-and-list.png` — 15 Köln results on the map with the list (2400×1320)
- `screenshots/02-parcel-details.png` — parcel details with back link, 2/15 stepper, Early Access card (2400×1320)
- `screenshots/03-hundred-results.png` — 100 results in Kreis Warendorf (2400×1320)
- `screenshots/04-phone-width.png` — phone layout (1290×2280)
- `screenshots/05-full-map-website.png` — the full map on 1sensedata.com (not for the carousel)

## Editing a submission that is in review

The docs don't say whether a submission can be edited while in review. Open it in
the dashboard: if fields are editable, save and resubmit; pending changes show as
pending until a reviewer approves them. Otherwise wait for the reviewers' email
and send updates with your reply (escalations: mcp-review@anthropic.com).

## Also live since the first submission

- Top-level `title` on every tool; server title "1Sense" and a 128 px icon in the
  server info.
- Search results are compact enough for Claude's ~150k-character limit; siting
  source notes are listed once per result (`siting_sources`).
- In-chat interactive map (MCP Apps) for `search_parcels`, verified in Claude.
