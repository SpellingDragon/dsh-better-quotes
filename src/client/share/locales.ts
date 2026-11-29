/**
 * Locale-owned copy for the share viewer and the share button.
 *
 * The dictionary registers under its own namespace so the viewer adds copy without touching the namespace
 * the quotes tab or the mindmap owns. Every product-visible string the domain renders is a key here.
 * @module src/client/share/locales
 */

/** Locale namespace owned by the share domain. */
export const NS = 'betterQuotes.share'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Share viewer and share button copy. */
    'betterQuotes.share': ShareKey
  }
}

/** Simplified Chinese baseline dictionary. */
export const zh = {
  'share.title': '只读分享',
  'share.banner': '只读分享包：可以查看血缘树、转录与文档，不能继续对话。',
  'share.action.open': '打开分享包',
  'share.action.close': '关闭分享',
  'share.action.back': '返回血缘树',
  'share.loading': '正在解包分享包…',
  'share.empty': '还没有打开分享包。',
  'share.failure.load': '打开分享包失败（{code}）：{message}',
  'share.tree.label': '血缘文档',
  'share.tree.nodes': '{count} 个节点',
  'share.tree.detached': '未连接的节点',
  'share.node.document': '文档',
  'share.node.tombstone': '已删除',
  'share.node.detached': '不在树中',
  'share.node.unreadable': '该文件在分享包中不可读。',
  'share.transcript.provenance': '来源会话 {sessionId}',
  'share.transcript.quote': '引用',
  'share.transcript.events': '{count} 条其他事件',
  'share.transcript.raw': '原始日志',
  'share.transcript.unparsed': '无法解析的事件行',
  'share.document.quotes': '引用定位',
  'share.document.located': '已定位',
  'share.document.stale': '位置未知',
  'share.document.drift': '分享包中的正文与记录的内容哈希不一致。',
  'share.button.label': '分享',
  'share.button.title': '导出只读分享包',
  'share.button.scope': '将导出 {trees} 棵血缘树、{sessions} 个会话转录、{documents} 篇文档，收件人只能查看。',
  'share.button.confirm': '导出分享包',
  'share.button.cancel': '取消',
  'share.markdown.copy': '复制代码',
  'share.markdown.copied': '已复制',
  'share.markdown.footnotes': '脚注',
} as const

/** English baseline dictionary; every key mirrors {@link zh}. */
export const en: Record<keyof typeof zh, string> = {
  'share.title': 'Read-only share',
  'share.banner': 'Read-only share package: you can view the lineage tree, transcripts, and documents, but not continue a conversation.',
  'share.action.open': 'Open share package',
  'share.action.close': 'Close share',
  'share.action.back': 'Back to the tree',
  'share.loading': 'Unpacking the share package…',
  'share.empty': 'No share package is open.',
  'share.failure.load': 'Could not open the share package ({code}): {message}',
  'share.tree.label': 'Lineage documents',
  'share.tree.nodes': '{count} nodes',
  'share.tree.detached': 'Nodes outside the tree',
  'share.node.document': 'Document',
  'share.node.tombstone': 'Deleted',
  'share.node.detached': 'Not connected',
  'share.node.unreadable': 'The package cannot read this file.',
  'share.transcript.provenance': 'From session {sessionId}',
  'share.transcript.quote': 'Quote',
  'share.transcript.events': '{count} other events',
  'share.transcript.raw': 'Raw log',
  'share.transcript.unparsed': 'Unreadable event line',
  'share.document.quotes': 'Quote locations',
  'share.document.located': 'Located',
  'share.document.stale': 'Position unknown',
  'share.document.drift': 'The packaged text differs from the content hash the tree recorded.',
  'share.button.label': 'Share',
  'share.button.title': 'Export a read-only share package',
  'share.button.scope': 'Exports {trees} lineage trees, {sessions} session transcripts, and {documents} documents that the recipient can only view.',
  'share.button.confirm': 'Export share package',
  'share.button.cancel': 'Cancel',
  'share.markdown.copy': 'Copy code',
  'share.markdown.copied': 'Copied',
  'share.markdown.footnotes': 'Footnotes',
}

/** Typed key union for this namespace. */
export type ShareKey = keyof typeof zh
