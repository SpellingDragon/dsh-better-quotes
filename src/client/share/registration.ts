/**
 * Share viewer registration: the sidebar launcher, the root-scoped main panel, and the faces that unpack a
 * package and open its nodes.
 *
 * The viewer is client-only on purpose. It injects no Host session service, opens no session, and calls no
 * registry write: a packaged node opens the transcript or the document the package carries, which is what
 * makes "view-only" a property of the code rather than a promise in the copy. Everything the registration
 * contributes — the copy, the stylesheet, the launcher, the panel, the store — is held by the disposer the
 * caller gives `ctx.effect`, so a plugin reload leaves nothing behind.
 * @module src/client/share/registration
 */
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { RootDocumentId } from '../../lineage/types.ts'
import { en, NS, zh } from './locales.ts'
import { parseSharePackage, SharePackageError, type SharePackage } from './parse-package.ts'
import { SHARE_PANEL_ID, SharePanel, type SharePanelInjected } from './SharePanel.tsx'
import { ShareIcon } from './ShareIcon.tsx'
import { createShareStore, type ShareStoreHandle } from './share-store.ts'
import { documentQuotes, shareForest, shareHashDrift } from './share-view.ts'
import { installShareStyles } from './styles.ts'
import { projectTranscript, TranscriptError } from './transcript.ts'

/** Main panel identity the launcher row addresses, branded for the layout service. */
const SHARE_PANEL = brandString<MainPanelId>(SHARE_PANEL_ID)

/** Media types a data URL can name; anything else travels as opaque bytes. */
const MEDIA_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

/**
 * Register the read-only share viewer.
 * @param ctx - browser root context carrying the slot registry, the layout, and copy.
 * @returns the disposer for every contribution this call made.
 */
export function registerShare(ctx: Context): () => void {
  const t = ctx.locale.bind(NS)
  const handle = createShareStore()
  const instance = handle.create()
  // One handle for the whole domain: the registration seat hands the renderer this handle, whose create()
  // is the instance the unpack pipeline writes.
  const store: ShareStoreHandle = { ...handle, create: () => instance }
  const actions = instance.actions
  const contributions: (() => void)[] = []

  /** Publish one failure with the code its own error names. */
  const publishFailure = (error: unknown): void => {
    const code = error instanceof SharePackageError || error instanceof TranscriptError ? error.code : 'unexpected'
    actions.failLoad({ code, message: error instanceof Error ? error.message : String(error) })
  }

  const loaded = (): SharePackage | undefined => {
    const load = instance.getSnapshot().load
    return load.kind === 'ready' ? load.package : undefined
  }

  const face = (): SharePanelInjected => ({
    openPackage: async (bytes) => {
      actions.beginLoad()
      try {
        const parsed = parseSharePackage(new Uint8Array(bytes))
        actions.commitPackage({ package: parsed, trees: shareForest(parsed.snapshot) }, packagedMedia(parsed))
      } catch (error) {
        publishFailure(error)
      }
    },
    openNode: (nodeId, kind) => {
      const parsed = loaded()
      if (parsed === undefined) return
      try {
        if (kind === 'document') {
          const document = parsed.manifest.documents.find(candidate => candidate.path === nodeId)
          const text = document?.file === undefined ? undefined : readText(parsed, document.file)
          if (document === undefined || text === undefined) {
            actions.failNode({ code: 'unreadable', message: `the package carries no text for ${nodeId}` })
            return
          }
          const rootDocumentId = RootDocumentId(nodeId)
          actions.openDocument({
            rootDocumentId,
            path: document.path,
            text,
            quotes: documentQuotes(parsed.snapshot, nodeId, text),
            hashDrift: shareHashDrift(document.contentHash, document.exportedContentHash),
          })
          return
        }
        const session = parsed.manifest.sessions.find(candidate => candidate.id === nodeId)
        const text = session === undefined ? undefined : readText(parsed, session.log)
        if (session === undefined || text === undefined) {
          actions.failNode({ code: 'unreadable', message: `the package carries no transcript for ${nodeId}` })
          return
        }
        actions.openTranscript({ sessionId: session.id, view: projectTranscript(text) })
      } catch (error) {
        publishFailure(error)
      }
    },
    selectRoot: rootDocumentId => { actions.selectRoot(rootDocumentId) },
    closeNode: () => { actions.closeNode() },
    closePanel: () => { ctx.layout.selectPanel(null) },
  })

  contributions.push(ctx.locale.register(NS, { zh, en }))
  contributions.push(installShareStyles())
  contributions.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: SHARE_PANEL_ID,
    order: 30,
    label: () => t('share.title'),
    locale: NS,
  }, ShareIcon)))
  contributions.push(ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: SHARE_PANEL_ID,
    locale: NS,
    store,
    inject: face,
  }, SharePanel)))

  return () => {
    for (const dispose of contributions.splice(0)) dispose()
  }
}

/**
 * Select the share panel, as the launcher row does.
 * @param ctx - browser root context carrying the layout.
 */
export function summonSharePanel(ctx: Context): void {
  ctx.layout.selectPanel(SHARE_PANEL)
}

/** One package entry decoded as text. */
function readText(parsed: SharePackage, path: string): string | undefined {
  const entry = parsed.entries.get(path)
  return entry === undefined ? undefined : new TextDecoder().decode(entry)
}

/**
 * Decode the packaged media pool as `data:` URLs.
 * @param parsed - the validated package.
 * @returns package path to data URL, for the pool directories only.
 */
function packagedMedia(parsed: SharePackage): ReadonlyMap<string, string> {
  const media = new Map<string, string>()
  for (const [path, bytes] of parsed.entries) {
    if (!path.startsWith('media/') && !path.startsWith('files/')) continue
    media.set(path, dataUrl(path, bytes))
  }
  return media
}

/**
 * Encode one entry as a data URL, so the viewer renders packaged bytes without any remote request.
 * @param path - package path, whose extension names the media type.
 * @param bytes - the entry's bytes.
 * @returns the data URL.
 */
function dataUrl(path: string, bytes: Uint8Array): string {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  const type = MEDIA_TYPES[extension] ?? 'application/octet-stream'
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:${type};base64,${btoa(binary)}`
}
