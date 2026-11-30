/** /mcp/docs — public documentation for the 1Sense MCP connector (setup,
 * tools, coverage, limits). Linked from the connector directory listing. */
import { ANON_DAILY_LIMIT, MAP_API_DAILY_LIMIT } from "./lib/ratelimit.js";
import { RESULT_SET_TTL_DAYS } from "./lib/result-sets.js";

const TOOLS: [string, string, string][] = [
  ["search_parcels", "Read",
    "Find land parcels (Flurstücke) by city, Kreis, bounding box, or radius around a postcode or point; filter by size, " +
    "asset class (use of the Bodenrichtwert zone), Bodenrichtwert, estimated land value, buildings (LoD2), distance to " +
    "substations and protected/flood areas; sort. Returns a <code>map_url</code> that opens all results highlighted on " +
    "1sensedata.com/map; in chat apps with MCP Apps support the results also appear as an interactive map in the chat."],
  ["get_parcel", "Read", "One parcel by Flurstückskennzeichen: outline (GeoJSON), size, Gemarkung/Flur, neighbours, map link."],
  ["get_bodenrichtwert", "Read",
    "Official standard land value (Bodenrichtwert) for a parcel or point, with Stichtag, use and source — where a Land publishes it openly."],
  ["find_company", "Read", "German companies by name or register number: court, seat, status, purpose, corporate officers (never natural persons)."],
  ["estimate_buildable", "Read", "Rough gross-floor-area estimate for a parcel from default values, clearly labelled as an estimate."],
  ["get_owner_chain", "Read", "Ownership chain of a parcel — early access only; otherwise a locked preview without personal data."],
  ["company_properties", "Read", "Properties held by a company — early access only; otherwise a locked preview."],
  ["request_access", "Write", "Records an early-access request (email and use case) and confirms it."],
];

export function docsPage(): string {
  const rows = TOOLS.map(([n, rw, d]) => `<tr><td><code>${n}</code></td><td>${rw}</td><td>${d}</td></tr>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>1Sense MCP connector — documentation</title>
<meta name="description" content="Set up and use the 1Sense connector: German land parcels, Bodenrichtwerte, siting data and an interactive map in Claude and other MCP clients.">
<link rel="stylesheet" href="https://fonts.bunny.net/css?family=petrona:400,600|instrument-sans:400,500&display=swap">
<style>
:root { --ink: #1f2322; --sand: #f4efec; --rule: rgba(31,35,34,0.15); --accent: #C05B2E; }
body { margin: 0; background: #fff; color: var(--ink); font: 15px/1.55 "Instrument Sans", system-ui, sans-serif; }
main { max-width: 860px; margin: 0 auto; padding: 40px 16px 72px; }
h1 { font-family: Petrona, Georgia, serif; font-weight: 600; font-size: 34px; margin: 18px 0 8px; }
h2 { font-family: Petrona, Georgia, serif; font-weight: 600; font-size: 22px; margin: 34px 0 8px; }
p, li { color: rgba(31,35,34,0.85); }
code { background: var(--sand); padding: 1px 5px; border-radius: 4px; font-size: 13.5px; }
.url { display: inline-block; background: var(--sand); border: 1px solid var(--rule); border-radius: 8px; padding: 8px 12px; font-family: ui-monospace, monospace; font-size: 15px; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align: left; vertical-align: top; padding: 8px 10px; border-top: 1px solid var(--rule); }
th { background: var(--sand); font-weight: 500; }
a { color: var(--accent); }
.top a { color: inherit; text-decoration: none; border-bottom: 1px solid var(--rule); }
.wrap { overflow-x: auto; }
</style>
</head>
<body>
<main>
<nav class="top"><a href="/map">Map</a> · <a href="/map/quellen">Sources &amp; licenses</a> · <a href="/access">Early access</a></nav>
<h1>1Sense connector</h1>
<p>1Sense gives AI assistants open, official data on German land parcels: cadastre outlines and sizes, standard land
values (Bodenrichtwerte), 3D building figures, distances to the power grid and overlaps with protected and flood areas.
Results come with a link to an interactive map, and chat apps that support MCP Apps show that map right in the
conversation. No owner data is part of these results; ownership chains are an early-access feature.</p>

<h2>Set up</h2>
<p>Connector URL (Streamable HTTP, no sign-in needed):</p>
<p><span class="url">https://1sensedata.com/mcp</span></p>
<ul>
  <li><b>Claude</b> (web, desktop, mobile): Settings → Connectors → <i>Add custom connector</i>, paste the URL. In a chat,
    enable 1Sense under <i>+ → Connectors</i>.</li>
  <li><b>Other MCP clients</b>: add a remote (HTTP) server with the URL above.</li>
</ul>
<p>Try: <i>“Find commercial parcels over 2 ha in Köln”</i>, <i>“Parcels of at least 5 ha within 10 km of postcode
41515, at most 3 km from a 110 kV substation, outside flood areas”</i>, <i>“What is the Bodenrichtwert of parcel 05 3214 012 00098?”</i></p>

<h2>Tools</h2>
<div class="wrap"><table>
<thead><tr><th>Tool</th><th>Access</th><th>What it does</th></tr></thead>
<tbody>
${rows}
</tbody>
</table></div>

<h2>Interactive map</h2>
<p>Every search that finds parcels returns <code>map_url</code> (https://1sensedata.com/map?s=…): the results
highlighted, numbered and listed on the 1Sense map. The link stays valid for ${RESULT_SET_TTL_DAYS} days and can be shared.
In chat apps with MCP Apps support (e.g. Claude), the same map opens inside the chat: results list, parcel details,
stepping through results, and “Open in full map”.</p>

<h2>Coverage — stated in every response</h2>
<ul>
  <li><b>Parcels:</b> all Länder that publish their cadastre as open data — 15 of 16. <b>Bavaria</b> publishes no open
    parcel data; requests there return <code>not-available</code> rather than a guess.</li>
  <li><b>Bodenrichtwerte:</b> only where a Land publishes them openly (e.g. NRW, Niedersachsen, Bremen, Hamburg,
    Hessen, Rheinland-Pfalz, Berlin, Brandenburg, Mecklenburg-Vorpommern, Sachsen-Anhalt, Thüringen, and the cities
    Leipzig, Chemnitz, Dresden). Elsewhere the response says why none is available.</li>
  <li><b>Estimated land value</b> = size × Bodenrichtwert — an estimate, not a price. <b>Asset class</b> is the use
    of the Bodenrichtwert zone, not the parcel's actual use.</li>
  <li><b>Siting data</b> (parcels ≥ 0.5 ha): substations from OpenStreetMap, protected areas (BfN), water-protection and
    flood areas (WasserBLIcK/BfG), generation units ≥ 1 MW (Marktstammdatenregister). Free grid connection capacity is
    not public and is never stated.</li>
  <li>Full source and license list: <a href="/map/quellen">1sensedata.com/map/quellen</a>.</li>
</ul>

<h2>Limits</h2>
<ul>
  <li>Without early access: ${ANON_DAILY_LIMIT} tool calls per day per network address; up to 100 results per search.</li>
  <li>The map's own parcel lookups: ${MAP_API_DAILY_LIMIT} per day per network address.</li>
  <li>Higher limits and ownership data: <a href="/access">request early access</a> (or the <code>request_access</code> tool).</li>
</ul>

<h2>Privacy and support</h2>
<p>Privacy policy: <a href="https://1sensedata.com/privacy">1sensedata.com/privacy</a>. Support:
<a href="mailto:bl@1sensedata.com">bl@1sensedata.com</a>. The connector returns no personal data; company officers are
returned only where they are legal entities.</p>
</main>
</body>
</html>`;
}
