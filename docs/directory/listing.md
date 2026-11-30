# 1Sense — directory listing text

Paste these into the portal's **Listing** and **Use cases** steps. Limits from
claude.com/docs/connectors/building/submission: name ≤ 100, one-liner ≤ 200,
description ≤ 2,000 characters, 1–5 categories. Character counts below were
checked with `python3 docs/directory/check_lengths.py`.

## Server name

1Sense

## One-liner

German land parcels, official land values and grid distances from open government data — searchable in chat and shown on an interactive map.

## Description

1Sense gives Claude open, official data on land in Germany. Ask in plain language — "commercial parcels over 2 ha in Köln", "at least 5 ha within 10 km of postcode 41515, at most 3 km from a 110 kV substation, outside flood areas" — and get the matching parcels (Flurstücke) with size, location, the official standard land value (Bodenrichtwert) and an estimated land value, plus 3D-building figures.

Results appear as an interactive map in the chat: highlighted parcels, a results list, details per parcel, and a link to the full map on 1sensedata.com that stays valid for 90 days.

What is covered, stated in every response:
- Parcels from the cadastre of the 15 Länder that publish it openly. Bavaria publishes no open parcel data; requests there say so instead of guessing.
- Bodenrichtwerte where a Land publishes them openly (e.g. NRW, Niedersachsen, Hessen, Rheinland-Pfalz, Berlin, Brandenburg). Elsewhere the response says none is available.
- Siting data for parcels of 0.5 ha and more: nearest substations by voltage (OpenStreetMap), overlap with protected, water-protection and flood areas, and generation capacity nearby (Marktstammdatenregister). Free grid connection capacity is not public and is never stated.

Estimated land value is size × Bodenrichtwert, an estimate, not a price. 1Sense returns no personal data. Ownership chains behind parcels are an early-access feature; without access these tools return a locked preview.

Sources and licenses: 1sensedata.com/map/quellen.

## Categories (choose 1–5 from the portal's list)

Suggested, closest matches: Data & analytics · Research · Real estate (if offered) · Maps / location (if offered)

## Use cases

- **Find land that fits criteria**: parcels by city, Kreis, postcode radius or map area, filtered by size, land value, zone use, buildings, distance to substations and protected/flood areas.
- **Check one parcel**: outline, size, Gemarkung/Flur, Bodenrichtwert with date and source, estimated land value, buildings.
- **Screen sites for energy or data-center projects**: grid proximity by voltage, protected and flood areas, nearby generation — with the honest note that connection capacity is not public.
- **Look up a company** in the German register (legal entities only).

What users need before connecting: nothing — no account, no sign-in. Without early access: 10 tool calls per day per network address.

Reads or writes: reads public data. One tool (`request_access`) records an early-access request (email and use case) when the user asks for it.

## Company

- Company: 1Sense Data GmbH — https://1sensedata.com
- Primary contact for review updates: bl@1sensedata.com

## Authentication

No authentication (authless server) — the connector serves public open data only.

## Data handling

- API: own (1Sense), built on open government data of the German Länder and federal agencies plus OpenStreetMap; no partner API is proxied.
- No personal health data, no sponsored content.

## Screenshot prompts (carousel, paired with screenshots/0N-*.png)

1. `01-map-and-list.png` — "Find commercial parcels over 2 ha in Köln."
2. `02-parcel-details.png` — "Find commercial parcels over 2 ha in Köln." (same response after double-clicking result 2: details, back to results, 2/15, Early Access card)
3. `03-hundred-results.png` — "Parcels of at least 3 ha in Kreis Warendorf."
4. `04-phone-width.png` — "Find commercial parcels over 2 ha in Köln." (narrow / phone layout)

`05-full-map-website.png` is the full map on 1sensedata.com (opened via "In voller Karte öffnen") — not an in-chat
response, so not for the carousel; use it on the website or in docs.
