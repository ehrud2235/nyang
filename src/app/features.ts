// 구현 단계에 맞춰 메뉴를 연다. 아직 없는 기능을 빈 화면으로 노출하지 않기 위함.
export const FEATURES = {
  tasks: false, // Phase 2: 관리 센터
  archive: false, // Phase 4: 보관함
  backup: false, // Phase 5: 백업·복구
  demo: false, // Phase 6: 샘플 체험 모드
} as const
