// 작업대 배치(layout)를 그대로 3D 장치로 만든다. 계열마다 고유한 형태.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PART_MAP } from '../data/parts.js'
import { B, Cyl, Sph } from './prims.jsx'

function PartShape({ part, cell }) {
  const ref = useRef()
  const c = part.color
  const s = cell * 0.82
  useFrame((st) => {
    if (ref.current && part.cat === 'core') {
      ref.current.rotation.y = st.clock.elapsedTime * 0.8
      ref.current.position.y = s * 0.55 + Math.sin(st.clock.elapsedTime * 2) * s * 0.04
    }
  })
  switch (part.cat) {
    case 'memory':
      return (
        <group>
          <B p={[0, s * 0.12, 0]} s={[s * 0.8, s * 0.24, s * 0.6]} c={c} round={s * 0.06} />
          {[-0.25, 0, 0.25].map((x) => (
            <B key={x} p={[x * s, s * 0.04, s * 0.34]} s={[s * 0.08, s * 0.06, s * 0.1]} c="#5d5f66" />
          ))}
        </group>
      )
    case 'power':
      return (
        <group>
          <Cyl p={[0, s * 0.32, 0]} rt={s * 0.24} h={s * 0.64} c={c} />
          <Cyl p={[0, s * 0.68, 0]} rt={s * 0.08} h={s * 0.08} c="#d9d4c8" />
          <B p={[0, s * 0.3, s * 0.24]} s={[s * 0.28, s * 0.12, s * 0.02]} c="#2a2b30" shadow={false} />
        </group>
      )
    case 'stabilizer':
      return (
        <mesh position={[0, s * 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
          <torusGeometry args={[s * 0.3, s * 0.12, 10, 24]} />
          <meshLambertMaterial color={c} />
        </mesh>
      )
    case 'interface':
      return (
        <group>
          <B p={[0, s * 0.1, 0]} s={[s * 0.5, s * 0.2, s * 0.5]} c={c} round={s * 0.05} />
          <Cyl p={[0, s * 0.45, 0]} rt={s * 0.03} h={s * 0.6} c="#6b6d72" seg={8} />
          <Sph p={[0, s * 0.78, 0]} rad={s * 0.07} c={c} />
        </group>
      )
    case 'compute':
      return (
        <group>
          <B p={[0, s * 0.1, 0]} s={[s * 0.78, s * 0.2, s * 0.78]} c={c} round={s * 0.05} />
          {[-1, 0, 1].flatMap((i) =>
            [-1, 0, 1].map((j) => <Sph key={`${i}${j}`} p={[i * s * 0.22, s * 0.24, j * s * 0.22]} rad={s * 0.065} c="#ece6da" />),
          )}
        </group>
      )
    case 'core':
      return (
        <group ref={ref} position={[0, s * 0.55, 0]}>
          <mesh castShadow>
            <octahedronGeometry args={[s * 0.3, 0]} />
            <meshLambertMaterial color={c} flatShading />
          </mesh>
        </group>
      )
    case 'shell':
      return (
        <group>
          <B p={[0, s * 0.3, 0]} s={[s * 0.9, s * 0.6, s * 0.9]} c={c} round={s * 0.08} />
          <B p={[0, s * 0.61, 0]} s={[s * 0.6, s * 0.02, s * 0.6]} c="#2a2b30" shadow={false} />
        </group>
      )
    case 'software':
      return (
        <group>
          <B p={[0, s * 0.03, 0]} s={[s * 0.8, s * 0.06, s * 0.8]} c="#3a3c42" round={s * 0.02} />
          <B p={[0, s * 0.35, -s * 0.2]} r={[-0.3, 0, 0]} s={[s * 0.8, s * 0.55, s * 0.04]} c={c} round={s * 0.02} />
        </group>
      )
    default:
      return <B p={[0, s * 0.2, 0]} s={[s * 0.6, s * 0.4, s * 0.6]} c={c} />
  }
}

export default function DeviceModel({ layout = {}, w = 3, h = 3, cell = 0.22, position = [0, 0, 0], showGrid = false, bob = false }) {
  const group = useRef()
  useFrame((st) => {
    if (bob && group.current) group.current.position.y = position[1] + Math.abs(Math.sin(st.clock.elapsedTime * 3)) * 0.012
  })
  const entries = Object.entries(layout)
    .map(([k, id]) => {
      const [x, y] = k.split(',').map(Number)
      return { x, y, part: PART_MAP[id], k }
    })
    .filter((e) => e.part)
  const pos = (x, y) => [(x - (w - 1) / 2) * cell, 0, (y - (h - 1) / 2) * cell]
  const set = new Set(entries.map((e) => e.k))
  const wires = []
  for (const e of entries) {
    if (set.has(`${e.x + 1},${e.y}`)) wires.push({ a: pos(e.x, e.y), b: pos(e.x + 1, e.y), dir: 'h' })
    if (set.has(`${e.x},${e.y + 1}`)) wires.push({ a: pos(e.x, e.y), b: pos(e.x, e.y + 1), dir: 'v' })
  }
  return (
    <group ref={group} position={position}>
      {showGrid &&
        Array.from({ length: w * h }).map((_, i) => {
          const x = i % w
          const y = Math.floor(i / w)
          const p = pos(x, y)
          return <B key={i} p={[p[0], 0.002, p[2]]} s={[cell * 0.92, 0.004, cell * 0.92]} c="#86a48f" shadow={false} />
        })}
      {wires.map((wi, i) => (
        <B
          key={i}
          p={[(wi.a[0] + wi.b[0]) / 2, cell * 0.08, (wi.a[2] + wi.b[2]) / 2]}
          s={wi.dir === 'h' ? [cell * 0.5, cell * 0.05, cell * 0.05] : [cell * 0.05, cell * 0.05, cell * 0.5]}
          c="#3a3c42"
        />
      ))}
      {entries.map((e) => (
        <group key={e.k} position={pos(e.x, e.y)}>
          <PartShape part={e.part} cell={cell} />
        </group>
      ))}
    </group>
  )
}
