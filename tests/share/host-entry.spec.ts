/**
 * The share surfaces through the real Host entry: `apply` opens the lineage registry, and the export and
 * the download route run over that registry's own forest.
 *
 * Only the dsh services are stubbed. `apply`, `lineageHost`, the registry, `rebuild`, the snapshot
 * generator, the session-log-export helpers, and the ZIP writer all run for real, so these cases answer
 * whether the production path can produce a package at all — not whether a hand-built host can.
 */
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { apply, lineageHost } from '../../src/index.ts'
import { buildSharePackage } from '../../src/share/export.ts'
import { registerLineageShareRoute, shareExportHostOf } from '../../src/share/route.ts'
import { LINEAGE_SHARE_EXPORT_PATH, SHARE_SNAPSHOT_FILENAME } from '../../src/share/transport.ts'
import { toDocumentForest } from '../../src/lineage/snapshot.ts'
import { createHostStub, loggedForkEvent } from '../lineage/host-stub.ts'
import { createExportHost, documentMetadata, FIRST_SESSION, fixtureLog, NOTES_PATH, unpack } from './fixtures.ts'

const GENERATOR = { name: 'dsh-better-quotes', version: '0.5.6' }
const NOTES_TEXT = '# Notes\n\nThe first quote lives here.\n'

/** One route the stub Connection recorded. */
interface RecordedRoute {
  readonly path: string
  fetch(request: Request): Promise<Response>
}

/**
 * Build the Host context `apply` runs in, extended with the services the share surfaces read.
 *
 * The lineage host stub supplies the registry, the scan, and the agent factory; the share services are the
 * export fixture's stubs, mounted exactly where Cordis would find them (`ctx.get`), and the Connection is
 * the exact-Fetch registry the route registers on.
 * @returns the context and the routes its Connection recorded.
 */
function createShareEntryStub() {
  const stub = createHostStub()
  const routes: RecordedRoute[] = []
  const { host: shareHost } = createExportHost({ logs: { [FIRST_SESSION]: fixtureLog(FIRST_SESSION) } })
  const services = new Map<string, unknown>([
    // The registry's own scan service is the one the export reads, so the package indexes what `rebuild`
    // recorded rather than a second corpus.
    ['sessionQuery', (stub.ctx as unknown as { sessionQuery: unknown }).sessionQuery],
    ['sessionPersistence', shareHost.sessionPersistence],
    ['attachments', shareHost.attachments],
  ])
  const servicesOf = (name: string): unknown => services.get(name)
  const base = stub.ctx as unknown as {
    get(name: string): unknown
    fs: Record<string, unknown>
    connection?: unknown
  }
  const resolve = base.get.bind(base)
  base.get = (name: string) => servicesOf(name) ?? resolve(name)
  base.fs = {
    ...base.fs,
    stat: async () => ({ version: 'v1', type: 'file', size: NOTES_TEXT.length }),
    readText: async () => NOTES_TEXT,
  }
  base.connection = {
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
  // The registry reads the truth from the logged quote-fork; one persisted child is one tree.
  stub.persistSession(FIRST_SESSION, [loggedForkEvent(documentMetadata(NOTES_PATH, 'first quote'), 1_767_225_600_000)])
  return { stub, routes }
}

describe('share host entry', () => {
  it('host entry exposes share export through apply', async () => {
    const { stub } = createShareEntryStub()

    apply(stub.ctx)
    const lineage = await lineageHost(stub.ctx)
    await lineage.rebuild()

    const host = shareExportHostOf(stub.ctx)
    expect(host).toBeDefined()
    if (host === undefined) throw new Error('the export services are not resolvable')

    const zip = await buildSharePackage(host, lineage.registry, { generator: GENERATOR })
    const package_ = unpack(zip)

    // The package came from the registry's own forest, rendered by the same snapshot generator.
    const snapshot = parseYaml(package_.text(SHARE_SNAPSHOT_FILENAME)) as { version: number; generatedAt: string; forest: unknown }
    expect(snapshot.version).toBe(1)
    expect(snapshot.forest).toEqual(toDocumentForest(lineage.registry.forest()))
    expect(package_.order).toContain(`sessions/${FIRST_SESSION}/session.v4.jsonl`)
    await stub.dispose()
  })

  it('host entry registers the lineage share route through apply', async () => {
    const { stub, routes } = createShareEntryStub()

    apply(stub.ctx)
    const lineage = await lineageHost(stub.ctx)
    await lineage.rebuild()
    const dispose = registerLineageShareRoute(stub.ctx, lineage.registry, { generator: GENERATOR })

    expect(routes.map(route => route.path)).toContain(LINEAGE_SHARE_EXPORT_PATH)
    const [route] = routes
    if (route === undefined) throw new Error('the share route is not registered')
    const response = await route.fetch(new Request(`http://localhost${LINEAGE_SHARE_EXPORT_PATH}`))

    expect(response.status).toBe(200)
    const package_ = unpack(new Uint8Array(await response.arrayBuffer()))
    expect(package_.order).toContain(`sessions/${FIRST_SESSION}/session.v4.jsonl`)
    expect(package_.text(SHARE_SNAPSHOT_FILENAME)).toContain(NOTES_PATH)

    await dispose()
    expect(routes).toEqual([])
    await stub.dispose()
  })
})
