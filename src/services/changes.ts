import type { ChangeSet, RecordStore } from '../data/repository'

/** 여러 변경 묶음을 하나로 합친다 (한 트랜잭션으로 저장하기 위해) */
export function mergeChanges(...sets: ChangeSet[]): ChangeSet {
  const out: ChangeSet = {}
  for (const s of sets) {
    for (const [store, items] of Object.entries(s.put ?? {}) as [RecordStore, unknown[]][]) {
      out.put ??= {}
      const target = (out.put[store] ??= []) as unknown[]
      target.push(...items)
    }
    for (const [store, ids] of Object.entries(s.delete ?? {}) as [RecordStore, string[]][]) {
      out.delete ??= {}
      const target = (out.delete[store] ??= [])
      target.push(...ids)
    }
    if (s.meta) out.meta = { ...out.meta, ...s.meta }
  }
  return out
}

export function isEmptyChange(c: ChangeSet): boolean {
  const count = (o?: Record<string, unknown[] | undefined>) => Object.values(o ?? {}).reduce((n, v) => n + (v?.length ?? 0), 0)
  return count(c.put) === 0 && count(c.delete) === 0 && Object.keys(c.meta ?? {}).length === 0
}
