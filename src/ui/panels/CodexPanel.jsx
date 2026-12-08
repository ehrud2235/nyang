import { useState } from 'react'
import { RECIPES } from '../../data/recipes.js'
import { SYNERGIES } from '../../data/synergies.js'
import { PARTS, PART_MAP } from '../../data/parts.js'
import { BLUEPRINTS } from '../../data/shopItems.js'
import { CATEGORIES } from '../../data/categories.js'
import { Panel, PartTile, StatLine, CatChip } from '../common.jsx'

const specName = (s) => (s.cat ? CATEGORIES[s.cat].short : `#${s.tag}`)

export default function CodexPanel({ game, onClose }) {
  const [tab, setTab] = useState('recipe')
  const recipes = RECIPES.filter((r) => r.stage <= game.stage)
  const syns = SYNERGIES.filter((s) => s.stage <= game.stage)
  const parts = PARTS.filter((p) => p.stage <= game.stage)
  const found = new Set(game.discovered.recipes)
  const known = new Set(game.discovered.synergies)
  const seen = new Set(game.discovered.parts)
  const bps = new Set(BLUEPRINTS.filter((b) => game.blueprints.includes(b.id)).map((b) => b.recipe))
  return (
    <Panel
      title="발명품 도감"
      code="CDX-06"
      onClose={onClose}
      tabs={[
        { id: 'recipe', label: `발명품 ${recipes.filter((r) => found.has(r.id)).length}/${recipes.length}` },
        { id: 'syn', label: `시너지 ${syns.filter((s) => known.has(s.id)).length}/${syns.length}` },
        { id: 'part', label: `부품 ${parts.filter((p) => seen.has(p.id)).length}/${parts.length}` },
      ]}
      tab={tab}
      onTab={setTab}
    >
      {tab === 'recipe' && (
        <div className="codex-grid">
          {recipes.map((r) => {
            const f = found.has(r.id)
            const showParts = f || bps.has(r.id)
            return (
              <div key={r.id} className={`codex-card ${f ? 'found' : 'unknown'}`}>
                <div className="cc-head">
                  <b>{f ? r.name : '???'}</b>
                  <span className="mono small muted">No.{String(RECIPES.indexOf(r) + 1).padStart(3, '0')}</span>
                </div>
                {f ? <p className="cc-flavor">{r.flavor}</p> : <p className="cc-hint">힌트: {r.hint}</p>}
                {showParts && (
                  <div className="cc-parts">
                    {Object.entries(r.parts).flatMap(([id, n]) => Array.from({ length: n }).map((_, i) => <PartTile key={id + i} id={id} size="sm" />))}
                    {r.allCats && <span className="small">7계열 각 1개</span>}
                    {r.link && <span className="small muted">({PART_MAP[r.link[0]].short}·{PART_MAP[r.link[1]].short} 맞닿기)</span>}
                  </div>
                )}
                {f && (
                  <div className="cc-bonus">
                    발명 보너스 <StatLine stats={r.bonus} compact />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {tab === 'syn' && (
        <div className="codex-list">
          {syns.map((s) => {
            const k = known.has(s.id)
            return (
              <div key={s.id} className={`codex-row ${k ? 'found' : 'unknown'}`}>
                <div className="cr-pair">
                  <span className="pair-chip">{k ? specName(s.a) : '?'}</span>
                  <span className="muted">×</span>
                  <span className="pair-chip">{k ? specName(s.b) : '?'}</span>
                </div>
                <div className="cr-info">
                  <b>{k ? s.name : '??? 미지의 반응'}</b>
                  {k ? <div className="small muted">{s.desc}</div> : <div className="small muted">서로 다른 부품을 맞닿게 해서 조립해 보자.</div>}
                </div>
                {k && <StatLine stats={{ ...s.effect }} compact />}
              </div>
            )
          })}
        </div>
      )}
      {tab === 'part' && (
        <div className="codex-list">
          {parts.map((p) => {
            const k = seen.has(p.id)
            return (
              <div key={p.id} className={`codex-row ${k ? 'found' : 'unknown'}`}>
                {k ? <PartTile id={p.id} size="sm" /> : <div className="part-tile size-sm unknown-tile">?</div>}
                <div className="cr-info">
                  <b>{k ? p.name : '???'}</b> {k && <CatChip cat={p.cat} />}
                  {k && <div className="small muted">{p.desc}</div>}
                  {k && <div className="small mono muted">태그: {p.tags.map((t) => `#${t}`).join(' ')}</div>}
                </div>
                {k && <StatLine stats={p.stats} compact />}
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
