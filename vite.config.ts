import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { afterbuyPwa } from './build/pwa.ts'
import pkg from './package.json' with { type: 'json' }

// 개발 서버와 미리보기 서버가 같은 주소(포트)를 써야 같은 IndexedDB 데이터가 보인다 (DEC-17).
const PORT = 5180

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), afterbuyPwa()],
  // 한 사람이 쓰는 로컬 앱: 첫 화면에 필요한 코드를 한 파일로 두고(gzip 약 160kB) 서비스워커가 미리 저장한다.
  // 물건 500개에서 앱 열기 0.3~0.4초(E2E-N06)라 화면별로 나누지 않는다. 체험 데이터처럼 드물게 쓰는 것만 따로 나눈다 (DEC-69)
  build: { chunkSizeWarningLimit: 700 },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  test: {
    environment: 'node',
    // 시간대 테스트가 process.env.TZ를 바꾸므로 파일마다 별도 프로세스에서 실행한다.
    pool: 'forks',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
  },
})
