/**
 * Locale-owned copy for the lineage mindmap and its open-analysis action.
 *
 * The dictionary registers under its own namespace, so the mindmap adds copy without editing the
 * namespace the quotes tab owns. Keys keep the `mindmap.` prefix so they can also move into a shared
 * namespace without renaming.
 * @module src/client/mindmap/locales
 */

/** Locale namespace owned by the mindmap domain. */
export const NS = 'betterQuotes.mindmap'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Mindmap panel and open-analysis copy. */
    'betterQuotes.mindmap': MindmapKey
  }
}

/** Simplified Chinese baseline dictionary. */
export const zh = {
  'mindmap.title': '血缘脑图',
  'mindmap.summon': '血缘脑图',
  'mindmap.summon.command': '打开血缘脑图',
  'mindmap.list.label': '文档',
  'mindmap.tree.nodes': '{count} 个节点',
  'mindmap.empty': '还没有引用过的文档。',
  'mindmap.loading': '正在读取血缘桥…',
  'mindmap.failure.load': '读取血缘桥失败（{code}）：{message}',
  'mindmap.failure.noSession': '当前没有可用的会话身份，无法读取血缘桥。',
  'mindmap.failure.tree': '血缘树结构无效（{code}），无法绘制脑图。',
  'mindmap.node.document': '文档',
  'mindmap.node.tombstone': '已删除',
  'mindmap.edge.stale': '位置未知',
  'mindmap.action.refresh': '重新读取血缘桥',
  'mindmap.action.close': '关闭脑图',
  'mindmap.action.zoomIn': '放大',
  'mindmap.action.zoomOut': '缩小',
  'mindmap.action.fit': '适应画布',
  'mindmap.node.current': '当前会话',
  'mindmap.selector.label': '选择文档',
  'mindmap.analysis.open': '开启分析',
  'mindmap.analysis.started': '已开启分析会话',
  'mindmap.analysis.unavailable': '当前没有可用的会话身份，无法开启分析。',
  'mindmap.analysis.unmatched': '命令未匹配：{command} 未注册。',
  'mindmap.analysis.failed': '开启分析失败（{code}）：{message}',
} as const

/** English baseline dictionary; every key mirrors {@link zh}. */
export const en: Record<keyof typeof zh, string> = {
  'mindmap.title': 'Lineage mindmap',
  'mindmap.summon': 'Lineage mindmap',
  'mindmap.summon.command': 'Open lineage mindmap',
  'mindmap.list.label': 'Documents',
  'mindmap.tree.nodes': '{count} nodes',
  'mindmap.empty': 'No document has been quoted yet.',
  'mindmap.loading': 'Reading the lineage bridge…',
  'mindmap.failure.load': 'Could not read the lineage bridge ({code}): {message}',
  'mindmap.failure.noSession': 'No session identity is available, so the lineage bridge cannot be read.',
  'mindmap.failure.tree': 'This lineage tree is not a strict tree ({code}), so it cannot be drawn.',
  'mindmap.node.document': 'Document',
  'mindmap.node.tombstone': 'Deleted',
  'mindmap.edge.stale': 'Position unknown',
  'mindmap.action.refresh': 'Read the lineage bridge again',
  'mindmap.action.close': 'Close mindmap',
  'mindmap.action.zoomIn': 'Zoom in',
  'mindmap.action.zoomOut': 'Zoom out',
  'mindmap.action.fit': 'Fit to canvas',
  'mindmap.node.current': 'Current session',
  'mindmap.selector.label': 'Choose a document',
  'mindmap.analysis.open': 'Open analysis',
  'mindmap.analysis.started': 'Analysis session opened',
  'mindmap.analysis.unavailable': 'No session identity is available, so analysis cannot be opened.',
  'mindmap.analysis.unmatched': 'The command did not match: {command} is not registered.',
  'mindmap.analysis.failed': 'Could not open analysis ({code}): {message}',
}

/** Typed key union for this namespace. */
export type MindmapKey = keyof typeof zh
