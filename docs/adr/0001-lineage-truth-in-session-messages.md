# Lineage truth lives in session messages and a rebuildable registry

Quote-fork lineage — which document or session a child session branched from, and the fragment anchor — is recorded authoritatively in the child session's first message (lineage metadata, logged and model-visible) and indexed in a persistent lineage registry. The lineage snapshot (YAML) is a derived, regenerable export, never a source of truth. We chose this so the tree survives loss of any plugin-side file (the registry rebuilds from session messages) and stays plugin-side side info without modifying dsh core or its closed session header.

## Considered Options

- **Snapshot-as-truth / registry-as-truth** (the dsh-sidecar-conversation pattern): rejected — losing the plugin file loses the whole tree, unrecoverable from sessions.
- **dsh session events / session projection as truth**: rejected for v1 — heavier than side info needs; the registry is plugin `storageDomain`, and the snapshot is explicitly not a dsh session projection.
- **Chosen**: session-message truth + rebuildable registry + derived snapshot.