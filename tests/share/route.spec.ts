/**
 * The Host share route: the frozen path a browser anchor downloads, and what it answers when it cannot.
 *
 * The route is registered on the Connection's exact Fetch registry, so it inherits the carrier's trust
 * policy instead of inventing an authentication face. Each case states one clause: the frozen path and
 * methods, a ZIP body on GET, headers without a body on HEAD, a visible failure when a service is missing,
 * and removal on dispose.
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { registerLineageShareRoute } from '../../src/share/route.ts'
import {
  LINEAGE_SHARE_EXPORT_PATH,
  SHARE_PACKAGE_FILENAME,
  SHARE_SNAPSHOT_FILENAME,
} from '../../src/share/transport.ts'
import { createExportHost, createForest, createForestSource, unpack } from './fixtures.ts'

const GENERATOR = { name: 'dsh-better-quotes', version: '0.5.6' }

/** One route the stub Connection recorded, before its disposer ran. */
interface RecordedRoute {
  readonly path: string
  readonly methods: readonly string[]
  readonly requestBody: string
  fetch(request: Request): Promise<Response>
}

/**
 * Build a Host context carrying a stub Connection and the services one export reads.
 * @param options - whether the export services are mounted, and their failure controls.
 * @returns the context, the registered routes, and the export recordings.
 */
function createRouteStub(options: { readonly withServices?: boolean } = {}) {
  const routes: RecordedRoute[] = []
  const { host, recordings } = createExportHost()
  const services = new Map<string, unknown>([
    ['sessionQuery', host.sessionQuery],
    ['sessionPersistence', host.sessionPersistence],
    ['attachments', host.attachments],
    ['sessions', host.sessions],
  ])
  const connection = {
    fetch: {
      register: (route: RecordedRoute) => {
        routes.push(route)
        return async () => {
          const index = routes.indexOf(route)
          if (index !== -1) routes.splice(index, 1)
        }
      },
    },
  }
  const ctx = {
    connection,
    fs: host.fs,
    get: (name: string) => (options.withServices === false ? undefined : services.get(name)),
  } as unknown as Context
  return { ctx, routes, records: recordings, forest: createForestSource(createForest()) }
}

describe('share route', () => {
  it('registers the lineage share route at the frozen path', () => {
    const stub = createRouteStub()

    registerLineageShareRoute(stub.ctx, stub.forest, { generator: GENERATOR })

    expect(stub.routes).toHaveLength(1)
    const [route] = stub.routes
    expect(route?.path).toBe(LINEAGE_SHARE_EXPORT_PATH)
    expect(route?.path).toBe('/api/better-quotes.lineage-share')
    expect(route?.methods).toEqual(['GET', 'HEAD'])
    expect(route?.requestBody).toBe('buffered')
  })

  it('streams the share zip on GET and no body on HEAD', async () => {
    const stub = createRouteStub()
    registerLineageShareRoute(stub.ctx, stub.forest, { generator: GENERATOR })
    const [route] = stub.routes
    if (route === undefined) throw new Error('no route is registered')

    const get = await route.fetch(new Request(`http://localhost${LINEAGE_SHARE_EXPORT_PATH}`, { method: 'GET' }))
    expect(get.status).toBe(200)
    expect(get.headers.get('content-type')).toBe('application/zip')
    expect(get.headers.get('content-disposition')).toBe(`attachment; filename="${SHARE_PACKAGE_FILENAME}"`)
    const package_ = unpack(new Uint8Array(await get.arrayBuffer()))
    expect(package_.has(SHARE_SNAPSHOT_FILENAME)).toBe(true)

    const head = await route.fetch(new Request(`http://localhost${LINEAGE_SHARE_EXPORT_PATH}`, { method: 'HEAD' }))
    expect(head.status).toBe(200)
    expect(head.headers.get('content-disposition')).toBe(`attachment; filename="${SHARE_PACKAGE_FILENAME}"`)
    expect(head.body).toBeNull()
  })

  it('reports unavailable services instead of an empty archive', async () => {
    const stub = createRouteStub({ withServices: false })
    registerLineageShareRoute(stub.ctx, stub.forest, { generator: GENERATOR })
    const [route] = stub.routes
    if (route === undefined) throw new Error('no route is registered')

    const response = await route.fetch(new Request(`http://localhost${LINEAGE_SHARE_EXPORT_PATH}`))

    expect(response.status).toBe(500)
    const body = await response.text()
    expect(body).toContain('unavailable')
    // No archive bytes and no export work: an empty package would read as a share of nothing.
    expect(response.headers.get('content-type')).toContain('text/plain')
    expect(stub.records.opens).toEqual([])
    expect(stub.forest.captures).toEqual([])
  })

  it('removes the share route on dispose', async () => {
    const stub = createRouteStub()
    const dispose = registerLineageShareRoute(stub.ctx, stub.forest, { generator: GENERATOR })
    expect(stub.routes).toHaveLength(1)

    await dispose()

    expect(stub.routes).toEqual([])
  })

  it('reports a failed export instead of a truncated package', async () => {
    const stub = createRouteStub()
    const failing = {
      forest: () => {
        throw new Error('the registry is unreadable')
      },
    }
    registerLineageShareRoute(stub.ctx, failing, { generator: GENERATOR })
    const [route] = stub.routes
    if (route === undefined) throw new Error('no route is registered')

    const response = await route.fetch(new Request(`http://localhost${LINEAGE_SHARE_EXPORT_PATH}`))

    expect(response.status).toBe(500)
    expect(await response.text()).toContain('the registry is unreadable')
  })
})
