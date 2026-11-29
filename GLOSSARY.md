# Better Quotes — Fragment Quote-Fork & Lineage

The language of quoting fragments of documents and sessions, quote-forking child conversations from them, and browsing the resulting document-session lineage. Terms here are plugin-domain concepts; dsh's own terms (session, turn, seq, native fork, session projection, attachment, slot) keep their upstream meanings and are not redefined.

## Language

### Quotes and anchors

**Fragment quote**:
A quote of a contiguous text range within a document or a session message, used to quote-fork a child session.
_Avoid_: excerpt, selection

**Message quote**:
The existing whole-message quote (single or multi-select) forwarded across sessions. Retained alongside fragment quotes.
_Avoid_: bundle quote

**Highlight**:
The visual mark showing a fragment quote's range in its source document or session.
_Avoid_: underline

**Anchor**:
The locator that ties a fragment quote to its source position. A document anchor locates text within a file; a session anchor locates text within a session message.
_Avoid_: range, offset

**Stale**:
The state of an anchor whose source position can no longer be located after the source changed. The lineage relationship survives; only the position is unknown.
_Avoid_: broken, orphaned

### Quote-forks and lineage

**Quote-fork**:
The operation of creating a child session from a fragment quote. The child starts empty with a first message carrying the quote and its lineage metadata; it does not inherit the parent's history. Distinct from dsh's native fork, which copies history and records no parent link.
_Avoid_: fork (unqualified), native fork, history fork, branch

**Lineage metadata**:
The source link carried in a quote-fork child's first message: source identity (document or session), anchor, and parent chain. Logged and model-visible.
_Avoid_: source info, provenance

**Document**:
A local markdown or text file opened for reading; the root of a lineage tree.
_Avoid_: article, file (unqualified)

**Lineage tree**:
A strict tree of quote-fork relationships rooted at a document. Each quote-fork has exactly one parent.
_Avoid_: discussion tree, question tree

**Lineage forest**:
The collection of all lineage trees, one per root document.
_Avoid_: graph, DAG

**Node**:
A vertex in a lineage tree: either a document (root) or a session.
_Avoid_: entry, item

**Edge**:
A quote-fork relationship between a parent node and a child session, carrying the fragment quote and its anchor as attributes. A quote is an edge attribute, not a node.
_Avoid_: link, reference

**Tombstone**:
A node retained in a lineage tree after its session is deleted. It keeps the quote snapshot but cannot be opened.
_Avoid_: ghost, deleted node

**Lineage registry**:
The persistent index of quote-fork relationships used for browsing and navigation. An index, not the source of truth; rebuildable from session messages.
_Avoid_: store, database, sidecar registry

**Lineage snapshot**:
A derived, regenerable export of a lineage tree or forest in YAML, used for visualization and as analysis-session input. Not a source of truth and not a dsh session projection.
_Avoid_: DSL, projection, tree export

**Lineage bridge**:
The derived JSON transport artifact (`.better-quotes/lineage.json`) that the Host writes from the lineage registry and the client reads to browse the forest locally. A derivative, not a source of truth; distinct from the lineage snapshot (YAML export) and from dsh session projection.
_Avoid_: projection, DSL

### Surfaces

**Reading view**:
The plugin's center-column presentation for reading a document, where fragment selection happens. Distinct from dsh's right-sidebar document preview.
_Avoid_: reader, preview

**Lineage panel**:
The panel listing the quote-fork children of the fragments currently in view, with jump-to-child and back-to-parent navigation.
_Avoid_: control plane, navigator, fork panel

**Mindmap**:
The visual rendering of a lineage tree as a navigable tree diagram whose nodes are clickable to enter sessions.
_Avoid_: graph view, tree view

**Analysis session**:
A session opened to analyze a lineage tree, given the lineage snapshot as an attachment and tools to access the sessions it indexes.
_Avoid_: meta session, summary session

### Sharing and content sources

**Share package**:
A read-only export of a lineage tree (lineage snapshot + indexed session transcripts + source document content) that a recipient can view but not continue. Not a resumable import; carries no cross-machine session identity.
_Avoid_: export bundle, archive, import package

**Content source**:
The origin a reading view renders and a fragment quote anchors to. Local file is the first source; web and future dsh-supported formats are pluggable sources behind the same reading/anchoring contract.
_Avoid_: document type, carrier