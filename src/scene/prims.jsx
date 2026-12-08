// 단순한 3D 프리미티브 헬퍼. 텍스처 없이 색과 형태만 사용한다.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const matCache = new Map()
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts)
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }))
  }
  return matCache.get(key)
}

const rbCache = new Map()
function roundedGeo(w, h, d, r) {
  const key = `${w}_${h}_${d}_${r}`
  if (!rbCache.has(key)) {
    const rr = Math.min(r, w / 2, h / 2, d / 2) * 0.999
    rbCache.set(key, new RoundedBoxGeometry(w, h, d, 2, rr))
  }
  return rbCache.get(key)
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1)

// 박스: s = [w,h,d], 둥근 모서리 r
export function B({ p = [0, 0, 0], s = [1, 1, 1], r: rot, c = '#ccc', round = 0, shadow = true, receive = true, ...rest }) {
  if (round > 0) {
    return (
      <mesh position={p} rotation={rot} geometry={roundedGeo(s[0], s[1], s[2], round)} material={mat(c)} castShadow={shadow} receiveShadow={receive} {...rest} />
    )
  }
  return <mesh position={p} rotation={rot} scale={s} geometry={boxGeo} material={mat(c)} castShadow={shadow} receiveShadow={receive} {...rest} />
}

// 원기둥
export function Cyl({ p = [0, 0, 0], r: rot, c = '#ccc', rt = 0.1, rb, h = 1, seg = 20, shadow = true, ...rest }) {
  return (
    <mesh position={p} rotation={rot} castShadow={shadow} receiveShadow material={mat(c)} {...rest}>
      <cylinderGeometry args={[rt, rb ?? rt, h, seg]} />
    </mesh>
  )
}

export function Sph({ p = [0, 0, 0], c = '#ccc', rad = 0.1, s, shadow = true, ...rest }) {
  return (
    <mesh position={p} scale={s} castShadow={shadow} receiveShadow material={mat(c)} {...rest}>
      <sphereGeometry args={[rad, 20, 14]} />
    </mesh>
  )
}

export function Cap({ p = [0, 0, 0], r: rot, c = '#ccc', rad = 0.1, len = 0.2, s, shadow = true, ...rest }) {
  return (
    <mesh position={p} rotation={rot} scale={s} castShadow={shadow} receiveShadow material={mat(c)} {...rest}>
      <capsuleGeometry args={[rad, len, 8, 18]} />
    </mesh>
  )
}

// 디오라마 바닥과 두 벽
export function Diorama({ wall = '#e4dccb', wall2, floor = '#cbbfa8', base = '#b9ae99', children, w = 7.2, d = 5.6 }) {
  const hw = w / 2
  const hd = d / 2
  return (
    <group>
      <B p={[0, -0.22, 0]} s={[w + 0.3, 0.44, d + 0.3]} c={base} round={0.08} />
      <B p={[0, 0.0, 0]} s={[w, 0.04, d]} c={floor} shadow={false} />
      <B p={[0, 1.6, -hd - 0.08]} s={[w + 0.16, 3.2, 0.16]} c={wall} />
      <B p={[-hw - 0.08, 1.6, 0]} s={[0.16, 3.2, d + 0.32]} c={wall2 || wall} />
      {children}
    </group>
  )
}
