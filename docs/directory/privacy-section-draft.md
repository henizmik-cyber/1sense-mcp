# Draft: privacy-policy section for the connector and the map

**Status: final draft for Benjamin's sign-off — not published.** Retention
periods as decided (7 days / 90 days); the daily deletion job is live. The current policy at
https://1sensedata.com/privacy covers the pre-launch website only. The directory
requires a privacy policy URL and rejects incomplete policies, and the connector
and the map process data that the policy does not mention yet. The policy is the
controller's legal text and lives on the landing site, so this is a factual
draft of what the systems do — to be reviewed (ideally legally) and added there
by Benjamin. Everything below matches the code as of 2026-11-30.

---

## 1Sense connector (MCP) and map

**Connector.** When an AI assistant (e.g. Claude) uses the 1Sense connector at
https://1sensedata.com/mcp, the request reaches our server through the AI
provider's systems. We process:

- the network (IP) address of the request, **only as a one-way hash**, to count
  the daily free tool calls (10 per day): one counter per hashed address and day;
- a log entry per tool call: tool name, a hash of the arguments (not the
  arguments themselves), country of the request, time, and whether a locked
  early-access preview was returned;
- for searches: the search criteria and the matching parcels (open public data,
  no personal data) as a **result set** under a random link
  (1sensedata.com/map?s=…), kept for **90 days** so the link can be opened and
  shared, then deleted;
- when you use `request_access`: the email address and use case you give, the
  time and the source (connector). Same purpose, legal basis and deletion as the
  early-access form above.

The connector returns open government data on land parcels. It does not return
personal data; for companies, officers are returned only where they are legal
entities. Legal basis: Art. 6 (1) (f) GDPR (providing and securing the service,
fair use limits) and, for early-access requests, Art. 6 (1) (a) GDPR.

**Map (1sensedata.com/map) and the map shown inside chats.** The map runs in
your browser (or in the chat app's view) and loads:

- map tiles and parcel data from 1sensedata.com (Cloudflare, see Hosting);
- the base map from OpenFreeMap (tiles.openfreemap.org) and its fonts;
- the map software (MapLibre, PMTiles) from unpkg.com, the 360° viewer from
  cdn.jsdelivr.net, and the fonts from Bunny Fonts (fonts.bunny.net);
- aerial images from the surveying authorities of the Länder (their map
  servers), when you switch to "Satellit";
- address search and the "nearest address" labels from Photon
  (photon.komoot.io, OpenStreetMap data) — typed search text or parcel
  coordinates go directly from your browser to Photon;
- street-level photos from Panoramax (and, where enabled, Mapillary) — our
  server finds the nearest photo, the photo itself loads from the publisher.

These providers receive your IP address and the request as technically
necessary to deliver the content. Legal basis: Art. 6 (1) (f) GDPR. The map sets
no cookies and stores nothing in your browser.

**Retention.** Daily automatic deletion:
- rate-limit counters (hashed address per day): after **7 days**;
- tool-call log: after **90 days**;
- search result sets: after **90 days**.

Early-access requests: as described above.

**Contact** for this service: bl@1sensedata.com (data protection: info@1sensedata.com).
