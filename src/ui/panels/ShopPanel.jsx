import { useState } from 'react'
import * as E from '../../game/engine.js'
import { PARTS } from '../../data/parts.js'
import { TOOLS, BLUEPRINTS } from '../../data/shopItems.js'
import { RECIPE_MAP } from '../../data/recipes.js'
import { CATEGORIES, CATEGORY_ORDER } from '../../data/categories.js'
import { RESEARCH } from '../../data/research.js'
import { Panel, PartTile, StatLine, CatChip, Empty } from '../common.jsx'
import { won } from '../../game/util.js'
import { sfx } from '../../game/sfx.js'

export default function ShopPanel({ game, act, onClose }) {
  const [tab, setTab] = useState('parts')
  const mult = E.priceMult(game)
  return (
    <Panel
      title="상점"
      code="SHP-02"
      onClose={onClose}
      tabs={[
        { id: 'parts', label: '부품' },
        { id: 'tools', label: '연구 도구' },
        { id: 'bp', label: '설계도' },
      ]}
      tab={tab}
      onTab={setTab}
    >
      <div className="shop-banner">
        <span>
          {game.stage === 1 ? '동네 문방구' : game.stage === 2 ? '공구 상가' : game.stage === 3 ? '전자 상가' : game.stage === 4 ? '중고 장터' : '아무도 모르는 상점'}
          {' · '}
          <span className="muted">사장님은 오늘도 무표정하다</span>
        </span>
        {mult < 1 && <span className="sale">할인 중 −{Math.round((1 - mult) * 100)}%</span>}
      </div>
      {tab === 'parts' && <Parts game={game} act={act} />}
      {tab === 'tools' && <Tools game={game} act={act} />}
      {tab === 'bp' && <Blueprints game={game} act={act} />}
    </Panel>
  )
}

function Parts({ game, act }) {
  const avail = E.shopParts(game).sort((a, b) => (b.unlock === 'rare') - (a.unlock === 'rare') || CATEGORY_ORDER.indexOf(a.cat) - CATEGORY_ORDER.indexOf(b.cat) || a.stage - b.stage)
  const locked = PARTS.filter((p) => p.stage <= game.stage && !E.isPartUnlocked(game, p) && p.unlock === 'research')
  return (
    <div className="shop-list">
      {avail.map((p) => {
        const price = E.partPrice(game, p)
        const owned = game.inventory[p.id] || 0
        return (
          <div key={p.id} className={`shop-item ${p.unlock === 'rare' ? 'rare-row' : ''}`}>
            <PartTile id={p.id} size="md" />
            <div className="si-info">
              <div className="si-name">
                <CatChip cat={p.cat} /> <b>{p.name}</b> {p.unlock === 'rare' && <span className="rare-tag">오늘만</span>}
              </div>
              <StatLine stats={p.stats} compact />
              <div className="si-desc">{p.desc}</div>
            </div>
            <div className="si-buy">
              <div className="mono price">{won(price)}</div>
              <div className="muted small">보유 {owned}</div>
              <div className="row">
                <button
                  className="btn sm primary"
                  disabled={game.money < price}
                  onClick={() => {
                    act(E.buyPart, p.id, 1)
                    sfx.coin()
                  }}
                >
                  구매
                </button>
                {p.unlock !== 'rare' && (
                  <button
                    className="btn sm"
                    disabled={game.money < price * 3}
                    onClick={() => {
                      act(E.buyPart, p.id, 3)
                      sfx.coin()
                    }}
                  >
                    ×3
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      })}
      {locked.length > 0 && (
        <div className="locked-note">
          <b>입고 예정</b> — 연구를 완료하면 판매합니다:{' '}
          {locked.map((p) => {
            const r = RESEARCH.find((x) => x.effects.unlockParts?.includes(p.id))
            return (
              <span key={p.id} className="locked-chip" style={{ '--pc': CATEGORIES[p.cat].color }}>
                {p.short} <em>({r?.name})</em>
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Tools({ game, act }) {
  const list = TOOLS.filter((t) => t.stage <= game.stage)
  if (!list.length) return <Empty>판매 중인 도구가 없습니다.</Empty>
  const mult = E.priceMult(game)
  return (
    <div className="shop-list">
      {list.map((t) => {
        const owned = game.tools.includes(t.id)
        const price = Math.round((t.price * mult) / 10) * 10
        return (
          <div key={t.id} className={`shop-item tool ${owned ? 'owned' : ''}`}>
            <div className="tool-icon">⚙</div>
            <div className="si-info">
              <div className="si-name">
                <b>{t.name}</b>
              </div>
              <div className="si-desc">{t.desc}</div>
            </div>
            <div className="si-buy">
              {owned ? (
                <span className="badge">보유</span>
              ) : (
                <>
                  <div className="mono price">{won(price)}</div>
                  <button
                    className="btn sm primary"
                    disabled={game.money < price}
                    onClick={() => {
                      act(E.buyTool, t.id)
                      sfx.coin()
                    }}
                  >
                    구매
                  </button>
                </>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Blueprints({ game, act }) {
  const list = BLUEPRINTS.filter((b) => b.stage <= game.stage)
  const mult = E.priceMult(game)
  return (
    <div className="shop-list">
      <p className="muted small" style={{ margin: '0 0 8px' }}>
        설계도를 사면 도감에서 해당 발명품의 필요 부품이 공개됩니다. 직접 찾아내는 것이 더 즐겁긴 합니다.
      </p>
      {list.map((b) => {
        const r = RECIPE_MAP[b.recipe]
        const owned = game.blueprints.includes(b.id)
        const found = game.discovered.recipes.includes(b.recipe)
        const price = Math.round((b.price * mult) / 10) * 10
        return (
          <div key={b.id} className={`shop-item bp ${owned || found ? 'owned' : ''}`}>
            <div className="bp-icon">▦</div>
            <div className="si-info">
              <div className="si-name">
                <b>설계도: {owned || found ? r.name : '??? (봉인됨)'}</b>
              </div>
              <div className="si-desc">힌트: {r.hint}</div>
            </div>
            <div className="si-buy">
              {found ? (
                <span className="badge">발견함</span>
              ) : owned ? (
                <span className="badge">보유</span>
              ) : (
                <>
                  <div className="mono price">{won(price)}</div>
                  <button
                    className="btn sm primary"
                    disabled={game.money < price}
                    onClick={() => {
                      act(E.buyBlueprint, b.id)
                      sfx.coin()
                    }}
                  >
                    구매
                  </button>
                </>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
