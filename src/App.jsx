import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Scene from './scene/Scene.jsx'
import * as E from './game/engine.js'
import { loadGame, saveGame, clearGame } from './game/storage.js'
import { RESEARCH } from './data/research.js'
import { EXAMS } from './data/exams.js'
import { getStage } from './data/stages.js'
import { JOBS } from './data/jobs.js'
import { TopBar, SideNav, TabBar, BottomBar, Toasts, LEFT_MENU, RIGHT_MENU } from './ui/Hud.jsx'
import TitleScreen from './ui/TitleScreen.jsx'
import WorkshopPanel from './ui/panels/WorkshopPanel.jsx'
import ShopPanel from './ui/panels/ShopPanel.jsx'
import JobPanel from './ui/panels/JobPanel.jsx'
import ResearchPanel from './ui/panels/ResearchPanel.jsx'
import MissionPanel from './ui/panels/MissionPanel.jsx'
import CodexPanel from './ui/panels/CodexPanel.jsx'
import GrowthPanel from './ui/panels/GrowthPanel.jsx'
import { StoryModal, JobModal, CraftModal, EventModal, ExamSheet, ResultModal } from './ui/Modals.jsx'
import { fmtHour } from './game/util.js'
import { DialogHost, askConfirm } from './ui/dialogs.jsx'
import { sfx } from './game/sfx.js'

const JOB_PLACE = Object.fromEntries(JOBS.map((j) => [j.id, j.place]))
const PANEL_ROOM = { growth: 'room', job: 'job', shop: 'shop', workshop: 'workshop', mission: 'classroom', codex: 'room', research: 'lab' }

function useViewport() {
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return vp
}

export default function App() {
  const [game, setGame] = useState(() => loadGame())
  const [screen, setScreen] = useState('title')
  const [panel, setPanel] = useState(null)
  const [busy, setBusy] = useState(null)
  const [jobPlace, setJobPlace] = useState('store')
  const [sleeping, setSleeping] = useState(null)
  const [examPhase, setExamPhase] = useState('run')
  const vp = useViewport()
  const mobile = vp.w <= 760
  const saveTimer = useRef(null)

  const act = useCallback((fn, ...args) => setGame((s) => (s ? fn(s, ...args) : s)), [])

  // 자동 저장
  useEffect(() => {
    if (!game || screen !== 'game') return
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => saveGame(game), 300)
  }, [game, screen])

  const modal = game?.modal
  const examOpen = modal?.type === 'exam'

  const openPanel = (id) => {
    if (busy || sleeping) return
    sfx.click()
    setPanel((p) => (p === id ? null : id))
  }

  // ── 레이아웃: 패널이 가리는 영역을 3D 카메라에 알려 준다 ──
  const showPanel = !!(panel || examOpen) && screen === 'game' && !busy
  const layout = useMemo(() => {
    if (screen !== 'game') return { insets: mobile ? { top: 0, bottom: vp.h * 0.5 } : { left: vp.w * 0.42 }, panelW: 0, sheetH: 0 }
    if (mobile) {
      const sheetH = showPanel ? Math.round(vp.h * (panel === 'workshop' && !examOpen ? 0.74 : 0.62)) : 0
      return { insets: { top: 56, bottom: showPanel ? sheetH + 62 : 62 + 54 }, sheetH, panelW: 0 }
    }
    const NAV = 96
    const wide = panel === 'workshop' && !examOpen
    const panelW = showPanel ? Math.round(wide ? Math.min(860, vp.w - NAV * 2 - 380) : Math.min(560, (vp.w - NAV * 2) * 0.52)) : 0
    return { insets: { left: NAV, right: NAV + (showPanel ? panelW + 16 : 0), top: 64, bottom: 72 }, panelW, sheetH: 0 }
  }, [screen, mobile, vp, showPanel, panel, examOpen])

  // ── 3D 장면 상태 ──
  let room = 'room'
  let action = 'idle'
  let place = jobPlace
  if (game && screen === 'game') {
    if (busy) {
      room = busy.room
      action = busy.action
      place = busy.place
    } else if (examOpen) {
      room = 'classroom'
      action = examPhase === 'done' ? 'sit' : 'exam'
    } else if (modal?.type === 'craft') {
      room = 'workshop'
      action = modal.device ? 'cheer' : 'idle'
    } else if (modal?.type === 'job') {
      room = 'job'
      place = (modal.jobId && JOB_PLACE[modal.jobId]) || jobPlace
      action = 'idle'
    } else if (panel) {
      room = PANEL_ROOM[panel]
      action =
        panel === 'workshop'
          ? Object.keys(game.bench).length
            ? 'work'
            : 'idle'
          : panel === 'shop'
            ? 'shop'
            : panel === 'research'
              ? 'study'
              : panel === 'mission'
                ? 'sit'
                : panel === 'job'
                  ? jobPlace === 'store'
                    ? 'hand'
                    : 'labor'
                  : 'idle'
    }
  }
  const equipped = game?.devices.find((d) => d.id === game.equipped) || game?.devices[0]

  // ── 행동 ──
  const doWork = (job) => {
    setPanel(null)
    setJobPlace(job.place)
    setBusy({ room: 'job', place: job.place, action: job.place === 'store' ? 'hand' : 'labor', label: job.name, from: game.hour, to: game.hour + job.hours })
    setTimeout(() => {
      act(E.doJob, job.id)
      setBusy(null)
      setPanel('job')
    }, 1600)
  }

  const doFocus = () => {
    if (!E.canFocus(game).ok) return
    setPanel(null)
    setBusy({ room: 'lab', action: 'study', label: '연구에 몰두하는 중', from: game.hour, to: game.hour + 2 })
    setTimeout(() => {
      act(E.focusResearch)
      setBusy(null)
      setPanel('research')
    }, 1400)
  }

  const doExam = (examId, deviceId) => {
    setExamPhase('run')
    act(E.takeExam, examId, deviceId)
  }

  const doSleep = async () => {
    if (busy || sleeping) return
    const left = E.hoursLeft(game)
    if (left >= 2 && !(await askConfirm(`아직 ${left}시간이 남았습니다. 오늘을 마치고 잘까요?`, { ok: '잠자기' }))) return
    setPanel(null)
    setSleeping({ day: game.day + 1 })
    setTimeout(() => {
      act(E.sleep)
    }, 900)
    setTimeout(() => setSleeping(null), 1700)
  }

  const closeModal = () => {
    const wasExam = modal?.type === 'exam'
    act(E.closeModal)
    if (wasExam) setPanel('mission')
  }

  const reset = async () => {
    if (!(await askConfirm('모든 진행 상황이 삭제됩니다. 정말 처음부터 다시 시작할까요?', { ok: '삭제하고 처음부터', danger: true }))) return
    clearGame()
    setGame(null)
    setPanel(null)
    setScreen('title')
  }

  // 메뉴 배지
  const badges = useMemo(() => {
    if (!game) return {}
    const b = {}
    const examsOpen = EXAMS.filter((e) => e.stage === game.stage && E.examStatus(game, e).ok).length
    if (examsOpen && game.devices.length) b.mission = examsOpen
    if (!game.research.active && RESEARCH.some((r) => E.researchStatus(game, r) === 'available' && game.money >= r.cost.money && game.rp >= r.cost.rp)) b.research = '!'
    if (E.advanceStatus(game)?.ok) b.growth = '!'
    return b
  }, [game])

  const sceneProps = {
    room,
    action,
    place,
    stage: game?.stage || 1,
    bench: game?.bench || {},
    size: game ? E.benchSize(game) : { w: 3, h: 3 },
    device: equipped,
    devices: game?.devices || [],
  }

  // ── 타이틀 ──
  if (screen === 'title' || !game) {
    const info = game ? `${game.player.name} · ${getStage(game.stage).name} · Lv.${game.level} · DAY ${game.day}` : null
    return (
      <div className="app title-mode">
        <Scene insets={layout.insets} room="room" action="idle" stage={game?.stage || 1} bench={{}} size={{ w: 3, h: 3 }} devices={game?.devices || []} />
        <TitleScreen
          hasSave={!!game}
          saveInfo={info}
          onContinue={() => {
            setScreen('game')
          }}
          onNew={(name) => {
            clearGame()
            setGame(E.newGame(name))
            setPanel(null)
            setScreen('game')
          }}
        />
        <DialogHost />
      </div>
    )
  }

  const panelProps = { game, act, onClose: () => setPanel(null), mobile }
  let panelEl = null
  if (examOpen) {
    panelEl = <ExamSheet m={{ ...modal, studentName: game.player.name }} onClose={closeModal} onPhase={setExamPhase} />
  } else if (panel === 'workshop') panelEl = <WorkshopPanel {...panelProps} />
  else if (panel === 'shop') panelEl = <ShopPanel {...panelProps} />
  else if (panel === 'job') panelEl = <JobPanel {...panelProps} onWork={doWork} onPreview={setJobPlace} />
  else if (panel === 'research') panelEl = <ResearchPanel {...panelProps} onFocus={doFocus} />
  else if (panel === 'mission') panelEl = <MissionPanel {...panelProps} onExam={doExam} onGo={(p) => setPanel(p)} />
  else if (panel === 'codex') panelEl = <CodexPanel {...panelProps} />
  else if (panel === 'growth') panelEl = <GrowthPanel {...panelProps} onReset={reset} />

  return (
    <div className={`app ${mobile ? 'mobile' : 'desktop'}`} style={{ '--panel-w': `${layout.panelW}px`, '--sheet-h': `${layout.sheetH}px` }}>
      <Scene insets={layout.insets} {...sceneProps} />
      <TopBar game={game} onMenu={openPanel} />
      {!mobile && <SideNav items={LEFT_MENU} side="left" panel={panel} onMenu={openPanel} badges={badges} />}
      {!mobile && <SideNav items={RIGHT_MENU} side="right" panel={panel} onMenu={openPanel} badges={badges} />}
      {showPanel && panelEl && <div className={`panel-slot ${mobile ? 'sheet' : 'side'} ${panel === 'workshop' && !examOpen ? 'wide' : ''}`}>{panelEl}</div>}
      {(!mobile || !showPanel) && <BottomBar game={game} onSleep={doSleep} onMenu={openPanel} compact={mobile} />}
      {mobile && <TabBar panel={panel} onMenu={openPanel} badges={badges} />}
      <Toasts log={game.log} paused={!!modal && modal.type !== 'exam'} x={mobile ? null : layout.insets.left + (vp.w - layout.insets.left - layout.insets.right) / 2} />

      {busy && (
        <div className="busy-card">
          <div className="small muted">작업 중</div>
          <b>{busy.label}</b>
          <div className="mono small">
            {fmtHour(busy.from)} → {fmtHour(busy.to)}
          </div>
          <div className="bar">
            <i className="run" />
          </div>
        </div>
      )}
      {sleeping && (
        <div className="sleep-overlay">
          <div className="mono">Zzz…</div>
          <div className="mono big">DAY {sleeping.day}</div>
        </div>
      )}

      {modal?.type === 'story' && <StoryModal game={game} onClose={closeModal} />}
      {modal?.type === 'job' && <JobModal m={modal} onClose={closeModal} />}
      {modal?.type === 'craft' && <CraftModal m={modal} onClose={closeModal} act={act} />}
      {modal?.type === 'event' && <EventModal m={modal} onClose={closeModal} />}
      {modal?.type === 'result' && <ResultModal m={modal} onClose={closeModal} />}
      <DialogHost />
    </div>
  )
}
