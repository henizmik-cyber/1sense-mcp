import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TOOLS } from "./tools/registry.js";
import { dispatchTool, toMcpResult } from "./lib/dispatch.js";
import { MAP_APP_RESOURCE_META, MAP_APP_TOOL_META, MAP_APP_URI, MCP_APP_MIME, MAP_VIEW_META_KEY, mapAppHtml, mapViewData } from "./apps/map-app.js";
import type { ToolContext } from "./lib/types.js";
import { EMAIL_RE, accessPage, accessThanksPage } from "./access-page.js";
import { mapPage } from "./map-page.js";
import { printPage } from "./print-page.js";
import { handleAccountApi } from "./account-api.js";
import { handleBillingApi } from "./billing.js";
import { sourcesPage } from "./sources-page.js";
import { agbPage } from "./agb-page.js";
import { deDE } from "@clerk/localizations/de-DE";
import { docsPage } from "./docs-page.js";
import { runRetention } from "./lib/retention.js";
import { SERVER_ICON_PNG } from "./apps/server-icon.js";
import { handleParcelApi, handlePlacesApi, handleResultsApi, handleSearchApi,
  handleAskApi, handleStreetPicApi, handleStreetViewApi, handleTileRequest } from "./map-api.js";

export interface SessionProps extends Record<string, unknown> {
  ip: string;
  country: string;
}

export class OneSenseMcp extends McpAgent<Env, unknown, SessionProps> {
  server = new McpServer({
    name: "1sense-grundstueck",
    title: "1Sense",
    version: "0.2.0",
    icons: [{ src: SERVER_ICON_PNG, mimeType: "image/png", sizes: ["128x128"] }],
  });

  async init(): Promise<void> {
    for (const def of TOOLS) {
      this.server.registerTool(
        def.name,
        {
          // Top-level title as well as annotations.title: directories check it.
          title: def.annotations.title,
          description: def.description,
          inputSchema: def.schema,
          annotations: def.annotations,
          // MCP Apps: hosts that support it render the map view next to the
          // result; others ignore this and show the result as before.
          ...(def.mapView ? { _meta: MAP_APP_TOOL_META } : {}),
        },
        async (args: unknown) => {
          const ctx: ToolContext = {
            env: this.env,
            ip: this.props?.ip ?? "unknown",
            country: this.props?.country ?? "unknown",
          };
          const payload = await dispatchTool(ctx, def, args);
          const result = toMcpResult(payload);
          // The map view gets its compact data in _meta, which hosts hand to
          // the view but not to the model: the model always reads the full
          // result text. (structuredContent would replace the text for some
          // clients.)
          return def.mapView && payload.body && typeof payload.body === "object"
            ? { ...result, _meta: { [MAP_VIEW_META_KEY]: mapViewData(payload.body) } }
            : result;
        },
      );
    }
    this.server.registerResource(
      "1Sense Karte",
      MAP_APP_URI,
      {
        mimeType: MCP_APP_MIME,
        description: "Interaktive Karte der Suchergebnisse (1sensedata.com) für Chats mit MCP-Apps-Unterstützung.",
        _meta: MAP_APP_RESOURCE_META,
      },
      async () => ({
        contents: [{ uri: MAP_APP_URI, mimeType: MCP_APP_MIME, text: mapAppHtml(), _meta: MAP_APP_RESOURCE_META }],
      }),
    );
  }
}

const INFO = {
  name: "1Sense Data — German Property MCP",
  description:
    "Look up German land parcels, zoning values and company structures. Owner chains available via early access.",
  mcp_endpoint: "/mcp",
  coverage:
    "Parcels: most of Germany from the Länder's open cadastre data; Bavaria: not-available (no open parcel data). Bodenrichtwerte: Länder that publish them openly.",
  docs: "https://1sensedata.com/mcp",
  access: "https://1sensedata.com/access",
};

/**
 * The map's tiles and JSON APIs serve public, open data and are read from
 * other origins too — notably the in-chat map view (MCP Apps), which runs in
 * a sandbox origin such as <hash>.claudemcpcontent.com. No cookies or
 * credentials are involved, so a wildcard origin is fine. Range must be
 * allowed and Content-Range exposed for PMTiles.
 */
const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Range, If-Match, If-None-Match, Content-Type",
  "access-control-expose-headers": "Content-Range, Content-Length, ETag, Accept-Ranges",
  "access-control-max-age": "86400",
};

function isPublicMapPath(path: string): boolean {
  return path.startsWith("/map/tiles/") || path.startsWith("/map/api/");
}

async function withCors(res: Response | Promise<Response>): Promise<Response> {
  const r = await res;
  const out = new Response(r.body, r);  // cached responses are immutable
  for (const [k, v] of Object.entries(CORS_HEADERS)) out.headers.set(k, v);
  return out;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    const url = new URL(request.url);

    // One origin for the map: sign-in (Clerk) and the payment popup only work
    // on 1sensedata.com, so www pages move there.
    if (url.hostname === "www.1sensedata.com" && url.pathname.startsWith("/map") &&
        (request.method === "GET" || request.method === "HEAD")) {
      url.hostname = "1sensedata.com";
      return Response.redirect(url.toString(), 301);
    }

    if (isPublicMapPath(url.pathname)) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
      return withCors(route(request, env, ctx, url));
    }
    return route(request, env, ctx, url);
  },

  /** Daily retention clean-up (see lib/retention.ts and the privacy policy). */
  scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(
      runRetention(env.DB)
        .then((n) => console.log(JSON.stringify({ event: "retention", ...n })))
        .catch((e) => console.error(JSON.stringify({ event: "retention_error", message: String(e) }))),
    );
  },
} satisfies ExportedHandler<Env>;

function route(request: Request, env: Env, ctx: ExecutionContext, url: URL): Response | Promise<Response> {
  {

    if (url.pathname === "/mcp/docs" || url.pathname === "/mcp/docs/") {
      return new Response(docsPage(), { headers: { ...HTML_HEADERS, "cache-control": "public, max-age=3600" } });
    }

    if (url.pathname === "/mcp") {
      const props: SessionProps = {
        ip: request.headers.get("cf-connecting-ip") ?? "unknown",
        country:
          (request.cf as { country?: string } | undefined)?.country ?? "unknown",
      };
      // The generated type marks props read-only (it is runtime-populated for
      // service bindings), but assigning here is how McpAgent receives
      // per-request props in the authless setup.
      (ctx as { props?: SessionProps }).props = props;
      return OneSenseMcp.serve("/mcp").fetch(request, env, ctx);
    }

    if (url.pathname === "/access" || url.pathname === "/access/") {
      return handleAccessPage(request, env);
    }

    if (url.pathname === "/map" || url.pathname === "/map/") {
      return new Response(mapPage((env as unknown as { CLERK_PUBLISHABLE_KEY?: string }).CLERK_PUBLISHABLE_KEY ?? "",
        (env as unknown as { STRIPE_PUBLISHABLE_KEY?: string }).STRIPE_PUBLISHABLE_KEY ?? ""), {
        headers: { ...HTML_HEADERS, "cache-control": "public, max-age=300" },
      });
    }

    if (url.pathname === "/map/print") {
      return new Response(printPage(), {
        headers: { ...HTML_HEADERS, "cache-control": "public, max-age=300" },
      });
    }

    if (url.pathname === "/agb" || url.pathname === "/agb/" || url.pathname === "/map/agb") {
      if (url.hostname === "www.1sensedata.com" || url.pathname !== "/agb") {
        return Response.redirect("https://1sensedata.com/agb", 301);
      }
      return new Response(agbPage(), {
        headers: { ...HTML_HEADERS, "cache-control": "public, max-age=300" },
      });
    }

    // Clerk's German texts for the sign-in dialog, loaded by the map in German mode.
    if (url.pathname === "/map/clerk-de.js") {
      return new Response(`window.__clerkDE=${JSON.stringify(deDE)};`, {
        headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400" },
      });
    }

    if (url.pathname === "/map/quellen") {
      return new Response(sourcesPage(), {
        headers: { ...HTML_HEADERS, "cache-control": "public, max-age=3600" },
      });
    }

    if (url.pathname.startsWith("/map/tiles/")) {
      return handleTileRequest(request, env, url.pathname.slice("/map/tiles/".length), ctx);
    }

    if (url.pathname === "/map/api/parcel") {
      return handleParcelApi(request, env);
    }
    if (url.pathname === "/map/api/search") {
      return handleSearchApi(request, env);
    }
    if (url.pathname.startsWith("/map/api/billing/") || url.pathname === "/map/api/stripe/webhook") {
      return handleBillingApi(request, env, url.pathname);
    }
    if (url.pathname === "/map/api/me" || url.pathname === "/map/api/me/seen" || url.pathname === "/map/api/saved" || url.pathname.startsWith("/map/api/saved/")) {
      return handleAccountApi(request, env, url.pathname);
    }
    if (url.pathname === "/map/api/ask") {
      return handleAskApi(request, env);
    }
    if (url.pathname === "/map/api/places") {
      return handlePlacesApi(request, env, ctx);
    }
    if (url.pathname === "/map/api/results") {
      return handleResultsApi(request, env);
    }
    if (url.pathname === "/map/api/streetview/pic") {
      return handleStreetPicApi(request, env, ctx);
    }
    if (url.pathname === "/map/api/streetview") {
      return handleStreetViewApi(request, env, ctx);
    }

    if (url.pathname === "/" || url.pathname === "") {
      return Response.json(INFO);
    }

    return Response.json(
      { error: "not_found", hint: "MCP endpoint is at /mcp (Streamable HTTP)" },
      { status: 404 },
    );
  }
}

const HTML_HEADERS = { "content-type": "text/html; charset=utf-8" };

async function handleAccessPage(request: Request, env: Env): Promise<Response> {
  if (request.method === "GET") {
    const ok = new URL(request.url).searchParams.has("ok");
    return new Response(ok ? accessThanksPage() : accessPage(), {
      headers: HTML_HEADERS,
    });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  let email = "";
  let useCase = "";
  let trap = "";
  try {
    const form = await request.formData();
    email = String(form.get("email") ?? "").trim();
    useCase = String(form.get("use_case") ?? "").trim();
    trap = String(form.get("website") ?? "");
  } catch {
    return new Response(accessPage({ error: "That did not go through. Please try again." }), {
      status: 400,
      headers: HTML_HEADERS,
    });
  }

  // Honeypot filled → pretend success, store nothing.
  if (trap !== "") {
    return Response.redirect(new URL("/access?ok=1", request.url).toString(), 303);
  }

  if (!EMAIL_RE.test(email)) {
    return new Response(
      accessPage({ error: "That does not look like an email address." }),
      { status: 400, headers: HTML_HEADERS },
    );
  }
  if (useCase.length < 5) {
    return new Response(
      accessPage({ error: "Please say in a sentence what you want to do with the data." }),
      { status: 400, headers: HTML_HEADERS },
    );
  }

  await env.DB.prepare(
    `INSERT INTO leads (email, use_case, source_tool, created_at)
     VALUES (?1, ?2, ?3, ?4)`,
  )
    .bind(email, useCase.slice(0, 2000), "access_page", new Date().toISOString())
    .run();

  return Response.redirect(new URL("/access?ok=1", request.url).toString(), 303);
}
