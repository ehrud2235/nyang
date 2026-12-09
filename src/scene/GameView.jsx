import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import Hall from './Hall.jsx'
import Student from './Student.jsx'
import { Teacher, VisionCone } from './Teacher.jsx'
import { SEATS, TEACHER, seatPos } from '../sim/constants.js'
import { inCone, dist, moveCircle, turnToward } from '../sim/geom.js'
import { textTex } from './textures.js'

const SEAT_POS = Array.from({ length: SEATS }, (_, i) => seatPos(i))
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')

// 자동 테스트용 (?debug): 화면 좌표 변환과 세션을 window에 노출
function DebugHook({ session, teacherLocal }) {
  const { camera, size } = useThree()
  useEffect(() => {
    window.__debug = {
      session,
      local: teacherLocal.current,
      project(x, y, z) {
        const v = new THREE.Vector3(x, y, z).project(camera)
        return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height]
      },
    }
  }, [session, teacherLocal, camera, size])
  return null
}

export default function GameView({ session, slow, notes, onNote, teacherLocal }) {
  const role = session.role
  const myRole = role === 'teacher' ? 'teacher' : role
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 36, position: [0, 14, -13.5], near: 0.5, far: 80 }} gl={{ antialias: true }}>
      <color attach="background" args={['#1d2129']} />
      <CameraRig />
      <hemisphereLight args={['#fff7ea', '#8c7a63', 0.95]} />
      <directionalLight
        position={[9, 13, -2]}
        intensity={1.6}
        color="#fff1d6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-bias={-0.0005}
      />
      <ambientLight intensity={0.25} />
      <Hall getView={() => session.getView()} />
      <Students session={session} slow={slow} notes={notes} />
      <TeacherRig session={session} teacherLocal={teacherLocal} />
      {myRole === 'teacher' && <TeacherControls session={session} local={teacherLocal} onNote={onNote} />}
      <AccuseRing session={session} />
      {myRole === 'teacher' && <HoverRing session={session} local={teacherLocal} />}
      {myRole === 'teacher' && <BlindOverlay local={teacherLocal} session={session} />}
      <RingPings session={session} slow={slow} />
      {DEBUG && <DebugHook session={session} teacherLocal={teacherLocal} />}
    </Canvas>
  )
}

function CameraRig() {
  const { camera, size } = useThree()
  useEffect(() => {
    const aspect = size.width / size.height
    // 좁은 화면에서는 뒤로 물러난다
    const k = aspect < 1.5 ? Math.min(1.9, 1.5 / aspect) : 1
    camera.position.set(0, 14.2 * k, -14.4 * k + 0.6)
    camera.lookAt(0, 0, 0.55)
    camera.updateProjectionMatrix()
  }, [camera, size])
  return null
}

function Students({ session, slow, notes }) {
  const role = session.role
  const reveal = slow?.phase === 'ended' || role === 'spectator'
  return SEAT_POS.map((p, i) => {
    const d = slow?.students?.[i]
    const own = role === 'student' && session.seat === i
    return (
      <Student
        key={i}
        seat={i}
        x={p.x}
        z={p.z}
        getLive={() => {
          const v = session.getView()
          const s = v?.students?.[i]
          if (own && s && v.me) return { ...s, ownPaper: v.me.pose === 'lap' && v.me.sheetLeft > 0 }
          return s
        }}
        slow={d}
        own={own}
        note={notes?.[i]}
        reveal={reveal}
      />
    )
  })
}

// 선생님 표시: 내가 선생님이면 내 로컬 위치(즉시 반응), 아니면 서버 위치를 부드럽게 보간
function TeacherRig({ session, teacherLocal }) {
  const smooth = useRef(null)
  const getState = useMemo(() => {
    return () => {
      const v = session.getView()
      if (!v) return null
      const T = v.teacher
      if (session.role === 'teacher' && teacherLocal.current.ready) {
        const L = teacherLocal.current
        return { ...T, x: L.x, z: L.z, angle: L.angle, walking: L.walking }
      }
      return smooth.current ? { ...T, ...smooth.current } : T
    }
  }, [session, teacherLocal])
  useFrame((_, dt) => {
    const v = session.getView()
    if (!v) return
    const T = v.teacher
    if (!smooth.current) smooth.current = { x: T.x, z: T.z, angle: T.angle }
    const s = smooth.current
    const k = session.kind === 'remote' ? 1 - Math.exp(-14 * Math.min(dt, 0.05)) : 1
    s.x += (T.x - s.x) * k
    s.z += (T.z - s.z) * k
    let da = T.angle - s.angle
    while (da > Math.PI) da -= Math.PI * 2
    while (da < -Math.PI) da += Math.PI * 2
    s.angle += da * k
  })
  return (
    <>
      <Teacher getState={getState} />
      <VisionCone getState={getState} strong={session.role === 'teacher'} />
    </>
  )
}

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
}

function TeacherControls({ session, local, onNote }) {
  const { camera, gl, raycaster, pointer } = useThree()
  const keys = useRef({})
  const mouse = useRef({ down: false, moved: false })
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  const boxes = useMemo(() => {
    const geo = new THREE.BoxGeometry(1.15, 1.7, 1.55)
    const mat = new THREE.MeshBasicMaterial({ visible: false })
    return SEAT_POS.map((p, i) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(p.x, 0.85, p.z - 0.25)
      m.userData.seat = i
      m.updateMatrixWorld()
      return m
    })
  }, [])

  useEffect(() => {
    const down = (e) => {
      const k = KEYMAP[e.code]
      if (k) {
        keys.current[k] = true
        e.preventDefault()
      }
      // 스페이스: 기습 재난 문자
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) session.teacher({ alert: true })
      }
    }
    const up = (e) => {
      const k = KEYMAP[e.code]
      if (k) keys.current[k] = false
      if (e.code === 'Space') e.preventDefault()
    }
    const blur = () => {
      keys.current = {}
      mouse.current.down = false
    }
    const el = gl.domElement
    const pd = (e) => {
      if (e.button === 0) mouse.current.down = true
      if (e.button === 2 && local.current.hover != null) onNote(local.current.hover)
    }
    const pu = (e) => {
      if (e.button === 0) mouse.current.down = false
    }
    const cm = (e) => e.preventDefault()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    el.addEventListener('pointerdown', pd)
    window.addEventListener('pointerup', pu)
    el.addEventListener('contextmenu', cm)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      el.removeEventListener('pointerdown', pd)
      window.removeEventListener('pointerup', pu)
      el.removeEventListener('contextmenu', cm)
    }
  }, [gl, local, onNote, session])

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.05)
    const v = session.getView()
    if (!v) return
    const L = local.current
    if (!L.ready) {
      L.x = v.teacher.x
      L.z = v.teacher.z
      L.angle = v.teacher.angle
      L.ready = true
    }
    const active = v.phase === 'exam' && v.teacher.alive
    // 이동 (화면 기준: 위 = 교실 뒤쪽 +z, 왼쪽 = +x)
    let mx = 0
    let mz = 0
    if (active) {
      if (keys.current.left) mx += 1
      if (keys.current.right) mx -= 1
      if (keys.current.up) mz += 1
      if (keys.current.down) mz -= 1
    }
    const len = Math.hypot(mx, mz)
    if (len > 0) {
      const p = moveCircle(L.x, L.z, (mx / len) * TEACHER.speed * dt, (mz / len) * TEACHER.speed * dt)
      L.x = p.x
      L.z = p.z
      L.walking = 1
    } else L.walking = 0
    // 시선: 마우스가 가리키는 바닥 지점
    raycaster.setFromCamera(pointer, camera)
    if (active && raycaster.ray.intersectPlane(plane, hit)) {
      if (Math.hypot(hit.x - L.x, hit.z - L.z) > 0.4) {
        const target = Math.atan2(hit.x - L.x, hit.z - L.z)
        L.angle = turnToward(L.angle, target, TEACHER.turnRate * dt)
      }
    }
    // 학생 위에 마우스
    const hits = raycaster.intersectObjects(boxes, false)
    let hover = null
    for (const h of hits) {
      const s = v.students[h.object.userData.seat]
      if (s && s.alive) {
        hover = h.object.userData.seat
        break
      }
    }
    L.hover = hover
    L.canAccuse = hover != null && inCone(L, SEAT_POS[hover].x, SEAT_POS[hover].z) && dist(L.x, L.z, SEAT_POS[hover].x, SEAT_POS[hover].z) <= TEACHER.catchRange
    const accuse = active && mouse.current.down && hover != null && L.canAccuse ? hover : null
    session.teacher({ x: L.x, z: L.z, angle: L.angle, accuse })
  })
  return null
}

function HoverRing({ session, local }) {
  const g = useRef()
  const mat = useRef()
  useFrame((state) => {
    const L = local.current
    const v = session.getView()
    if (!g.current) return
    if (L.hover == null || !v || v.phase === 'ended') {
      g.current.visible = false
      return
    }
    const p = SEAT_POS[L.hover]
    g.current.visible = true
    g.current.position.set(p.x, 0.035, p.z - 0.15)
    g.current.rotation.z = state.clock.elapsedTime * 1.2
    mat.current.color.set(L.canAccuse ? '#ff3b30' : '#c7cbd3')
    mat.current.opacity = L.canAccuse ? 0.95 : 0.6
  })
  return (
    <mesh ref={g} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}>
      <ringGeometry args={[0.7, 0.8, 40, 1, 0, Math.PI * 1.7]} />
      <meshBasicMaterial ref={mat} transparent depthWrite={false} />
    </mesh>
  )
}

function AccuseRing({ session }) {
  const g = useRef()
  const fg = useRef()
  const lastP = useRef(-1)
  useFrame(() => {
    const v = session.getView()
    const a = v?.teacher?.accuse
    if (!g.current) return
    if (!a) {
      g.current.visible = false
      return
    }
    const p = SEAT_POS[a.seat]
    g.current.visible = true
    g.current.position.set(p.x, 1.95, p.z)
    const prog = Math.max(0.01, a.p)
    if (Math.abs(prog - lastP.current) > 0.01) {
      fg.current.geometry.dispose()
      fg.current.geometry = new THREE.RingGeometry(0.22, 0.32, 36, 1, Math.PI / 2, -Math.PI * 2 * prog)
      lastP.current = prog
    }
  })
  return (
    <group ref={g} visible={false}>
      <group rotation={[0.75, Math.PI, 0]}>
        <mesh renderOrder={20}>
          <ringGeometry args={[0.22, 0.32, 36]} />
          <meshBasicMaterial color="#000" transparent opacity={0.4} depthTest={false} />
        </mesh>
        <mesh ref={fg} renderOrder={21}>
          <ringGeometry args={[0.22, 0.32, 36, 1, 0, 0.01]} />
          <meshBasicMaterial color="#ff3b30" depthTest={false} />
        </mesh>
      </group>
    </group>
  )
}

// 감독관 화면: 시야 밖 바닥을 어둡게 (시야 부채꼴만 뚫린 덮개)
function BlindOverlay({ local, session }) {
  const mesh = useRef()
  const last = useRef({ x: 1e9, z: 0, a: 0 })
  useFrame(() => {
    const L = local.current
    const v = session.getView()
    if (!mesh.current || !L.ready) return
    const show = v && v.phase === 'exam' && v.teacher.alive
    mesh.current.visible = !!show
    if (!show) return
    const p = last.current
    if (Math.abs(p.x - L.x) < 0.01 && Math.abs(p.z - L.z) < 0.01 && Math.abs(p.a - L.angle) < 0.005) return
    p.x = L.x
    p.z = L.z
    p.a = L.angle
    const shape = new THREE.Shape()
    shape.moveTo(-30, -30)
    shape.lineTo(30, -30)
    shape.lineTo(30, 30)
    shape.lineTo(-30, 30)
    shape.lineTo(-30, -30)
    const hole = new THREE.Path()
    const n = 28
    // 쉐이프는 XY 평면 → 바닥(XZ)으로 눕힐 때 y = -z
    hole.moveTo(L.x, -L.z)
    for (let i = n; i >= 0; i--) {
      const a = L.angle - TEACHER.coneHalf + (TEACHER.coneHalf * 2 * i) / n
      hole.lineTo(L.x + Math.sin(a) * TEACHER.coneRange, -(L.z + Math.cos(a) * TEACHER.coneRange))
    }
    hole.lineTo(L.x, -L.z)
    shape.holes.push(hole)
    mesh.current.geometry.dispose()
    mesh.current.geometry = new THREE.ShapeGeometry(shape)
  })
  return (
    <mesh ref={mesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} renderOrder={1} visible={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color="#0b0e14" transparent opacity={0.38} depthWrite={false} />
    </mesh>
  )
}

// 재난 문자에 숨긴 폰이 울린 곳: 따르릉(소리)은 거의 그 자리, 드르륵(진동)은 넓은 '이 근처'
function RingPings({ session, slow }) {
  const a = slow?.alert
  if (!a) return null
  return a.pings.map((p, i) => <RingPing key={`${a.id}:${i}`} p={p} session={session} />)
}

function RingPing({ p, session }) {
  const ring = p.mode === 'ring'
  const col = ring ? '#ff3b30' : '#a46bff'
  const w0 = useRef()
  const w1 = useRef()
  const w2 = useRef()
  const disc = useRef()
  const label = useRef()
  const tex = useMemo(
    () => textTex(ring ? '따르릉!' : '드르륵…', { w: 256, h: 96, font: '900 54px sans-serif', color: '#ffffff', bg: col, radius: 44 }),
    [ring, col],
  )
  useFrame((state) => {
    const v = session.getView()
    const t = v?.alert?.t ?? 0
    const dur = v?.alert?.dur ?? 1
    const fade = Math.max(0, Math.min(1, (dur - t) / 0.5, t / 0.15))
    ;[w0, w1, w2].forEach((w, i) => {
      if (!w.current) return
      const k = (t * (ring ? 1.2 : 0.75) + i / 3) % 1
      w.current.scale.setScalar(0.25 + k * p.r)
      w.current.material.opacity = (1 - k) * 0.85 * fade
    })
    if (disc.current) disc.current.material.opacity = (ring ? 0.16 : 0.2) * fade
    if (label.current) {
      const el = state.clock.elapsedTime
      label.current.position.y = 1.7 + Math.abs(Math.sin(el * (ring ? 9 : 5))) * 0.12
      label.current.position.x = ring ? 0 : Math.sin(el * 40) * 0.03
      label.current.material.opacity = fade
    }
  })
  return (
    <group position={[p.x, 0.05, p.z]}>
      <mesh ref={disc} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
        <circleGeometry args={[p.r, 48]} />
        <meshBasicMaterial color={col} transparent opacity={0.16} depthWrite={false} depthTest={false} />
      </mesh>
      {[w0, w1, w2].map((r, i) => (
        <mesh key={i} ref={r} rotation={[-Math.PI / 2, 0, 0]} renderOrder={7}>
          <ringGeometry args={[0.9, 1, 48]} />
          <meshBasicMaterial color={col} transparent opacity={0} depthWrite={false} depthTest={false} />
        </mesh>
      ))}
      <sprite ref={label} position={[0, 1.7, 0]} scale={[1.05, 0.39, 1]} renderOrder={30}>
        <spriteMaterial map={tex} transparent depthTest={false} />
      </sprite>
    </group>
  )
}
