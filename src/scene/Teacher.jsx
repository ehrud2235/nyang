// 감독관 선생님 + 시야 원뿔
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TEACHER } from '../sim/constants.js'
import { radialFade } from './textures.js'

const GREY = new THREE.Color('#8a8a8a')

export function Teacher({ getState }) {
  const root = useRef()
  const body = useRef()
  const lL = useRef()
  const rL = useRef()
  const lA = useRef()
  const rA = useRef()
  const rFore = useRef()
  const fall = useRef(0)
  const walkPhase = useRef(0)
  const mats = useMemo(() => {
    const m = {
      suit: new THREE.MeshStandardMaterial({ color: '#4a4f5a', roughness: 0.8 }),
      shirt: new THREE.MeshStandardMaterial({ color: '#e9eef2', roughness: 0.9 }),
      skin: new THREE.MeshStandardMaterial({ color: '#e7c3a0', roughness: 0.8 }),
      hair: new THREE.MeshStandardMaterial({ color: '#6b6b6b', roughness: 0.9 }),
      clip: new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.7 }),
      tie: new THREE.MeshStandardMaterial({ color: '#204a7a', roughness: 0.6 }),
    }
    for (const k in m) m[k].userData.base = m[k].color.clone()
    return m
  }, [])
  const ink = useMemo(() => new THREE.MeshBasicMaterial({ color: '#111' }), [])

  useFrame((state, dt) => {
    dt = Math.min(dt, 0.05)
    const T = getState()
    if (!T) return
    const r = root.current
    r.position.x = T.x
    r.position.z = T.z
    r.rotation.y = T.angle
    const walking = T.walking ? 1 : 0
    walkPhase.current += dt * 9 * walking
    const sw = Math.sin(walkPhase.current) * 0.55 * walking
    lL.current.rotation.x = sw
    rL.current.rotation.x = -sw
    lA.current.rotation.x = -sw * 0.7
    const pointing = T.accuse ? 1 : 0
    rA.current.rotation.x += ((pointing ? -1.45 : sw * 0.7) - rA.current.rotation.x) * (1 - Math.exp(-14 * dt))
    rFore.current.rotation.x = pointing ? 0 : -0.25
    body.current.position.y = Math.abs(Math.sin(walkPhase.current)) * 0.03 * walking
    const dead = !T.alive
    fall.current += ((dead ? 1 : 0) - fall.current) * (1 - Math.exp(-5 * dt))
    body.current.rotation.x = -fall.current * (Math.PI / 2 - 0.1)
    body.current.position.y += fall.current * 0.12
    for (const k in mats) {
      mats[k].color.copy(mats[k].userData.base)
      if (dead) mats[k].color.lerp(GREY, 0.7 * fall.current)
    }
  })

  return (
    <group ref={root}>
      <group ref={body}>
        <group ref={lL} position={[0.11, 0.8, 0]}>
          <mesh position={[0, -0.4, 0]} material={mats.suit} castShadow>
            <boxGeometry args={[0.15, 0.8, 0.17]} />
          </mesh>
          <mesh position={[0, -0.78, 0.05]} material={ink}>
            <boxGeometry args={[0.16, 0.06, 0.28]} />
          </mesh>
        </group>
        <group ref={rL} position={[-0.11, 0.8, 0]}>
          <mesh position={[0, -0.4, 0]} material={mats.suit} castShadow>
            <boxGeometry args={[0.15, 0.8, 0.17]} />
          </mesh>
          <mesh position={[0, -0.78, 0.05]} material={ink}>
            <boxGeometry args={[0.16, 0.06, 0.28]} />
          </mesh>
        </group>
        <mesh position={[0, 1.15, 0]} material={mats.suit} castShadow>
          <capsuleGeometry args={[0.22, 0.36, 6, 12]} />
        </mesh>
        <mesh position={[0, 1.36, 0.16]} rotation={[0.2, 0, Math.PI / 4]} material={mats.shirt}>
          <boxGeometry args={[0.14, 0.14, 0.04]} />
        </mesh>
        <mesh position={[0, 1.24, 0.215]} rotation={[0.08, 0, 0]} material={mats.tie}>
          <boxGeometry args={[0.055, 0.24, 0.02]} />
        </mesh>
        {/* 머리 */}
        <group position={[0, 1.66, 0]}>
          <mesh material={mats.skin} castShadow>
            <sphereGeometry args={[0.19, 20, 16]} />
          </mesh>
          <mesh position={[0, 0.03, -0.02]} rotation={[-0.75, 0, 0]} material={mats.hair}>
            <sphereGeometry args={[0.2, 20, 14, 0, Math.PI * 2, 0, 1.4]} />
          </mesh>
          {/* 안경 */}
          {[0.07, -0.07].map((ex) => (
            <mesh key={ex} position={[ex, 0.01, 0.18]} material={ink}>
              <torusGeometry args={[0.045, 0.009, 6, 16]} />
            </mesh>
          ))}
          <mesh position={[0, 0.01, 0.185]} material={ink}>
            <boxGeometry args={[0.05, 0.008, 0.008]} />
          </mesh>
          {[0.07, -0.07].map((ex) => (
            <mesh key={'e' + ex} position={[ex, 0.01, 0.17]} material={ink}>
              <sphereGeometry args={[0.015, 6, 6]} />
            </mesh>
          ))}
          <mesh position={[0, -0.08, 0.175]} material={ink}>
            <boxGeometry args={[0.07, 0.01, 0.01]} />
          </mesh>
        </group>
        {/* 왼팔 + 출석부 */}
        <group ref={lA} position={[0.27, 1.38, 0]}>
          <mesh position={[0, -0.25, 0]} material={mats.suit} castShadow>
            <capsuleGeometry args={[0.06, 0.4, 4, 8]} />
          </mesh>
          <group position={[0, -0.45, 0.05]} rotation={[-1.2, 0, 0]}>
            <mesh position={[0, -0.12, 0]} material={mats.suit}>
              <capsuleGeometry args={[0.055, 0.2, 4, 8]} />
            </mesh>
            <mesh position={[-0.08, -0.22, 0.05]} rotation={[0, 0, 0.3]} material={mats.clip}>
              <boxGeometry args={[0.24, 0.32, 0.02]} />
            </mesh>
          </group>
        </group>
        {/* 오른팔 (적발 시 가리킨다) */}
        <group ref={rA} position={[-0.27, 1.38, 0]}>
          <mesh position={[0, -0.25, 0]} material={mats.suit} castShadow>
            <capsuleGeometry args={[0.06, 0.4, 4, 8]} />
          </mesh>
          <group ref={rFore} position={[0, -0.5, 0]}>
            <mesh position={[0, -0.12, 0]} material={mats.suit}>
              <capsuleGeometry args={[0.055, 0.2, 4, 8]} />
            </mesh>
            <mesh position={[0, -0.28, 0]} material={mats.skin}>
              <sphereGeometry args={[0.055, 10, 8]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}

// 바닥에 그려지는 시야 부채꼴. 학생도 선생님도 모두 본다.
export function VisionCone({ getState, strong }) {
  const g = useRef()
  const mat = useRef()
  const geo = useMemo(() => new THREE.CircleGeometry(TEACHER.coneRange, 40, -TEACHER.coneHalf, TEACHER.coneHalf * 2), [])
  const near = useMemo(() => new THREE.RingGeometry(TEACHER.catchRange - 0.04, TEACHER.catchRange, 48, 1, -TEACHER.coneHalf, TEACHER.coneHalf * 2), [])
  useFrame(() => {
    const T = getState()
    if (!T || !g.current) return
    g.current.visible = T.alive
    g.current.position.set(T.x, 0.03, T.z)
    g.current.rotation.y = T.angle - Math.PI / 2
  })
  return (
    <group ref={g}>
      <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <meshBasicMaterial ref={mat} map={radialFade()} color="#ffd86b" transparent opacity={strong ? 0.42 : 0.34} depthWrite={false} />
      </mesh>
      <mesh geometry={near} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} renderOrder={3}>
        <meshBasicMaterial color="#ff8a3d" transparent opacity={0.55} depthWrite={false} />
      </mesh>
    </group>
  )
}
