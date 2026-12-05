/**
 * Frozen transport constants shared by the Host data layer and both client domains.
 *
 * Browser-safe by construction: no imports, no Host-only capability. The client reads the bridge
 * from `LINEAGE_BRIDGE_FILE` off whichever workspace root its session belongs to, the mindmap
 * dispatches `LINEAGE_ANALYZE_COMMAND`, and the analysis session registers exactly
 * `LINEAGE_ANALYSIS_TOOLS`.
 * @module src/lineage/transport
 */

/** Workspace-root-relative path of the lineage bridge. One copy per workspace root. */
export const LINEAGE_BRIDGE_FILE = '.better-quotes/lineage.json'

/** Slash command name that opens an analysis session; the call line is `/lineage-analyze <rootDocumentId>`. */
export const LINEAGE_ANALYZE_COMMAND = 'lineage-analyze'

/** Read-only tools an analysis session exposes over the sessions its snapshot indexes. */
export const LINEAGE_ANALYSIS_TOOLS = ['lineage_list_sessions', 'lineage_read_session'] as const
