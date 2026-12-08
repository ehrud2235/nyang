import { useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Bedroom, Workshop, Shop, Lab, Classroom, JobPlace } from './Rooms.jsx'

// 디오라마가 화면의 "보이는 영역"(패널에 가려지지 않은 곳)에 맞게 들어가도록 카메라를 조정한다.
function CameraRig({ insets }) {
  const { camera, size } = useThree()
  const cur = useRef({ ox: 0, oy: 0, dist: 11 })
  const dir = useRef(new THREE.Vector3(5.6, 4.4, 7.6).normalize())
  const target = useRef(new THREE.Vector3(0, 0.55, 0.35))
  // 개발용: ?cam=close 로 캐릭터 클로즈업
  const close = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('cam') === 'close'
  if (close) target.current.set(0.3, 1.2, 0.4)
  useFrame((_, dt) => {
    const W = size.width
    const H = size.height
    const { left = 0, right = 0, top = 0, bottom = 0 } = insets || {}
    const vw = Math.max(120, W - left - right)
    const vh = Math.max(120, H - top - bottom)
    const fov = THREE.MathUtils.degToRad(camera.fov)
    const tan = Math.tan(fov / 2)
    const aspect = W / H
    const Wd = close ? 1.6 : 8.8
    const Hd = close ? 1.2 : 6.9
    const distV = (Hd / (2 * tan)) * (H / vh)
    const distH = (Wd / (2 * tan * aspect)) * (W / vw)
    const dist = Math.max(distV, distH, close ? 2 : 8)
    const cx = left + vw / 2
    const cy = top + vh / 2
    const k = 1 - Math.exp(-6 * Math.min(dt, 0.05))
    const c = cur.current
    c.ox += (W / 2 - cx - c.ox) * k
    c.oy += (H / 2 - cy - c.oy) * k
    c.dist += (dist - c.dist) * k
    camera.position.copy(target.current).addScaledVector(dir.current, c.dist)
    camera.lookAt(target.current)
    camera.setViewOffset(W, H, c.ox, c.oy, W, H)
    camera.updateProjectionMatrix()
  })
  return null
}

// 공간이 바뀔 때 디오라마가 톡 떨어지며 등장
function PopIn({ k, children }) {
  const ref = useRef()
  const t = useRef(0)
  useEffect(() => {
    t.current = 0
  }, [k])
  useFrame((_, dt) => {
    t.current = Math.min(1, t.current + dt * 2.6)
    const e = 1 - Math.pow(1 - t.current, 3)
    if (ref.current) {
      ref.current.position.y = (1 - e) * 0.9
      const s = 0.94 + 0.06 * e
      ref.current.scale.set(s, s, s)
    }
  })
  return <group ref={ref}>{children}</group>
}

function Room(props) {
  const { room } = props
  switch (room) {
    case 'workshop':
      return <Workshop {...props} />
    case 'shop':
      return <Shop {...props} />
    case 'lab':
      return <Lab {...props} />
    case 'classroom':
      return <Classroom {...props} />
    case 'job':
      return <JobPlace {...props} />
    default:
      return <Bedroom {...props} />
  }
}

export default function Scene({ insets, ...props }) {
  const roomKey = props.room + (props.place || '')
  return (
    <Canvas
      className="scene-canvas"
      shadows={{ type: THREE.PCFShadowMap }}
      flat
      dpr={[1, 1.75]}
      camera={{ fov: 30, near: 0.5, far: 80, position: [6, 5, 8] }}
      gl={{ antialias: true, preserveDrawingBuffer: false }}
    >
      <color attach="background" args={['#e7e1d4']} />
      <hemisphereLight args={['#fffaf0', '#b7b0a3', 1.55]} />
      <directionalLight
        position={[3.5, 7.5, 4.5]}
        intensity={1.25}
        color="#fff4e2"
        castShadow
        shadow-mapSize={[1536, 1536]}
        shadow-radius={3}
        shadow-bias={-0.0006}
        shadow-normalBias={0.035}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-camera-near={1}
        shadow-camera-far={20}
      />
      <CameraRig insets={insets} />
      <PopIn k={roomKey}>
        <Room {...props} />
      </PopIn>
    </Canvas>
  )
}
