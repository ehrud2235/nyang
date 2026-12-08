// 인간형 마네킹 캐릭터. 얼굴 묘사 최소화, 덤덤하고 진지한 표정.
// 단계(stage)에 따라 의상과 소품만 바뀐다. 고양이 요소 없음.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { B, Cyl, Sph, Cap } from './prims.jsx'

const SKIN = '#e6cdb0'
const INK = '#2a2b30'

export const OUTFITS = {
  1: { shirt: '#8fb1c9', pants: '#3f4b5e', shins: SKIN, socks: '#efece6', shoes: '#c4664b', hair: '#3b3430', short: true },
  2: { shirt: '#39465a', pants: '#39465a', shins: '#39465a', socks: '#39465a', shoes: '#2d2e33', hair: '#2f2a27', collar: '#efece6' },
  3: { shirt: '#5b6a58', pants: '#6f7277', shins: '#6f7277', socks: '#6f7277', shoes: '#3a2f2a', hair: '#2b2725', collar: '#efece6', tie: '#b5584a', glasses: true },
  4: { shirt: '#a39d92', pants: '#5a6d8a', shins: '#5a6d8a', socks: '#5a6d8a', shoes: '#e9e5dc', hair: '#322c29', hood: true },
  5: { shirt: '#efebe2', pants: '#3b3f47', shins: '#3b3f47', socks: '#3b3f47', shoes: '#2a2b30', hair: '#2b2725', coat: true, medal: true },
  npc: { shirt: '#b8b4ac', pants: '#a29e96', shins: '#a29e96', socks: '#a29e96', shoes: '#8e8a83', hair: '#a29e96', skin: '#c3bfb7', faceless: true },
}

const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt))

export default function Character({ stage = 1, action = 'idle', variant, position = [0, 0, 0], rotation = 0, seed = 0, holding = null, scale = 1 }) {
  const o = OUTFITS[variant || stage] || OUTFITS[1]
  const skin = o.skin || SKIN
  const R = {
    root: useRef(), hips: useRef(), torso: useRef(), head: useRef(), eyes: useRef(),
    lArm: useRef(), lFore: useRef(), rArm: useRef(), rFore: useRef(),
    lLeg: useRef(), lShin: useRef(), rLeg: useRef(), rShin: useRef(),
  }
  const blink = useRef({ next: 2 + seed, t: 0 })

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime + seed * 3.7
    dt = Math.min(dt, 0.05)
    // 기본 자세
    const T = {
      hipsY: 0.66, bob: 0, torsoX: 0, torsoY: 0, headX: 0, headY: 0, headZ: 0,
      lArmX: 0, lArmZ: 0.08, lForeX: 0, rArmX: 0, rArmZ: -0.08, rForeX: 0,
      lLegX: 0, lShinX: 0, rLegX: 0, rShinX: 0,
    }
    const breathe = Math.sin(t * 1.6) * 0.008
    switch (action) {
      case 'work': // 작업대에서 조립
        T.torsoX = 0.18
        T.headX = 0.35
        T.lArmX = -0.9 + Math.sin(t * 6) * 0.15
        T.lForeX = -0.7
        T.rArmX = -0.9 + Math.sin(t * 6 + Math.PI) * 0.15
        T.rForeX = -0.7
        T.lArmZ = 0.25
        T.rArmZ = -0.25
        T.bob = Math.abs(Math.sin(t * 6)) * 0.008
        break
      case 'labor': // 아르바이트: 무언가를 들고 나름
        T.torsoX = 0.06
        T.lArmX = -0.75
        T.lForeX = -0.55
        T.rArmX = -0.75
        T.rForeX = -0.55
        T.lArmZ = 0.18
        T.rArmZ = -0.18
        T.bob = Math.abs(Math.sin(t * 4)) * 0.025
        T.lLegX = Math.sin(t * 4) * 0.12
        T.rLegX = -Math.sin(t * 4) * 0.12
        T.headY = Math.sin(t * 0.7) * 0.15
        break
      case 'hand': // 전단지 건네기
        T.rArmX = -1.25 + Math.max(0, Math.sin(t * 1.8)) * 0.25
        T.rForeX = -0.15
        T.lArmX = -0.5
        T.lForeX = -0.9
        T.headY = Math.sin(t * 0.6) * 0.3
        break
      case 'study': // 턱 괴고 생각
        T.rArmX = -1.0
        T.rArmZ = -0.35
        T.rForeX = -2.1
        T.lArmX = -0.45
        T.lForeX = -1.2
        T.lArmZ = 0.3
        T.headX = 0.12 + Math.sin(t * 0.8) * 0.05
        T.headZ = 0.12
        break
      case 'exam': // 앉아서 필기
        T.hipsY = 0.44
        T.lLegX = -1.5
        T.rLegX = -1.5
        T.lShinX = 1.5
        T.rShinX = 1.5
        T.torsoX = 0.22
        T.headX = 0.45
        T.rArmX = -0.85 + Math.sin(t * 14) * 0.04
        T.rForeX = -0.6
        T.rArmZ = -0.15
        T.lArmX = -0.75
        T.lForeX = -0.75
        T.lArmZ = 0.22
        break
      case 'sit':
        T.hipsY = 0.44
        T.lLegX = -1.5
        T.rLegX = -1.5
        T.lShinX = 1.5
        T.rShinX = 1.5
        T.torsoX = 0.08
        T.lArmX = -0.6
        T.lForeX = -0.7
        T.rArmX = -0.6
        T.rForeX = -0.7
        T.headX = 0.1 + Math.sin(t * 0.5) * 0.04
        break
      case 'doze': // 조는 감독관
        T.headX = 0.55 + Math.sin(t * 0.9) * 0.08
        T.headZ = 0.15
        T.lArmX = 0.25
        T.rArmX = 0.25
        break
      case 'shop': // 진열대를 두리번
        T.headY = Math.sin(t * 0.7) * 0.55
        T.headX = -0.05
        T.lArmX = 0.35
        T.rArmX = 0.35
        T.lForeX = -0.4
        T.rForeX = -0.4
        T.lArmZ = 0.05
        T.rArmZ = -0.05
        break
      case 'cheer': // 무표정 만세
        T.rArmX = 0
        T.rArmZ = -2.9
        T.lArmZ = 0.1
        T.bob = Math.abs(Math.sin(t * 3)) * 0.02
        break
      default: {
        // idle: 가끔 고개를 갸웃
        const look = Math.sin(t * 0.37) > 0.85 ? 0.35 : 0
        T.headY = look * Math.sign(Math.sin(t * 0.11))
        T.headZ = Math.sin(t * 0.23) > 0.92 ? 0.12 : 0
        T.lArmX = Math.sin(t * 1.1) * 0.03
        T.rArmX = -Math.sin(t * 1.1) * 0.03
      }
    }
    const k = 9
    const h = R.hips.current
    if (!h) return
    h.position.y = damp(h.position.y, T.hipsY + T.bob, k, dt)
    R.torso.current.rotation.x = damp(R.torso.current.rotation.x, T.torsoX, k, dt)
    R.torso.current.scale.y = 1 + breathe
    R.head.current.rotation.x = damp(R.head.current.rotation.x, T.headX, k, dt)
    R.head.current.rotation.y = damp(R.head.current.rotation.y, T.headY, 5, dt)
    R.head.current.rotation.z = damp(R.head.current.rotation.z, T.headZ, 5, dt)
    R.lArm.current.rotation.x = damp(R.lArm.current.rotation.x, T.lArmX, k, dt)
    R.lArm.current.rotation.z = damp(R.lArm.current.rotation.z, T.lArmZ, k, dt)
    R.rArm.current.rotation.x = damp(R.rArm.current.rotation.x, T.rArmX, k, dt)
    R.rArm.current.rotation.z = damp(R.rArm.current.rotation.z, T.rArmZ, k, dt)
    R.lFore.current.rotation.x = damp(R.lFore.current.rotation.x, T.lForeX, k, dt)
    R.rFore.current.rotation.x = damp(R.rFore.current.rotation.x, T.rForeX, k, dt)
    R.lLeg.current.rotation.x = damp(R.lLeg.current.rotation.x, T.lLegX, k, dt)
    R.rLeg.current.rotation.x = damp(R.rLeg.current.rotation.x, T.rLegX, k, dt)
    R.lShin.current.rotation.x = damp(R.lShin.current.rotation.x, T.lShinX, k, dt)
    R.rShin.current.rotation.x = damp(R.rShin.current.rotation.x, T.rShinX, k, dt)

    // 깜빡임
    const b = blink.current
    b.t += dt
    if (R.eyes.current) {
      if (b.t > b.next) {
        R.eyes.current.scale.y = 0.12
        if (b.t > b.next + 0.12) {
          b.t = 0
          b.next = 2.5 + Math.random() * 3.5
        }
      } else R.eyes.current.scale.y = 1
    }
  })

  const legColor = o.short ? skin : o.shins
  const leg = (side) => {
    const x = side * 0.095
    const ref = side < 0 ? R.lLeg : R.rLeg
    const shin = side < 0 ? R.lShin : R.rShin
    return (
      <group ref={ref} position={[x, 0, 0]}>
        {/* 허벅지 */}
        <Cyl p={[0, -0.16, 0]} rt={0.062} rb={0.055} h={0.32} c={o.short ? o.pants : o.pants} seg={12} />
        {o.short && <Cyl p={[0, -0.25, 0]} rt={0.05} rb={0.048} h={0.14} c={skin} seg={12} />}
        <group ref={shin} position={[0, -0.32, 0]}>
          <Cyl p={[0, -0.15, 0]} rt={0.048} rb={0.044} h={0.3} c={legColor} seg={12} />
          {o.short && <Cyl p={[0, -0.24, 0]} rt={0.05} h={0.12} c={o.socks} seg={12} />}
          <B p={[0, -0.31, 0.04]} s={[0.1, 0.06, 0.2]} c={o.shoes} round={0.025} />
        </group>
      </group>
    )
  }
  const arm = (side) => {
    const ref = side < 0 ? R.lArm : R.rArm
    const fore = side < 0 ? R.lFore : R.rFore
    return (
      <group ref={ref} position={[side * 0.235, 0.38, 0]}>
        <Cyl p={[0, -0.12, 0]} rt={0.048} rb={0.042} h={0.26} c={o.shirt} seg={12} />
        <group ref={fore} position={[0, -0.25, 0]}>
          <Cyl p={[0, -0.11, 0]} rt={0.04} rb={0.036} h={0.22} c={o.coat || o.hood || !o.short ? o.shirt : skin} seg={12} />
          <Sph p={[0, -0.25, 0]} rad={0.05} c={skin} />
          {side > 0 && holding === 'pencil' && <Cyl p={[0, -0.28, 0.06]} r={[1.2, 0, 0]} rt={0.008} h={0.16} c="#d6a33e" seg={6} />}
        </group>
      </group>
    )
  }

  return (
    <group ref={R.root} position={position} rotation={[0, rotation, 0]} scale={scale}>
      <group ref={R.hips} position={[0, 0.66, 0]}>
        {leg(-1)}
        {leg(1)}
        <group ref={R.torso}>
          {/* 골반/바지 */}
          <B p={[0, 0.02, 0]} s={[0.32, 0.12, 0.2]} c={o.pants} round={0.04} />
          {/* 몸통 */}
          <B p={[0, 0.22, 0]} s={[0.38, o.short ? 0.36 : 0.38, 0.22]} c={o.shirt} round={0.07} />
          {o.coat && <B p={[0, 0.08, 0]} s={[0.4, 0.42, 0.24]} c={o.shirt} round={0.06} />}
          {o.collar && <B p={[0, 0.39, 0.04]} s={[0.18, 0.05, 0.16]} c={o.collar} round={0.02} />}
          {o.tie && <B p={[0, 0.26, 0.115]} s={[0.05, 0.2, 0.02]} c={o.tie} />}
          {o.medal && (
            <group position={[0, 0.25, 0.115]}>
              <Cyl r={[Math.PI / 2, 0, 0]} rt={0.045} h={0.015} c="#d1a53f" />
            </group>
          )}
          {o.hood && <B p={[0, 0.39, -0.1]} s={[0.3, 0.1, 0.12]} c={o.shirt} round={0.05} />}
          {/* 1단계: 책가방 */}
          {stage === 1 && !variant && (
            <group position={[0, 0.22, -0.17]}>
              <B s={[0.32, 0.36, 0.13]} c="#b5594a" round={0.05} />
              <B p={[0, -0.05, -0.07]} s={[0.24, 0.12, 0.02]} c="#9f4c40" round={0.01} />
            </group>
          )}
          {stage === 4 && !variant && (
            <group>
              <B p={[0, 0.22, 0.118]} r={[0, 0, 0.75]} s={[0.04, 0.5, 0.012]} c="#4b4d55" shadow={false} />
              <B p={[0.24, -0.02, 0.02]} s={[0.08, 0.22, 0.28]} c="#4b4d55" round={0.03} />
            </group>
          )}
          {arm(-1)}
          {arm(1)}
          {/* 목 */}
          <Cyl p={[0, 0.44, 0]} rt={0.05} h={0.08} c={skin} seg={12} />
          {/* 머리 */}
          <group ref={R.head} position={[0, 0.48, 0]}>
            <Cap p={[0, 0.25, 0]} rad={0.155} len={0.17} c={skin} />
            {/* 머리카락: 위·뒤통수를 덮는 단발 */}
            {!o.faceless && (
              <mesh position={[0, 0.335, -0.005]} rotation={[-0.45, 0, 0]} scale={[1.07, 1.04, 1.07]} castShadow>
                <sphereGeometry args={[0.158, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
                <meshLambertMaterial color={o.hair} />
              </mesh>
            )}
            {/* 얼굴: 점 눈, 일자 눈썹, 일자 입 */}
            <group position={[0, 0.23, 0.153]}>
              <group ref={R.eyes}>
                <B p={[-0.056, 0.0, 0]} s={[0.024, 0.052, 0.012]} c={INK} shadow={false} />
                <B p={[0.056, 0.0, 0]} s={[0.024, 0.052, 0.012]} c={INK} shadow={false} />
              </group>
              {!o.faceless && (
                <>
                  <B p={[-0.056, 0.058, -0.003]} s={[0.062, 0.013, 0.012]} c={INK} shadow={false} />
                  <B p={[0.056, 0.058, -0.003]} s={[0.062, 0.013, 0.012]} c={INK} shadow={false} />
                  <B p={[0, -0.1, -0.008]} s={[0.062, 0.011, 0.012]} c={INK} shadow={false} />
                </>
              )}
              {o.glasses && (
                <group position={[0, 0.0, 0.012]}>
                  <B p={[-0.058, 0, 0]} s={[0.075, 0.055, 0.008]} c="#2a2b30" shadow={false} />
                  <B p={[-0.058, 0, 0.002]} s={[0.06, 0.04, 0.008]} c={skin} shadow={false} />
                  <B p={[0.058, 0, 0]} s={[0.075, 0.055, 0.008]} c="#2a2b30" shadow={false} />
                  <B p={[0.058, 0, 0.002]} s={[0.06, 0.04, 0.008]} c={skin} shadow={false} />
                  <B p={[0, 0.005, 0]} s={[0.04, 0.01, 0.008]} c="#2a2b30" shadow={false} />
                </group>
              )}
              {/* 눈 위 깜빡임과 무관하게 남는 눈 (안경 아래에서 다시 그림) */}
              {o.glasses && (
                <group position={[0, 0.0, 0.018]}>
                  <B p={[-0.055, 0, 0]} s={[0.018, 0.035, 0.006]} c={INK} shadow={false} />
                  <B p={[0.055, 0, 0]} s={[0.018, 0.035, 0.006]} c={INK} shadow={false} />
                </group>
              )}
            </group>
            {/* 1단계: 노란 안전모자 */}
            {stage === 1 && !variant && (
              <group position={[0, 0.395, -0.01]}>
                <mesh castShadow scale={[1.1, 0.92, 1.1]}>
                  <sphereGeometry args={[0.165, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                  <meshLambertMaterial color="#e2b84a" />
                </mesh>
                <Cyl p={[0, 0.0, 0.05]} rt={0.195} h={0.018} c="#d8ad3f" />
              </group>
            )}
            {/* 5단계: 이마 위 고글 */}
            {stage === 5 && !variant && (
              <group position={[0, 0.39, 0.06]}>
                <B s={[0.32, 0.05, 0.22]} c="#3a3c42" round={0.02} />
                <B p={[-0.06, 0.0, 0.11]} s={[0.08, 0.06, 0.03]} c="#7d99b3" round={0.015} />
                <B p={[0.06, 0.0, 0.11]} s={[0.08, 0.06, 0.03]} c="#7d99b3" round={0.015} />
              </group>
            )}
          </group>
        </group>
      </group>
    </group>
  )
}
