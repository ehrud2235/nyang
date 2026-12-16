// UT-REPO: IndexedDB 저장소 (NFR-01 데이터 보존, NFR-02 원자성)
import { describe, expect, it } from 'vitest'
import { openIdbRepository } from '../../src/data/idbRepository'
import { NOW, attachment, deadline, event, freshRepo, product } from './helpers'

describe('UT-REPO-01 워크스페이스', () => {
  it('처음에는 없고, 만들면 생기며, 두 번 만들어도 하나다', async () => {
    const repo = await openIdbRepository(`afterbuy-test-ws-${process.pid}`)
    expect(await repo.getWorkspace()).toBeNull()
    const a = await repo.createWorkspace({ name: '내 물건', kind: 'PERSONAL' }, NOW)
    const b = await repo.createWorkspace({ name: '다른 이름', kind: 'PERSONAL' }, NOW)
    expect(b.id).toBe(a.id)
    expect(b.name).toBe('내 물건')
    const snap = await repo.loadSnapshot()
    expect(snap.workspace.schemaVersion).toBe(1)
    expect(snap.activity.lastModifiedAt).toBeNull()
    expect(snap.backup).toEqual({ lastBackupAt: null, lastRestoreAt: null })
    repo.close()
  })
})

describe('UT-REPO-02 저장·조회·삭제', () => {
  it('commit한 레코드를 읽고, 마지막 변경 시각을 기록한다', async () => {
    const repo = await freshRepo()
    const p = product()
    await repo.commit({ put: { products: [p], deadlines: [deadline(p.id)] } }, '2026-12-16T04:00:00.000Z')
    const snap = await repo.loadSnapshot()
    expect(snap.products).toEqual([p])
    expect(snap.deadlines).toHaveLength(1)
    expect(snap.activity.lastModifiedAt).toBe('2026-12-16T04:00:00.000Z')

    await repo.commit({ delete: { products: [p.id] } }, NOW)
    expect((await repo.loadSnapshot()).products).toEqual([])
    repo.close()
  })

  it('파일(Blob)을 저장하고 같은 내용으로 읽는다', async () => {
    const repo = await freshRepo()
    await repo.commit({ put: { files: [{ id: 'f1', blob: new Blob(['영수증'], { type: 'text/plain' }) }] } }, NOW)
    const blob = await repo.getFile('f1')
    expect(blob).not.toBeNull()
    expect(await blob!.text()).toBe('영수증')
    expect(await repo.getFile('none')).toBeNull()
    repo.close()
  })
})

describe('UT-REPO-03 원자성: 실패하면 아무것도 바뀌지 않는다', () => {
  it('중간에 잘못된 레코드가 있으면 앞의 레코드도 저장되지 않는다', async () => {
    const repo = await freshRepo()
    const ok = product({ name: '정상' })
    const bad = { ...product(), id: '' }
    await expect(repo.commit({ put: { products: [ok, bad] } }, NOW)).rejects.toThrow()
    const snap = await repo.loadSnapshot()
    expect(snap.products).toEqual([])
    expect(snap.activity.lastModifiedAt).toBeNull()
    repo.close()
  })

  it('저장할 수 없는 값(함수)이 섞이면 같은 묶음의 다른 저장소도 롤백된다', async () => {
    const repo = await freshRepo()
    const p = product()
    const broken = { ...event(p.id), data: { fn: () => 1 } as unknown as Record<string, unknown> }
    await expect(repo.commit({ put: { products: [p], events: [broken] } }, NOW)).rejects.toThrow()
    const snap = await repo.loadSnapshot()
    expect(snap.products).toEqual([])
    expect(snap.events).toEqual([])
    repo.close()
  })

  it('replaceAll이 실패하면 기존 데이터가 그대로 남는다', async () => {
    const repo = await freshRepo()
    const keep = product({ name: '기존 데이터' })
    await repo.commit({ put: { products: [keep] } }, NOW)
    const bundle = await repo.exportAll()
    const broken = { ...bundle, products: [product({ name: '새 데이터' }), { ...product(), id: undefined as unknown as string }] }
    await expect(repo.replaceAll(broken, NOW)).rejects.toThrow()
    expect((await repo.loadSnapshot()).products.map((p) => p.name)).toEqual(['기존 데이터'])
    repo.close()
  })

  it('replaceAll이 성공하면 전부 교체된다', async () => {
    const repo = await freshRepo()
    const old = product({ name: '이전' })
    await repo.commit({ put: { products: [old], events: [event(old.id)] } }, NOW)
    const bundle = await repo.exportAll()
    const next = product({ name: '복구본' })
    await repo.replaceAll({ ...bundle, products: [next], events: [], files: [{ id: 'f', blob: new Blob(['x']) }] }, NOW)
    const snap = await repo.loadSnapshot()
    expect(snap.products.map((p) => p.name)).toEqual(['복구본'])
    expect(snap.events).toEqual([])
    expect(await (await repo.getFile('f'))!.text()).toBe('x')
    repo.close()
  })
})

describe('UT-REPO-04 연결을 닫았다 다시 열어도 데이터가 유지된다', () => {
  it('재연결 후 같은 데이터', async () => {
    const name = `afterbuy-test-reopen-${process.pid}`
    const first = await openIdbRepository(name)
    await first.createWorkspace({ name: '내 물건', kind: 'PERSONAL' }, NOW)
    const p = product({ name: '공기청정기' })
    const fileId = 'file-1'
    await first.commit(
      { put: { products: [p], attachments: [attachment(p.id, fileId)], files: [{ id: fileId, blob: new Blob(['png']) }] } },
      NOW,
    )
    first.close()

    const second = await openIdbRepository(name)
    const snap = await second.loadSnapshot()
    expect(snap.workspace.name).toBe('내 물건')
    expect(snap.products).toEqual([p])
    expect(snap.attachments[0]!.fileRef).toBe(fileId)
    expect(await (await second.getFile(fileId))!.text()).toBe('png')
    second.close()
  })
})
