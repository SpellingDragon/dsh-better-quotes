/** The Host half owns the lineage data layer and its transport. */
import { describe, expect, it } from 'vitest'
import { apply, inject, lineageHost, name } from '../src/index.ts'
import { createHostStub } from './lineage/host-stub.ts'

describe('dsh-better-quotes host entry', () => {
  it('host entry registers lineage data layer', async () => {
    const stub = createHostStub()
    expect(apply(stub.ctx)).toBeUndefined()
    expect(name).toBe('dsh-better-quotes')
    expect(inject).toEqual([
      'storageDomain',
      'sessionQuery',
      'agents',
      'fs',
      'workspaceRegistry',
      'commands',
      'attachments',
    ])

    const host = await lineageHost(stub.ctx)
    expect(host.registry.roots()).toEqual([])
    expect(host.exportSnapshot()).toContain('version: 1')
    expect(stub.files.size).toBe(1)
    await stub.dispose()
  })
})
