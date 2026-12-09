// 시험장 디오라마 (앞벽은 잘라낸 단면 구조)
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { HALL, PODIUM } from '../sim/constants.js'
import { woodFloor, banner, noticeBoard, textTex } from './textures.js'

const W = HALL.maxX - HALL.minX
const D = HALL.maxZ - HALL.minZ
const CX = (HALL.maxX + HALL.minX) / 2
const CZ = (HALL.maxZ + HALL.minZ) / 2
const WALL_H = 2.9

const wallMat = new THREE.MeshStandardMaterial({ color: '#e9e4d6', roughness: 0.95 })
const wainMat = new THREE.MeshStandardMaterial({ color: '#7d9b8a', roughness: 0.9 })
const trimMat = new THREE.MeshStandardMaterial({ color: '#5b4632', roughness: 0.8 })
const glassMat = new THREE.MeshStandardMaterial({ color: '#cfe8ff', emissive: '#bfe0ff', emissiveIntensity: 0.55, roughness: 0.2 })
const frameMat = new THREE.MeshStandardMaterial({ color: '#f7f7f2', roughness: 0.6 })
const lockerMat = new THREE.MeshStandardMaterial({ color: '#8fa6b8', roughness: 0.6, metalness: 0.2 })
const woodMat = new THREE.MeshStandardMaterial({ color: '#a77548', roughness: 0.7 })
const darkMat = new THREE.MeshStandardMaterial({ color: '#2f3a33', roughness: 0.9 })

export default function Hall({ getView }) {
  const floor = useMemo(() => woodFloor(), [])
  return (
    <group>
      {/* 바닥 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[CX, 0, CZ]} receiveShadow>
        <planeGeometry args={[W + 0.4, D + 0.4]} />
        <meshStandardMaterial map={floor} roughness={0.85} />
      </mesh>
      {/* 바닥 단면 테두리 */}
      <mesh position={[CX, -0.15, HALL.minZ - 0.2]}>
        <boxGeometry args={[W + 0.8, 0.3, 0.02]} />
        <meshStandardMaterial color="#6a5038" />
      </mesh>
      <mesh position={[CX, -0.16, CZ]}>
        <boxGeometry args={[W + 0.8, 0.3, D + 0.4]} />
        <meshStandardMaterial color="#5a4330" />
      </mesh>

      {/* 뒷벽 */}
      <group position={[CX, 0, HALL.maxZ + 0.1]}>
        <mesh position={[0, WALL_H / 2, 0.1]} material={wallMat} receiveShadow>
          <boxGeometry args={[W + 0.6, WALL_H, 0.2]} />
        </mesh>
        <mesh position={[0, 0.5, -0.01]} material={wainMat}>
          <boxGeometry args={[W + 0.6, 1.0, 0.04]} />
        </mesh>
        <mesh position={[0, 1.02, -0.03]} material={trimMat}>
          <boxGeometry args={[W + 0.6, 0.06, 0.06]} />
        </mesh>
        <Clock getView={getView} position={[0, 2.25, -0.03]} />
        <mesh position={[-3.6, 2.15, -0.02]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[3.6, 0.56]} />
          <meshStandardMaterial map={banner()} roughness={0.9} />
        </mesh>
        <mesh position={[3.9, 2.2, -0.02]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[2.2, 0.62]} />
          <meshBasicMaterial map={textTex('기말고사', { w: 512, h: 144, font: 'bold 92px sans-serif', color: '#f6f1e3', bg: '#2f4a3a', radius: 16 })} />
        </mesh>
        {/* 사물함 */}
        {Array.from({ length: 10 }, (_, i) => (
          <mesh key={i} position={[-5.4 + i * 1.2, 0.5, -0.22]} material={lockerMat} castShadow>
            <boxGeometry args={[1.12, 0.92, 0.36]} />
          </mesh>
        ))}
      </group>

      {/* 왼쪽 벽 (화면 왼쪽, 창문) */}
      <group position={[HALL.maxX + 0.1, 0, CZ]}>
        <mesh position={[0.1, WALL_H / 2, 0]} material={wallMat} receiveShadow>
          <boxGeometry args={[0.2, WALL_H, D + 0.4]} />
        </mesh>
        <mesh position={[-0.01, 0.5, 0]} material={wainMat}>
          <boxGeometry args={[0.04, 1.0, D + 0.4]} />
        </mesh>
        {[-4.2, -0.6, 3.0].map((wz) => (
          <group key={wz} position={[-0.02, 1.85, wz]}>
            <mesh material={frameMat}>
              <boxGeometry args={[0.06, 1.5, 2.6]} />
            </mesh>
            <mesh position={[-0.02, 0, 0]} material={glassMat}>
              <boxGeometry args={[0.04, 1.36, 2.46]} />
            </mesh>
            <mesh position={[-0.05, 0, 0]} material={frameMat}>
              <boxGeometry args={[0.04, 1.4, 0.06]} />
            </mesh>
            <mesh position={[-0.05, 0, 0]} material={frameMat}>
              <boxGeometry args={[0.04, 0.05, 2.5]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 오른쪽 벽 (화면 오른쪽, 문 + 게시판) */}
      <group position={[HALL.minX - 0.1, 0, CZ]}>
        <mesh position={[-0.1, WALL_H / 2, 0]} material={wallMat} receiveShadow>
          <boxGeometry args={[0.2, WALL_H, D + 0.4]} />
        </mesh>
        <mesh position={[0.01, 0.5, 0]} material={wainMat}>
          <boxGeometry args={[0.04, 1.0, D + 0.4]} />
        </mesh>
        <mesh position={[0.03, 1.05, -5.0]} material={woodMat}>
          <boxGeometry args={[0.06, 2.1, 1.1]} />
        </mesh>
        <mesh position={[0.07, 1.6, -4.72]} material={frameMat}>
          <boxGeometry args={[0.02, 0.5, 0.36]} />
        </mesh>
        <mesh position={[0.07, 1.0, -5.4]} material={darkMat}>
          <sphereGeometry args={[0.04, 8, 8]} />
        </mesh>
        <mesh position={[0.03, 1.75, 0.6]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[3.0, 1.6]} />
          <meshStandardMaterial map={noticeBoard()} roughness={0.95} />
        </mesh>
      </group>

      {/* 교탁 */}
      <group position={[PODIUM.x, 0, PODIUM.z]}>
        <mesh position={[0, 0.55, 0]} material={woodMat} castShadow>
          <boxGeometry args={[PODIUM.hx * 2, 1.1, PODIUM.hz * 2]} />
        </mesh>
        <mesh position={[0, 1.12, 0]} material={trimMat}>
          <boxGeometry args={[PODIUM.hx * 2 + 0.1, 0.05, PODIUM.hz * 2 + 0.1]} />
        </mesh>
        <mesh position={[0.2, 1.17, 0]} rotation={[0, 0.3, 0]}>
          <boxGeometry args={[0.3, 0.06, 0.4]} />
          <meshStandardMaterial color="#f6f2e6" />
        </mesh>
      </group>

      {/* 화분 */}
      <Plant position={[HALL.maxX - 0.5, 0, HALL.maxZ - 0.9]} />
      <Plant position={[HALL.minX + 0.5, 0, HALL.maxZ - 0.9]} />
    </group>
  )
}

function Plant({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.17, 0.44, 12]} />
        <meshStandardMaterial color="#c86f4a" />
      </mesh>
      <mesh position={[0, 0.72, 0]} castShadow>
        <icosahedronGeometry args={[0.4, 0]} />
        <meshStandardMaterial color="#4f8a4b" flatShading />
      </mesh>
      <mesh position={[0.15, 1.02, 0.05]} castShadow>
        <icosahedronGeometry args={[0.26, 0]} />
        <meshStandardMaterial color="#5c9c55" flatShading />
      </mesh>
    </group>
  )
}

function Clock({ getView, position }) {
  const min = useRef()
  const sec = useRef()
  useFrame(() => {
    const v = getView()
    if (!v) return
    const elapsed = v.duration - v.timeLeft
    // 시계는 10:00에 시작한 것처럼
    const s = elapsed % 60
    const m = elapsed / 60
    sec.current.rotation.z = -(s / 60) * Math.PI * 2
    min.current.rotation.z = -(m / 60) * Math.PI * 2
  })
  return (
    <group position={position} rotation={[0, Math.PI, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 0.06, 32]} />
        <meshStandardMaterial color="#2a2a2a" />
      </mesh>
      <mesh position={[0, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.37, 0.37, 0.02, 32]} />
        <meshStandardMaterial color="#fbfbf7" />
      </mesh>
      <group rotation={[0, 0, 0]} position={[0, 0, 0.05]}>
        {Array.from({ length: 12 }, (_, i) => (
          <mesh key={i} position={[Math.sin((i / 12) * Math.PI * 2) * 0.31, Math.cos((i / 12) * Math.PI * 2) * 0.31, 0]} rotation={[0, 0, -(i / 12) * Math.PI * 2]}>
            <boxGeometry args={[0.02, 0.06, 0.01]} />
            <meshBasicMaterial color="#222" />
          </mesh>
        ))}
        <group ref={min}>
          <mesh position={[0, 0.13, 0.01]}>
            <boxGeometry args={[0.03, 0.26, 0.01]} />
            <meshBasicMaterial color="#222" />
          </mesh>
        </group>
        <mesh position={[0, 0.0, 0.012]} rotation={[0, 0, -Math.PI / 2]}>
          <boxGeometry args={[0.035, 0.2, 0.01]} />
          <meshBasicMaterial color="#222" />
        </mesh>
        <group ref={sec}>
          <mesh position={[0, 0.14, 0.02]}>
            <boxGeometry args={[0.01, 0.3, 0.01]} />
            <meshBasicMaterial color="#d32f2f" />
          </mesh>
        </group>
      </group>
    </group>
  )
}
