/**
 * Host download route for the share package: one exact Fetch path the browser anchor downloads from.
 *
 * The route is a thin adapter over {@link buildSharePackage}: it answers the frozen path, streams the
 * package the export assembled, and reports a missing service or a refused export as a visible 500 rather
 * than an empty archive a recipient would take for a share of nothing. Services are resolved per request,
 * so a composition that mounts them after this route registers still serves.
 * @module src/share/route
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-session-query'
import { buildSharePackage, type ShareExportHost, type ShareForestSource } from './export.ts'
import { LINEAGE_SHARE_EXPORT_PATH, SHARE_PACKAGE_FILENAME } from './transport.ts'

/** The Host connection registry this route registers on. */
export interface ShareRouteConnection {
  readonly fetch: {
    register(route: {
      readonly path: string
      readonly methods: readonly ('GET' | 'HEAD')[]
      readonly requestBody: 'buffered'
      readonly fetch: (request: Request) => Promise<Response>
    }): () => Promise<void>
  }
}

/** What the route stamps into the package's manifest. */
export interface ShareRouteOptions {
  readonly generator: { readonly name: string; readonly version: string }
}

/** How one request settled: the package, or the reason there is none. */
type ShareResponse = { readonly ok: true; readonly bytes: Uint8Array } | { readonly ok: false; readonly message: string }

/**
 * Register the share package route at its frozen path.
 * @param ctx - Host context carrying Connection and the services one export reads.
 * @param forest - the forest to package; normally the lineage registry.
 * @param options - generator metadata stamped into the manifest.
 * @returns the asynchronous disposer removing the route, for `ctx.effect` to hold.
 */
export function registerLineageShareRoute(
  ctx: Context,
  forest: ShareForestSource,
  options: ShareRouteOptions,
): () => Promise<void> {
  const connection: ShareRouteConnection = Reflect.get(ctx, 'connection') as ShareRouteConnection
  return connection.fetch.register({
    path: LINEAGE_SHARE_EXPORT_PATH,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: async (request) => respond(request, await settle(ctx, forest, options, request.signal)),
  })
}

/**
 * Produce the answer to one request.
 * @param request - the Fetch request the Connection admitted.
 * @param result - the package, or why there is none.
 * @returns the response; a HEAD request carries the same headers and no body.
 */
function respond(request: Request, result: ShareResponse): Response {
  if (!result.ok) {
    return new Response(result.message, { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }
  const headers = {
    'content-type': 'application/zip',
    'content-disposition': `attachment; filename="${SHARE_PACKAGE_FILENAME}"`,
    'content-length': String(result.bytes.byteLength),
  }
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers })
  return new Response(result.bytes.slice().buffer, { status: 200, headers })
}

/**
 * Assemble the package behind one request, naming every reason there is none.
 * @param ctx - Host context holding the services.
 * @param forest - the forest to package.
 * @param options - generator metadata.
 * @param signal - request cancellation.
 * @returns the package bytes, or the message the route reports.
 */
async function settle(ctx: Context, forest: ShareForestSource, options: ShareRouteOptions, signal: AbortSignal): Promise<ShareResponse> {
  const host = shareExportHostOf(ctx)
  if (host === undefined) {
    // An empty archive would look like a share of nothing; the missing service is the answer.
    return {
      ok: false,
      message: 'the lineage share export is unavailable: session-query, session-persistence, or attachments is not mounted',
    }
  }
  try {
    signal.throwIfAborted()
    const bytes = await buildSharePackage(host, forest, { generator: options.generator, signal })
    return { ok: true, bytes }
  } catch (error) {
    signal.throwIfAborted()
    return { ok: false, message: `the lineage share export failed: ${error instanceof Error ? error.message : String(error)}` }
  }
}

/**
 * Resolve the services one export reads.
 *
 * The route resolves them per request, so a composition that mounts session-persistence, attachments, or
 * session-query after this plugin loads still serves; the same resolution is what a direct caller (the
 * `/export`-style entry, or a test driving the real `apply`) uses to reach {@link buildSharePackage}.
 * @param ctx - Host context carrying the dsh services.
 * @returns the export host, or undefined when a required service is not mounted.
 */
export function shareExportHostOf(ctx: Context): ShareExportHost | undefined {
  const sessionQuery = ctx.get('sessionQuery')
  const sessionPersistence = ctx.get('sessionPersistence')
  const attachments = ctx.get('attachments')
  if (sessionQuery === undefined || sessionPersistence === undefined || attachments === undefined) return undefined
  return { sessionQuery, sessionPersistence, attachments, sessions: ctx.get('sessions'), fs: ctx.fs }
}
