// 공간(디오라마)들. 단순한 기하학 구조, 차분한 색, 텍스처 없음.
import { Diorama, B, Cyl, Sph } from './prims.jsx'
import Character from './Character.jsx'
import DeviceModel from './DeviceModel.jsx'

const Window = ({ p, w = 1.3, h = 1.0, frame = '#efece4', glass = '#bcd0d8' }) => (
  <group position={p}>
    <B s={[w + 0.12, h + 0.12, 0.06]} c={frame} />
    <B p={[0, 0, 0.03]} s={[w, h, 0.02]} c={glass} shadow={false} />
    <B p={[0, 0, 0.05]} s={[0.04, h, 0.02]} c={frame} />
    <B p={[0, 0, 0.05]} s={[w, 0.04, 0.02]} c={frame} />
  </group>
)

const Clock = ({ p }) => (
  <group position={p}>
    <Cyl r={[Math.PI / 2, 0, 0]} rt={0.2} h={0.05} c="#efece4" />
    <B p={[0, 0.05, 0.03]} s={[0.02, 0.12, 0.01]} c="#2a2b30" shadow={false} />
    <B p={[0.04, 0, 0.03]} s={[0.09, 0.02, 0.01]} c="#2a2b30" shadow={false} />
  </group>
)

const Shelf = ({ p, w = 1.6, h = 1.6, d = 0.4, c = '#efebe2', items = [], rows = 3, rot = 0 }) => {
  const perRow = Math.max(1, Math.floor((w - 0.16) / 0.2))
  return (
    <group position={p} rotation={[0, rot, 0]}>
      {/* 뒤판, 옆판, 선반 */}
      <B p={[0, h / 2, -d / 2 + 0.02]} s={[w, h, 0.04]} c={c} />
      <B p={[-w / 2 + 0.02, h / 2, 0]} s={[0.04, h, d]} c={c} />
      <B p={[w / 2 - 0.02, h / 2, 0]} s={[0.04, h, d]} c={c} />
      <B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={c} />
      <B p={[0, 0.04, 0]} s={[w, 0.08, d]} c={c} />
      {Array.from({ length: rows }).map((_, r) => (
        <B key={r} p={[0, ((r + 1) * h) / (rows + 1) - 0.04, 0]} s={[w - 0.06, 0.03, d - 0.02]} c="#d9d3c6" />
      ))}
      {items.map((it, i) => {
        const row = Math.floor(i / perRow) % rows
        const col = i % perRow
        const ih = it.h || 0.14
        const y = ((row + 1) * h) / (rows + 1) - 0.025 + ih / 2
        return <B key={i} p={[-w / 2 + 0.17 + col * 0.2, y, 0.02]} s={[0.14, ih, 0.2]} c={it.c} round={0.015} />
      })}
    </group>
  )
}

const productColors = ['#c99a92', '#d6a33e', '#8aa595', '#7d99b3', '#988db5', '#c4664b', '#e3c66a', '#a7a196', '#d79aa3', '#9bb6c9']
const products = (n, seed = 1) =>
  Array.from({ length: n }).map((_, i) => ({ c: productColors[(i * 7 + seed * 3) % productColors.length], h: 0.1 + ((i * 13 + seed) % 5) * 0.025 }))

const Desk = ({ p, rot = 0, w = 1.1, d = 0.6, c = '#b39270', h = 0.72 }) => (
  <group position={p} rotation={[0, rot, 0]}>
    <B p={[0, h, 0]} s={[w, 0.05, d]} c={c} round={0.015} />
    {[
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].map(([sx, sz], i) => (
      <B key={i} p={[sx * (w / 2 - 0.05), h / 2, sz * (d / 2 - 0.05)]} s={[0.04, h, 0.04]} c="#6b6d72" />
    ))}
  </group>
)

const Chair = ({ p, rot = 0, c = '#8d9aa3' }) => (
  <group position={p} rotation={[0, rot, 0]}>
    <B p={[0, 0.42, 0]} s={[0.4, 0.04, 0.38]} c={c} round={0.01} />
    <B p={[0, 0.66, -0.18]} s={[0.4, 0.34, 0.03]} c={c} round={0.01} />
    {[
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].map(([sx, sz], i) => (
      <B key={i} p={[sx * 0.17, 0.21, sz * 0.16]} s={[0.03, 0.42, 0.03]} c="#5d5f66" />
    ))}
  </group>
)

const Lamp = ({ p }) => (
  <group position={p}>
    <Cyl p={[0, 0.02, 0]} rt={0.09} h={0.04} c="#3a3c42" />
    <Cyl p={[0, 0.2, 0]} rt={0.012} h={0.36} c="#3a3c42" seg={8} />
    <Cyl p={[0.05, 0.38, 0]} r={[0, 0, -0.9]} rt={0.04} rb={0.1} h={0.12} c="#c4664b" />
  </group>
)

const Plant = ({ p }) => (
  <group position={p}>
    <Cyl p={[0, 0.12, 0]} rt={0.12} rb={0.09} h={0.24} c="#c98a5a" />
    <Sph p={[0, 0.36, 0]} rad={0.18} s={[1, 1.2, 1]} c="#8aa595" />
  </group>
)

// ─────────────────────────────────────────
export function Bedroom({ stage, action, devices }) {
  const shown = devices.slice(0, 3)
  return (
    <Diorama wall="#e4dccb" wall2="#ddd3bf" floor="#cdb998" base="#b6a587">
      <Window p={[0.6, 1.9, -2.72]} />
      {/* 침대 */}
      <group position={[-2.4, 0, -1.4]}>
        <B p={[0, 0.2, 0]} s={[1.3, 0.4, 2.2]} c="#b39270" round={0.04} />
        <B p={[0, 0.46, 0.15]} s={[1.24, 0.14, 1.9]} c="#8fa7b8" round={0.06} />
        <B p={[0, 0.5, -0.82]} s={[0.9, 0.14, 0.38]} c="#efece4" round={0.07} />
        <B p={[0, 0.6, -1.06]} s={[1.3, 0.8, 0.08]} c="#a07f5f" round={0.02} />
      </group>
      {/* 책상 */}
      <Desk p={[2.0, 0, -2.2]} w={1.6} d={0.7} />
      <Chair p={[2.0, 0, -1.6]} rot={Math.PI} />
      <Lamp p={[2.6, 0.745, -2.35]} />
      <B p={[1.6, 0.8, -2.25]} s={[0.4, 0.08, 0.3]} c="#e9e3d6" />
      {/* 포스터(아무것도 그려져 있지 않음) */}
      <B p={[2.3, 2.0, -2.73]} s={[0.7, 0.9, 0.02]} c="#efece4" />
      <B p={[2.3, 2.05, -2.71]} s={[0.4, 0.4, 0.01]} c="#c4664b" shadow={false} />
      {/* 발명품 선반 */}
      <group position={[-3.47, 1.55, 0.6]}>
        <B s={[0.36, 0.04, 1.6]} c="#a07f5f" />
        {shown.map((d, i) => (
          <DeviceModel key={d.id} layout={d.layout} w={4} h={4} cell={0.07} position={[0.02, 0.03, -0.5 + i * 0.5]} />
        ))}
      </group>
      <B p={[0.4, 0.025, 0.6]} s={[2.4, 0.01, 1.6]} c="#c4664b" shadow={false} />
      <Plant p={[-2.9, 0, 1.9]} />
      <Character stage={stage} action={action} position={[0.4, 0, 0.5]} rotation={-0.25} />
    </Diorama>
  )
}

export function Workshop({ stage, action, bench, size }) {
  const cell = Math.min(0.26, 1.6 / Math.max(size.w, size.h))
  return (
    <Diorama wall="#d8d5cc" wall2="#cfccc2" floor="#bdb4a3" base="#a59c8b">
      {/* 타공판 */}
      <group position={[0, 1.95, -2.7]}>
        <B s={[2.6, 1.2, 0.04]} c="#c9b48f" />
        {Array.from({ length: 60 }).map((_, i) => (
          <B key={i} p={[-1.2 + (i % 12) * 0.22, -0.5 + Math.floor(i / 12) * 0.25, 0.03]} s={[0.025, 0.025, 0.01]} c="#8f7b5c" shadow={false} />
        ))}
        <B p={[-0.8, 0.1, 0.06]} r={[0, 0, 0.6]} s={[0.06, 0.55, 0.04]} c="#6b6d72" />
        <B p={[-0.2, 0.05, 0.06]} s={[0.35, 0.08, 0.04]} c="#c4664b" />
        <B p={[-0.2, -0.15, 0.06]} s={[0.05, 0.35, 0.04]} c="#a07f5f" />
        <Cyl p={[0.5, 0, 0.08]} r={[Math.PI / 2, 0, 0]} rt={0.18} h={0.06} c="#d6a33e" />
        <B p={[0.95, 0.1, 0.06]} r={[0, 0, -0.4]} s={[0.05, 0.6, 0.04]} c="#7d99b3" />
      </group>
      {/* 작업대 */}
      <group position={[0, 0, 0.15]}>
        <B p={[0, 0.8, 0]} s={[2.4, 0.1, 1.3]} c="#a07f5f" round={0.02} />
        <B p={[0, 0.857, 0]} s={[2.0, 0.012, 1.1]} c="#7c9c86" shadow={false} />
        {[
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].map(([sx, sz], i) => (
          <B key={i} p={[sx * 1.1, 0.4, sz * 0.55]} s={[0.08, 0.8, 0.08]} c="#6b6d72" />
        ))}
        <B p={[0, 0.25, 0]} s={[2.2, 0.04, 1.1]} c="#8f7b5c" />
        <DeviceModel layout={bench} w={size.w} h={size.h} cell={cell} position={[0, 0.866, 0.05]} showGrid />
        <Lamp p={[0.95, 0.85, -0.45]} />
      </group>
      {/* 선반과 상자 */}
      <Shelf p={[-3.15, 0, -1.0]} rot={Math.PI / 2} w={1.8} h={1.8} items={products(12, 2)} />
      <B p={[2.7, 0.25, -2.1]} s={[0.6, 0.5, 0.5]} c="#c49a6c" round={0.02} />
      <B p={[2.75, 0.7, -2.15]} s={[0.45, 0.4, 0.4]} c="#b98c5e" round={0.02} />
      <Character stage={stage} action={action} position={[0, 0, -0.95]} rotation={0} />
    </Diorama>
  )
}

export function Shop({ stage, action }) {
  return (
    <Diorama wall="#e9dfcf" wall2="#e2d6c2" floor="#cbbfa8" base="#b3a68e">
      {/* 간판 */}
      <B p={[0.4, 2.85, -2.68]} s={[2.4, 0.4, 0.06]} c="#7d99b3" />
      <B p={[0.4, 2.85, -2.64]} s={[1.6, 0.12, 0.02]} c="#efece4" shadow={false} />
      <Shelf p={[-0.6, 0, -2.4]} w={1.8} h={2.0} rows={4} items={products(32, 1)} />
      <Shelf p={[1.4, 0, -2.4]} w={1.8} h={2.0} rows={4} items={products(32, 4)} />
      <Shelf p={[-3.15, 0, -0.6]} rot={Math.PI / 2} w={1.8} h={1.6} items={products(24, 7)} />
      {/* 계산대 + 사장님(무표정 마네킹) */}
      <group position={[2.4, 0, 0.6]}>
        <B p={[0, 0.45, 0]} s={[0.7, 0.9, 1.5]} c="#efebe2" round={0.03} />
        <B p={[0, 0.92, 0]} s={[0.74, 0.04, 1.54]} c="#a07f5f" />
        <B p={[0, 1.0, 0.4]} s={[0.3, 0.12, 0.25]} c="#3a3c42" round={0.02} />
        <Character variant="npc" position={[0.6, 0, -0.1]} rotation={-Math.PI / 2} action="idle" seed={2} />
      </group>
      {/* 뽑기 기계 */}
      <group position={[-2.6, 0, 1.6]}>
        <B p={[0, 0.5, 0]} s={[0.5, 1.0, 0.5]} c="#c4664b" round={0.04} />
        <Sph p={[0, 1.22, 0]} rad={0.28} c="#e8eef0" />
      </group>
      <Character stage={stage} action={action} position={[0.2, 0, 0.3]} rotation={0.15} />
    </Diorama>
  )
}

export function Lab({ stage, action }) {
  return (
    <Diorama wall="#dfe1da" wall2="#d4d7cf" floor="#c7c1b2" base="#aea898">
      {/* 칠판과 의미 없는 수식 */}
      <group position={[0.2, 1.75, -2.7]}>
        <B s={[3.2, 1.4, 0.06]} c="#a07f5f" />
        <B p={[0, 0, 0.035]} s={[3.0, 1.2, 0.02]} c="#3f5a4c" shadow={false} />
        {[
          [-1.0, 0.35, 0.8],
          [-0.9, 0.15, 1.0],
          [-1.1, -0.1, 0.6],
          [0.6, 0.3, 0.9],
          [0.5, 0.05, 0.5],
          [0.8, -0.25, 0.7],
          [-0.2, -0.35, 0.4],
        ].map(([x, y, w], i) => (
          <B key={i} p={[x, y, 0.05]} s={[w, 0.03, 0.01]} c="#e8e6dc" shadow={false} />
        ))}
        <mesh position={[0.05, 0.1, 0.05]}>
          <torusGeometry args={[0.2, 0.015, 6, 24]} />
          <meshBasicMaterial color="#e8e6dc" />
        </mesh>
        <B p={[0.05, 0.1, 0.05]} r={[0, 0, 0.8]} s={[0.5, 0.03, 0.01]} c="#e8e6dc" shadow={false} />
      </group>
      {/* 책장 */}
      <Shelf p={[-3.15, 0, -0.8]} rot={Math.PI / 2} w={2.2} h={2.2} rows={4} c="#b39270" items={products(40, 5).map((x) => ({ ...x, h: 0.22 }))} />
      {/* 실험 책상 */}
      <Desk p={[1.6, 0, -0.6]} w={1.6} d={0.8} c="#e9e5dc" />
      <Cyl p={[1.2, 0.86, -0.7]} rt={0.07} rb={0.1} h={0.22} c="#bcd0d8" />
      <Cyl p={[1.45, 0.83, -0.5]} rt={0.05} h={0.16} c="#8aa595" />
      <group position={[2.0, 0.77, -0.6]}>
        <B p={[0, 0.03, 0]} s={[0.36, 0.05, 0.26]} c="#c4664b" />
        <B p={[0, 0.08, 0]} s={[0.34, 0.05, 0.25]} c="#7d99b3" />
        <B p={[0, 0.13, 0]} s={[0.32, 0.05, 0.24]} c="#e3c66a" />
      </group>
      <Plant p={[2.9, 0, -2.2]} />
      <Character stage={stage} action={action} position={[-0.2, 0, -0.2]} rotation={0.25} />
    </Diorama>
  )
}

export function Classroom({ stage, action, device }) {
  const seats = [
    [-1.6, -1.6],
    [0.2, -1.6],
    [2.0, -1.6],
    [-1.6, -0.1],
    [2.0, -0.1],
  ]
  return (
    <Diorama wall="#e3e0d2" wall2="#dcd8c8" floor="#b89f7f" base="#9f8a6d">
      <Clock p={[0.2, 2.6, -2.7]} />
      <Window p={[-1.6, 1.8, -2.72]} w={1.2} />
      <Window p={[2.0, 1.8, -2.72]} w={1.2} />
      {/* 왼쪽 벽 칠판 */}
      <group position={[-3.48, 1.7, 0.2]} rotation={[0, Math.PI / 2, 0]}>
        <B s={[3.0, 1.2, 0.06]} c="#a07f5f" />
        <B p={[0, 0, 0.035]} s={[2.8, 1.0, 0.02]} c="#3f5a4c" shadow={false} />
        <B p={[-0.6, 0.2, 0.05]} s={[1.0, 0.04, 0.01]} c="#e8e6dc" shadow={false} />
        <B p={[-0.7, 0.0, 0.05]} s={[0.8, 0.04, 0.01]} c="#e8e6dc" shadow={false} />
      </group>
      {seats.map(([x, z], i) => (
        <group key={i}>
          <Desk p={[x, 0, z + 0.45]} w={0.9} d={0.5} c="#c9b48f" />
          <B p={[x, 0.76, z + 0.45]} s={[0.36, 0.005, 0.26]} c="#f4f1ea" shadow={false} />
          <Chair p={[x, 0, z]} />
          <Character variant="npc" position={[x, 0, z + 0.02]} action="exam" seed={i + 1} scale={0.97} />
        </group>
      ))}
      {/* 주인공 자리 */}
      <Desk p={[0.2, 0, 0.35]} w={0.9} d={0.5} c="#c9b48f" />
      <B p={[0.05, 0.76, 0.35]} s={[0.36, 0.005, 0.26]} c="#f4f1ea" shadow={false} />
      <Chair p={[0.2, 0, -0.1]} />
      {device && <DeviceModel layout={device.layout} w={4} h={4} cell={0.06} position={[0.48, 0.745, 0.35]} bob={action === 'exam'} />}
      <Character stage={stage} action={action} position={[0.2, 0, -0.08]} holding="pencil" />
      {/* 감독 선생님 (조는 중) */}
      <Character variant="npc" position={[-2.6, 0, 1.7]} rotation={0.5} action="doze" seed={9} scale={1.12} />
    </Diorama>
  )
}

export function JobPlace({ stage, action, place }) {
  if (place === 'cafe') {
    return (
      <Diorama wall="#e6d9c6" wall2="#ddcdb6" floor="#a88b6c" base="#8f7559">
        <Window p={[1.4, 1.8, -2.72]} w={1.8} />
        <B p={[-1.6, 2.4, -2.68]} s={[1.4, 0.36, 0.05]} c="#5f4c3e" />
        <B p={[-1.6, 2.4, -2.64]} s={[0.9, 0.08, 0.02]} c="#efece4" shadow={false} />
        <group position={[-0.4, 0, -1.2]}>
          <B p={[0, 0.5, 0]} s={[3.0, 1.0, 0.7]} c="#6f5a48" round={0.03} />
          <B p={[0, 1.02, 0]} s={[3.06, 0.05, 0.76]} c="#e9e3d6" />
          {/* 종이컵 탑 */}
          {Array.from({ length: 6 }).map((_, i) => (
            <Cyl key={i} p={[-0.9 + (i % 3) * 0.14, 1.12 + Math.floor(i / 3) * 0.17, 0.05]} rt={0.06} rb={0.045} h={0.16} c="#f4f1ea" />
          ))}
          <B p={[0.9, 1.25, -0.05]} s={[0.4, 0.42, 0.36]} c="#3a3c42" round={0.03} />
        </group>
        {[
          [1.6, 1.0],
          [-2.0, 1.4],
        ].map(([x, z], i) => (
          <group key={i} position={[x, 0, z]}>
            <Cyl p={[0, 0.7, 0]} rt={0.4} h={0.04} c="#e9e3d6" />
            <Cyl p={[0, 0.35, 0]} rt={0.04} h={0.7} c="#3a3c42" />
            <Cyl p={[0, 0.76, 0]} rt={0.05} rb={0.04} h={0.1} c="#f4f1ea" />
          </group>
        ))}
        <Plant p={[2.9, 0, -2.2]} />
        <Character stage={stage} action={action} position={[-0.3, 0, -0.45]} rotation={0} />
      </Diorama>
    )
  }
  if (place === 'logistics') {
    return (
      <Diorama wall="#d9d4c8" wall2="#cfc9bc" floor="#b8b3a8" base="#9d988c">
        <B p={[0, 2.6, -2.69]} s={[5.0, 0.3, 0.04]} c="#d6a33e" />
        {/* 컨베이어 */}
        <group position={[0.2, 0, -1.4]}>
          <B p={[0, 0.55, 0]} s={[4.8, 0.12, 0.8]} c="#5d5f66" />
          <B p={[0, 0.62, 0]} s={[4.7, 0.02, 0.7]} c="#3a3c42" shadow={false} />
          {[-1.8, -0.4, 1.2].map((x, i) => (
            <B key={i} p={[x, 0.82, 0]} s={[0.5, 0.38, 0.45]} c="#c49a6c" round={0.02} />
          ))}
          {[-2.2, 0, 2.2].map((x, i) => (
            <B key={i} p={[x, 0.27, 0]} s={[0.08, 0.55, 0.6]} c="#6b6d72" />
          ))}
        </group>
        {/* 상자 더미 */}
        {[
          [-2.6, 0, 1.4],
          [-2.0, 0, 1.6],
          [-2.4, 0.5, 1.5],
          [2.6, 0, 1.2],
          [2.6, 0.5, 1.2],
          [2.0, 0, 1.6],
        ].map(([x, y, z], i) => (
          <B key={i} p={[x, y + 0.25, z]} s={[0.55, 0.5, 0.5]} c={i % 2 ? '#b98c5e' : '#c49a6c'} round={0.02} />
        ))}
        <Character stage={stage} action={action} position={[0.2, 0, 0.3]} rotation={0} />
        <B p={[0.2, 0.92, 0.62]} s={[0.42, 0.32, 0.32]} c="#c49a6c" round={0.02} />
      </Diorama>
    )
  }
  if (place === 'odd') {
    return (
      <Diorama wall="#d6d0c2" wall2="#ccc5b5" floor="#b9b4a6" base="#9d988b">
        {/* 아파트 벽면 */}
        {[-1.6, 0.4, 2.2].map((x, i) => (
          <Window key={i} p={[x, 2.2, -2.72]} w={1.0} h={0.7} />
        ))}
        {/* 분리수거함 */}
        {['#7d99b3', '#8aa595', '#d6a33e', '#c99a92'].map((c, i) => (
          <group key={i} position={[-1.8 + i * 1.05, 0, -1.9]}>
            <B p={[0, 0.5, 0]} s={[0.85, 1.0, 0.7]} c={c} round={0.04} />
            <B p={[0, 1.02, 0]} s={[0.88, 0.05, 0.73]} c="#3a3c42" />
          </group>
        ))}
        <Sph p={[2.3, 0.25, 0.9]} rad={0.3} s={[1, 0.8, 1]} c="#f0ebe0" />
        <Sph p={[2.6, 0.2, 1.3]} rad={0.24} s={[1, 0.8, 1]} c="#e9e3d6" />
        <Character stage={stage} action={action} position={[0.0, 0, 0.3]} rotation={0} />
        <B p={[0.0, 0.92, 0.62]} s={[0.4, 0.3, 0.3]} c="#efece4" round={0.04} />
      </Diorama>
    )
  }
  // 편의점 앞
  return (
    <Diorama wall="#dfe3df" wall2="#d5dad5" floor="#cfd3cf" base="#adb2ad">
      <B p={[0.3, 2.75, -2.66]} s={[5.6, 0.3, 0.1]} c="#7d99b3" />
      <B p={[0.3, 2.55, -2.66]} s={[5.6, 0.08, 0.1]} c="#d6a33e" />
      <B p={[-1.0, 1.25, -2.7]} s={[2.4, 1.9, 0.04]} c="#c5d6dc" shadow={false} />
      <B p={[1.9, 1.15, -2.7]} s={[1.1, 2.3, 0.04]} c="#b5c9d0" shadow={false} />
      <Shelf p={[-1.0, 0, -2.45]} w={2.0} h={1.6} items={products(24, 3)} />
      <Shelf p={[-3.15, 0, -0.4]} rot={Math.PI / 2} w={1.6} h={1.5} items={products(18, 6)} />
      {/* 입간판 */}
      <group position={[2.2, 0, 0.6]} rotation={[0, -0.4, 0]}>
        <B p={[0, 0.5, 0]} r={[0.12, 0, 0]} s={[0.6, 1.0, 0.04]} c="#efece4" />
        <B p={[0, 0.65, 0.04]} r={[0.12, 0, 0]} s={[0.4, 0.12, 0.01]} c="#c4664b" shadow={false} />
      </group>
      <Character stage={stage} action={action} position={[0.2, 0, 0.3]} rotation={0.1} />
      <B p={[-0.05, 0.86, 0.55]} s={[0.22, 0.12, 0.3]} c="#f4f1ea" round={0.01} />
    </Diorama>
  )
}
