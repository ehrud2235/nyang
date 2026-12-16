import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// 개발 서버와 미리보기 서버가 같은 주소(포트)를 써야 같은 IndexedDB 데이터가 보인다 (DEC-17).
const PORT = 5180

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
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
