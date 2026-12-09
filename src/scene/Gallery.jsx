// 개발용: ?gallery — 모든 동작을 한 줄로 늘어놓고 가까이서 본다
// ?gallery=write&view=side — 한 동작만 클로즈업 (view: front | side | back)
import { Canvas } from '@react-three/fiber'
import Student from './Student.jsx'

const POSES = ['write', 'lookL', 'lookR', 'lap', 'palm', 'phone', 'chin', 'scratch', 'stretch', 'yawn', 'lookUp', 'dead']
const VIEWS = {
  front: [[0, 2.0, -2.9], [0, 0.85, -0.4]],
  side: [[2.5, 1.25, -0.4], [0, 0.85, -0.4]],
  back: [[0.7, 2.1, 1.3], [0, 0.78, -0.55]],
}

function Single({ pose, view }) {
  const [pos, at] = VIEWS[view] || VIEWS.front
  return (
    <div style={{ width: '100%', height: '100%' }}>
      <Canvas shadows camera={{ fov: 30, position: pos }} onCreated={({ camera }) => camera.lookAt(...at)}>
        <color attach="background" args={['#d9d4c7']} />
        <hemisphereLight args={['#fff7ea', '#8c7a63', 1]} />
        <directionalLight position={[4, 8, -6]} intensity={1.5} castShadow />
        <Student seat={1} x={0} z={0} getLive={() => ({ pose, vis: true, alive: pose !== 'dead', ownPaper: pose === 'lap' })} slow={null} showLabel={false} />
      </Canvas>
      <div style={{ position: 'absolute', top: 8, left: 8, font: '700 13px sans-serif', color: '#333' }}>{pose} · {view}</div>
    </div>
  )
}

export default function Gallery() {
  const q = new URLSearchParams(location.search)
  const one = q.get('gallery')
  if (POSES.includes(one)) return <Single pose={one} view={q.get('view') || 'front'} />
  return (
    <div style={{ width: '100%', height: '100%' }}>
      <Canvas shadows camera={{ fov: 32, position: [0, 7.5, -8.5] }} onCreated={({ camera }) => camera.lookAt(0, 0.6, 1.2)}>
        <color attach="background" args={['#d9d4c7']} />
        <hemisphereLight args={['#fff7ea', '#8c7a63', 1]} />
        <directionalLight position={[4, 8, -6]} intensity={1.5} castShadow />
        {POSES.map((p, i) => (
          <group key={p}>
            <Student seat={i} x={(2.5 - (i % 6)) * 1.6} z={i < 6 ? 0 : 2.6} getLive={() => ({ pose: p, vis: true, alive: p !== 'dead', ownPaper: p === 'lap' })} slow={null} showLabel={false} />
          </group>
        ))}
      </Canvas>
      <div style={{ position: 'absolute', top: 8, left: 8, font: '700 13px sans-serif', color: '#333' }}>앞줄: {POSES.slice(0, 6).join(' · ')} / 뒷줄: {POSES.slice(6).join(' · ')}</div>
    </div>
  )
}
