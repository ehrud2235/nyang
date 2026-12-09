// 학생 캐릭터. AI든 인간이든 생김새·동작이 완전히 같다.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { textTex } from './textures.js'

const FOG = new THREE.Color('#5d6578')
const GREY = new THREE.Color('#9a9a9a')
const HAIRS = ['#2a211c', '#3a2a20', '#1d1a19', '#4a3426', '#2f2622']
const SKINS = ['#f1d3b8', '#e8c4a2', '#f3dcc6', '#dcb38f']

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
// 책상 윗면(0.74) + 팔 두께. 팔꿈치·손을 이 높이에 얹으면 책상 위에 놓인 것처럼 보인다
const DESK_Y = 0.8

// 팔을 책상 위에 얹는다: 상체 기울기에 맞춰 팔꿈치 높이 ye, 손 높이 yh 가 되도록 어깨·팔꿈치 각을 푼다.
// sz = 팔꿈치를 옆으로 벌리는 정도, ez = 아래팔을 안쪽으로 모으는 정도 (왼팔 음수 / 오른팔 양수가 안쪽)
// back = 손이 팔꿈치보다 몸 쪽으로 (턱 괴기처럼 아래팔을 세워 접을 때)
function onDesk(P, side, sz, ez, ye = DESK_Y, yh = DESK_Y, back = false) {
  const tX = P.torsoX
  const sgn = side === 'l' ? 1 : -1
  const ys = 0.5 + (sgn * 0.215 * Math.sin(P.torsoZ) + 0.42 * Math.cos(P.torsoZ)) * Math.cos(tX)
  const p = -Math.acos(clamp((ys - ye) / (0.27 * Math.cos(sz)), -1, 1))
  const c = Math.sin(sz) * Math.sin(ez) * Math.cos(p)
  const q = Math.acos(clamp((c - (yh - ye) / 0.25) / Math.cos(ez), -1, 1))
  const e = (back ? q - Math.PI * 2 : -q) - p
  P[side + 'Sx'] = p - tX
  P[side + 'Sz'] = sz
  P[side + 'E'] = e
  P[side + 'Ez'] = ez
}

// 관절 목표값
function poseTargets(pose, t, seed) {
  const P = {
    torsoX: 0.22, torsoY: 0, torsoZ: 0, headX: 0.5, headY: 0, headZ: 0, eyeX: 0, eyeY: 0,
    lSx: 0, lSz: 0, lE: 0, lEz: 0, rSx: 0, rSz: 0, rE: 0, rEz: 0, mouth: 0, pen: 1, paper: 0, phone: 0,
  }
  // 기본: 양팔 다 책상 위 (포즈마다 상체를 정한 뒤 다시 맞춘다)
  let left = true
  let right = true
  const s = Math.sin
  switch (pose) {
    case 'write':
      // 시험지 위에 펜 쥔 오른손, 왼손은 종이 귀퉁이를 누른다
      P.torsoX = 0.3
      P.headX = 0.48 + s(t * 0.7 + seed) * 0.04
      P.headZ = s(t * 0.5 + seed) * 0.05
      P.eyeY = -0.012
      onDesk(P, 'l', 0.24, -0.85)
      onDesk(P, 'r', -0.24, 0.62 + s(t * 7 + seed) * 0.07 + s(t * 13 + seed) * 0.03, DESK_Y, DESK_Y + 0.008 + s(t * 11 + seed) * 0.008)
      left = right = false
      break
    case 'lookL':
      P.torsoX = 0.14
      P.torsoY = -0.22
      P.torsoZ = 0.14
      P.headY = -1.0
      P.headX = 0.2
      P.headZ = -0.08
      P.eyeX = -0.022
      P.eyeY = -0.01
      break
    case 'lookR':
      P.torsoX = 0.14
      P.torsoY = 0.22
      P.torsoZ = -0.14
      P.headY = 1.0
      P.headX = 0.2
      P.headZ = 0.08
      P.eyeX = 0.022
      P.eyeY = -0.01
      break
    case 'lap':
      // 무릎 위 커닝페이퍼: 손이 책상 밑으로 내려간다 (이게 티 나는 부분)
      P.torsoX = -0.08
      P.headX = 1.05
      P.lSx = -0.25
      P.lSz = 0.12
      P.lE = -0.75
      P.rSx = -0.3
      P.rSz = -0.12
      P.rE = -0.7
      P.eyeY = -0.015
      P.paper = 1
      left = right = false
      break
    case 'phone':
      // 책상 아래로 폰을 숨겨 들고 내려다본다
      P.torsoX = 0.06
      P.headX = 1.12
      P.lSx = -0.42
      P.lSz = 0.22
      P.lE = -1.05
      P.rSx = -0.42
      P.rSz = -0.22
      P.rE = -1.05
      P.eyeY = -0.016
      P.pen = 0
      P.phone = 1
      left = right = false
      break
    case 'palm':
      // 왼손바닥을 얼굴 앞에 들고 들여다본다
      P.torsoX = 0.16
      P.headX = 0.3
      P.headY = -0.12
      onDesk(P, 'l', 0.12, -0.6, DESK_Y, 0.97)
      P.eyeY = -0.012
      P.eyeX = -0.006
      left = false
      break
    case 'chin':
      // 팔꿈치를 책상에 세우고 턱을 괸다
      P.torsoX = 0.42
      P.headX = -0.12
      P.headZ = 0.12
      onDesk(P, 'r', -0.05, 0.85, DESK_Y, 0.93, true)
      P.pen = 0
      right = false
      break
    case 'scratch':
      P.torsoX = 0.15
      P.headX = 0.3
      P.headZ = -0.08
      P.rSx = -2.55 + s(t * 16) * 0.08
      P.rSz = 0.2
      P.rE = -1.9 + s(t * 16) * 0.12
      P.pen = 0
      right = false
      break
    case 'stretch': {
      P.torsoX = -0.12
      P.headX = -0.32
      P.lSx = -2.95
      P.lSz = 0.3
      P.lE = -0.25
      P.rSx = -2.95
      P.rSz = -0.3
      P.rE = -0.25
      P.pen = 0
      P.eyeY = 0.01
      left = right = false
      break
    }
    case 'yawn':
      P.torsoX = 0.02
      P.headX = -0.28
      // 오른손으로 입을 가린다
      P.rSx = -1.8
      P.rSz = 0.3
      P.rE = -1.25
      P.rEz = 0.5
      P.mouth = 1
      P.pen = 0
      right = false
      break
    case 'lookUp':
      P.torsoX = 0.1
      P.headX = -0.32
      P.eyeY = 0.014
      break
    case 'dead':
      P.torsoX = 0.95
      P.headX = 0.25
      P.headZ = 0.4
      P.lSx = -1.35
      P.lSz = 0.1
      P.lE = -0.15
      P.rSx = -1.35
      P.rSz = -0.1
      P.rE = -0.15
      P.pen = 0
      left = right = false
      break
  }
  // 나머지 팔은 책상 위에 편하게 얹는다 (아래팔을 살짝 안으로 모아서).
  // 몸을 비틀어도 손은 종이 근처에 그대로 있도록 비튼 만큼 아래팔을 반대로 돌린다
  const twist = -P.torsoY * 1.4
  if (left) onDesk(P, 'l', 0.2, -0.42 + twist)
  if (right) onDesk(P, 'r', -0.2, 0.42 + twist)
  return P
}

const KEYS = Object.keys(poseTargets('write', 0, 0))

export default function Student({ seat, x, z, getLive, slow, own, note, reveal, showLabel = true }) {
  const seed = seat * 1.731
  const hairCol = HAIRS[(seat * 7) % HAIRS.length]
  const skinCol = SKINS[(seat * 5 + 2) % SKINS.length]
  const style = (seat * 11 + 3) % 3
  const R = {
    torso: useRef(), head: useRef(), eyes: useRef(), lS: useRef(), lE: useRef(), rS: useRef(), rE: useRef(),
    mouth: useRef(), pen: useRef(), paper: useRef(), phone: useRef(), xeyes: useRef(), root: useRef(),
  }
  const J = useRef(null)
  const dim = useRef(0)
  const prevVis = useRef(true)

  const mats = useMemo(() => {
    const m = {
      blazer: new THREE.MeshStandardMaterial({ color: '#2d3a57', roughness: 0.85 }),
      shirt: new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.9 }),
      skin: new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.8 }),
      hair: new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.9 }),
      pants: new THREE.MeshStandardMaterial({ color: '#3a3f4a', roughness: 0.9 }),
      tie: new THREE.MeshStandardMaterial({ color: '#a8323a', roughness: 0.7 }),
    }
    for (const k in m) m[k].userData.base = m[k].color.clone()
    return m
  }, [hairCol, skinCol])

  const ink = useMemo(() => new THREE.MeshBasicMaterial({ color: '#1a1a1a' }), [])

  useFrame((state, dt) => {
    dt = Math.min(dt, 0.05)
    const t = state.clock.elapsedTime
    const data = getLive()
    const pose = data ? data.pose : 'write'
    const target = poseTargets(pose, t, seed)
    const vis = data ? data.vis !== false : true
    let k = 1 - Math.exp(-13 * dt)
    // 선생님 시야에 막 들어온 학생은 이미 그 자세로 보인다 (가짜 전환 연출 방지)
    if (vis && !prevVis.current) k = 1
    prevVis.current = vis
    if (!J.current) {
      J.current = { ...target }
      k = 1
    }
    const j = J.current
    for (const key of KEYS) j[key] += (target[key] - j[key]) * k
    const breathe = Math.sin(t * 1.7 + seed) * 0.012
    R.torso.current.rotation.set(j.torsoX + breathe, j.torsoY, j.torsoZ, 'YXZ')
    R.head.current.rotation.set(j.headX, j.headY, j.headZ, 'YXZ')
    R.eyes.current.position.set(j.eyeX, 0.205 + j.eyeY, 0)
    R.lS.current.rotation.set(j.lSx, 0, j.lSz)
    R.lE.current.rotation.set(j.lE, 0, j.lEz)
    R.rS.current.rotation.set(j.rSx, 0, j.rSz)
    R.rE.current.rotation.set(j.rE, 0, j.rEz)
    R.mouth.current.scale.set(1 + j.mouth * 0.4, 1 + j.mouth * 5, 1)
    R.pen.current.visible = j.pen > 0.5
    R.paper.current.visible = !!data?.ownPaper && pose === 'lap'
    R.phone.current.visible = j.phone > 0.5
    const dead = data && !data.alive
    R.xeyes.current.visible = !!dead
    R.eyes.current.visible = !dead

    // 색: 시야 밖(선생님 시점) = 어둡게, 탈락 = 회색
    const want = !vis ? 1 : 0
    dim.current += (want - dim.current) * (1 - Math.exp(-10 * dt))
    for (const name in mats) {
      const m = mats[name]
      m.color.copy(m.userData.base)
      if (dead) m.color.lerp(GREY, 0.75)
      if (dim.current > 0.01) m.color.lerp(FOG, dim.current * 0.9)
    }
  })

  return (
    <group position={[x, 0, z]} rotation={[0, Math.PI, 0]} ref={R.root}>
      {/* 다리 (의자에 앉음) */}
      <mesh position={[0.11, 0.47, 0.2]} material={mats.pants} castShadow>
        <boxGeometry args={[0.15, 0.13, 0.44]} />
      </mesh>
      <mesh position={[-0.11, 0.47, 0.2]} material={mats.pants} castShadow>
        <boxGeometry args={[0.15, 0.13, 0.44]} />
      </mesh>
      <mesh position={[0.11, 0.22, 0.4]} material={mats.pants}>
        <boxGeometry args={[0.13, 0.44, 0.13]} />
      </mesh>
      <mesh position={[-0.11, 0.22, 0.4]} material={mats.pants}>
        <boxGeometry args={[0.13, 0.44, 0.13]} />
      </mesh>
      {/* 상체 */}
      <group ref={R.torso} position={[0, 0.5, -0.02]}>
        <mesh position={[0, 0.27, 0]} material={mats.blazer} castShadow>
          <capsuleGeometry args={[0.19, 0.24, 6, 12]} />
        </mesh>
        <mesh position={[0, 0.42, 0.135]} rotation={[0.25, 0, Math.PI / 4]} material={mats.shirt}>
          <boxGeometry args={[0.11, 0.11, 0.03]} />
        </mesh>
        <mesh position={[0, 0.33, 0.175]} rotation={[0.12, 0, 0]} material={mats.tie}>
          <boxGeometry args={[0.045, 0.16, 0.02]} />
        </mesh>
        {/* 머리 */}
        <group ref={R.head} position={[0, 0.54, 0.01]}>
          <mesh position={[0, 0.06, 0]} material={mats.skin}>
            <cylinderGeometry args={[0.06, 0.07, 0.1, 10]} />
          </mesh>
          <mesh position={[0, 0.2, 0.01]} material={mats.skin} castShadow>
            <sphereGeometry args={[0.175, 20, 16]} />
          </mesh>
          <Hair style={style} mat={mats.hair} />
          <mesh position={[0, 0.165, 0.18]} material={mats.skin} scale={[1, 1.1, 0.9]}>
            <sphereGeometry args={[0.028, 8, 8]} />
          </mesh>
          <group ref={R.eyes} position={[0, 0.205, 0]}>
            <mesh position={[0.062, 0, 0.172]} material={ink} scale={[1, 1.5, 0.6]}>
              <sphereGeometry args={[0.019, 8, 8]} />
            </mesh>
            <mesh position={[-0.062, 0, 0.172]} material={ink} scale={[1, 1.5, 0.6]}>
              <sphereGeometry args={[0.019, 8, 8]} />
            </mesh>
          </group>
          <group ref={R.xeyes} position={[0, 0.205, 0.178]} visible={false}>
            {[0.062, -0.062].map((ex) => (
              <group key={ex} position={[ex, 0, 0]}>
                <mesh rotation={[0, 0, Math.PI / 4]} material={ink}>
                  <boxGeometry args={[0.055, 0.012, 0.01]} />
                </mesh>
                <mesh rotation={[0, 0, -Math.PI / 4]} material={ink}>
                  <boxGeometry args={[0.055, 0.012, 0.01]} />
                </mesh>
              </group>
            ))}
          </group>
          <mesh ref={R.mouth} position={[0, 0.12, 0.172]} material={ink}>
            <boxGeometry args={[0.04, 0.008, 0.01]} />
          </mesh>
        </group>
        {/* 왼팔 (학생 기준 왼쪽 = 로컬 +x) */}
        <group ref={R.lS} position={[0.215, 0.42, 0]}>
          <mesh position={[0, -0.13, 0]} material={mats.blazer} castShadow>
            <capsuleGeometry args={[0.055, 0.18, 4, 8]} />
          </mesh>
          <group ref={R.lE} position={[0, -0.27, 0]}>
            <mesh position={[0, -0.11, 0]} material={mats.blazer}>
              <capsuleGeometry args={[0.048, 0.16, 4, 8]} />
            </mesh>
            <mesh position={[0, -0.25, 0]} material={mats.skin}>
              <sphereGeometry args={[0.05, 10, 8]} />
            </mesh>
          </group>
        </group>
        {/* 오른팔 + 연필 */}
        <group ref={R.rS} position={[-0.215, 0.42, 0]}>
          <mesh position={[0, -0.13, 0]} material={mats.blazer} castShadow>
            <capsuleGeometry args={[0.055, 0.18, 4, 8]} />
          </mesh>
          <group ref={R.rE} position={[0, -0.27, 0]}>
            <mesh position={[0, -0.11, 0]} material={mats.blazer}>
              <capsuleGeometry args={[0.048, 0.16, 4, 8]} />
            </mesh>
            <mesh position={[0, -0.25, 0]} material={mats.skin}>
              <sphereGeometry args={[0.05, 10, 8]} />
            </mesh>
            <mesh ref={R.pen} position={[0.01, -0.28, 0.03]} rotation={[0.9, 0, 0.2]}>
              <cylinderGeometry args={[0.008, 0.008, 0.16, 6]} />
              <meshStandardMaterial color="#f2c230" />
            </mesh>
          </group>
        </group>
      </group>
      {/* 무릎 위 커닝페이퍼 (본인 화면에서만) */}
      <mesh ref={R.paper} position={[0, 0.56, 0.3]} rotation={[-1.2, 0, 0.15]} visible={false}>
        <planeGeometry args={[0.22, 0.16]} />
        <meshBasicMaterial color="#fffbe8" side={THREE.DoubleSide} />
      </mesh>
      {/* 숨긴 폰 (화면 불빛) */}
      <group ref={R.phone} position={[0, 0.6, 0.27]} rotation={[-0.9, 0, 0]} visible={false}>
        <mesh>
          <boxGeometry args={[0.075, 0.14, 0.012]} />
          <meshStandardMaterial color="#1c1c22" />
        </mesh>
        <mesh position={[0, 0, 0.007]}>
          <planeGeometry args={[0.062, 0.12]} />
          <meshBasicMaterial color="#8fdcff" />
        </mesh>
      </group>
      <Desk seat={seat} showLabel={showLabel} />
      <Chair />
      <Markers own={own} note={note} reveal={reveal} data={slow} />
    </group>
  )
}

function Hair({ style, mat }) {
  return (
    <group position={[0, 0.2, 0.01]}>
      <mesh rotation={[-0.72, 0, 0]} material={mat} castShadow>
        <sphereGeometry args={[0.188, 20, 14, 0, Math.PI * 2, 0, 1.45]} />
      </mesh>
      {style === 1 && (
        <mesh position={[0, -0.06, -0.08]} material={mat}>
          <boxGeometry args={[0.36, 0.2, 0.2]} />
        </mesh>
      )}
      {style === 2 && (
        <mesh position={[0, 0.02, -0.2]} material={mat}>
          <sphereGeometry args={[0.07, 10, 8]} />
        </mesh>
      )}
    </group>
  )
}

const deskMat = new THREE.MeshStandardMaterial({ color: '#c89b66', roughness: 0.7 })
const metalMat = new THREE.MeshStandardMaterial({ color: '#6b7380', roughness: 0.5, metalness: 0.3 })
const chairMat = new THREE.MeshStandardMaterial({ color: '#9a6d42', roughness: 0.75 })
const paperMat = new THREE.MeshStandardMaterial({ color: '#fbfaf4', roughness: 1 })

function Desk({ seat, showLabel }) {
  return (
    <group position={[0, 0, 0.6]}>
      <mesh position={[0, 0.72, 0]} material={deskMat} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.04, 0.66]} />
      </mesh>
      {[
        [0.55, 0.28],
        [-0.55, 0.28],
        [0.55, -0.28],
        [-0.55, -0.28],
      ].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.35, lz]} material={metalMat}>
          <boxGeometry args={[0.04, 0.7, 0.04]} />
        </mesh>
      ))}
      <mesh position={[0, 0.6, 0.31]} material={metalMat}>
        <boxGeometry args={[1.1, 0.16, 0.02]} />
      </mesh>
      {/* 시험지 */}
      <mesh position={[-0.05, 0.742, -0.02]} rotation={[-Math.PI / 2, 0, 0.06]} material={paperMat} receiveShadow>
        <planeGeometry args={[0.34, 0.44]} />
      </mesh>
      {showLabel && (
        <mesh position={[0, 0.62, 0.33]} rotation={[0, 0, 0]}>
          <planeGeometry args={[0.3, 0.15]} />
          <meshBasicMaterial map={textTex(String(seat + 1), { w: 128, h: 64, font: 'bold 44px sans-serif', color: '#2b2b2b', bg: '#f3efe2', radius: 10 })} transparent />
        </mesh>
      )}
    </group>
  )
}

function Chair() {
  return (
    <group position={[0, 0, -0.02]}>
      <mesh position={[0, 0.42, 0]} material={chairMat} castShadow>
        <boxGeometry args={[0.46, 0.04, 0.44]} />
      </mesh>
      <mesh position={[0, 0.72, -0.22]} material={chairMat} castShadow>
        <boxGeometry args={[0.44, 0.34, 0.035]} />
      </mesh>
      {[
        [0.2, 0.2],
        [-0.2, 0.2],
        [0.2, -0.2],
        [-0.2, -0.2],
      ].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.2, lz]} material={metalMat}>
          <boxGeometry args={[0.03, 0.4, 0.03]} />
        </mesh>
      ))}
    </group>
  )
}

function Markers({ own, note, reveal, data }) {
  const deadReason = data && data.dead
  return (
    <>
      {own && (
        <>
          <mesh position={[0, 0.02, 0.15]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.62, 0.78, 40]} />
            <meshBasicMaterial color="#ffd54a" transparent opacity={0.85} />
          </mesh>
          <sprite position={[0, 1.42, -0.1]} scale={[0.42, 0.21, 1]}>
            <spriteMaterial map={textTex('나', { w: 128, h: 64, font: 'bold 46px sans-serif', color: '#3a2a00', bg: '#ffd54a', radius: 24 })} depthTest={false} />
          </sprite>
        </>
      )}
      {note && !reveal && !deadReason && (
        <sprite position={[0, 1.62, 0]} scale={[0.36, 0.36, 1]}>
          <spriteMaterial
            map={textTex(note, { w: 128, h: 128, font: 'bold 92px sans-serif', color: '#fff', bg: note === '!' ? '#e8453c' : '#e3a21a', radius: 64 })}
            depthTest={false}
          />
        </sprite>
      )}
      {deadReason === 'caught' && <Stamp text="적발" color="#d6302a" />}
      {deadReason === 'failed' && <Stamp text="불합격" color="#7a2fd0" />}
      {deadReason === 'innocent' && <Stamp text="AI였다" color="#1f9d55" />}
      {reveal && data?.human && !deadReason && <Stamp text="인간" color="#e07b00" />}
    </>
  )
}

function Stamp({ text, color }) {
  return (
    <sprite position={[0, 1.7, 0.2]} scale={[0.95, 0.42, 1]}>
      <spriteMaterial map={textTex(text, { w: 256, h: 112, font: 'bold 60px sans-serif', color: '#fff', bg: color, radius: 20 })} depthTest={false} />
    </sprite>
  )
}
