import { RefItem } from '../types/gear';

export const REF_STD_CATALOG_VERSION = '2026-12-02';
const NOW = REF_STD_CATALOG_VERSION;

export interface RefStandardGroupMeta {
  id: string;
  label: string;
  description: string;
}

export const REF_STANDARD_GROUPS: RefStandardGroupMeta[] = [
  {
    id: 'ISO',
    label: 'ISO',
    description: '국제표준화기구 원통·베벨·웜·스플라인·강도·검사·윤활 최신 규격 (2026 반영)',
  },
  {
    id: 'AGMA',
    label: 'AGMA',
    description: '미국기어공업협회 정밀도·강도·소재·열처리·윤활·고속/감속기 최신 규격 (2025/2026 반영)',
  },
  {
    id: 'DIN',
    label: 'DIN',
    description: '독일공업규격 기하·공차·백래시·스플라인·공구 규격',
  },
  {
    id: 'JIS / KS',
    label: 'JIS / KS',
    description: '일본·한국 산업표준 기어 정밀도·치형·절삭공구 규격',
  },
  {
    id: 'ANSI / SAE',
    label: 'ANSI / SAE',
    description: '미국 인치 스플라인 및 기어용 침탄·질화 합금강 소재 규격',
  },
  {
    id: '측정·열처리·공구',
    label: '측정·열처리·공구',
    description: '오버핀·걸치기 공식, 침탄 열처리 및 호빙·연삭 실무 기준',
  },
];

/**
 * Maps legacy standard codes from older built-in catalogs to canonical RefItem IDs
 * so existing workspaces update in-place without creating duplicate standards.
 */
const BUILTIN_LEGACY_CODES: Record<string, string[]> = {
  'ref-iso-53': ['ISO 53'],
  'ref-iso-54': ['ISO 54'],
  'ref-iso-1328-1': ['ISO 1328-1'],
  'ref-iso-1328-2': ['ISO 1328-2'],
  'ref-iso-21771': ['ISO 21771', 'ISO 21771:2007'],
  'ref-iso-6336': ['ISO 6336 (Part 1~6)', 'ISO 6336'],
  'ref-iso-4156': ['ISO 4156'],
  'ref-iso-23509': ['ISO 23509', 'ISO 23509:2016'],
  'ref-iso-10300': ['ISO 10300', 'ISO 10300:2014'],
  'ref-agma-2015': ['AGMA 2015-1-A01', 'ANSI/AGMA 2015-1-A01'],
  'ref-agma-2001': ['AGMA 2001-D04', 'ANSI/AGMA 2001-D04', 'ANSI/AGMA 2101-D04'],
  'ref-agma-2003': ['AGMA 2003-C10', 'ANSI/AGMA 2003-C10'],
  'ref-agma-2002': ['AGMA 2002-C16', 'ANSI/AGMA 2002-C16'],
};

export const DEFAULT_REF_ITEMS: RefItem[] = [
  // ===================== ISO (Latest up to 2026) =====================
  {
    id: 'ref-iso-53',
    code: 'ISO 53:1998',
    category: 'ISO',
    title: '표준 인볼루트 기본 랙 치형 (Basic Rack Tooth Profile)',
    content:
      '1. 기본 랙 프로파일 (ISO 53:1998 현행 유효 · α_p = 20° 기준)\n' +
      '  • Profile A (표준 일반 동력전달): h_a* = 1.00, h_f* = 1.25, c* = 0.25, ρ_f* = 0.38\n' +
      '  • Profile B (고하중·여유 치뿌리): h_a* = 1.00, h_f* = 1.25, c* = 0.25, ρ_f* = 0.30\n' +
      '  • Profile C (치면 연삭·셰이빙/고피로): h_a* = 1.00, h_f* = 1.40, c* = 0.40, ρ_f* = 0.39 (완전 라운드 루트 가능)\n' +
      '  • Profile D (고강도 풀필렛): h_a* = 1.00, h_f* = 1.35~1.40, ρ_f* ≈ 0.38~0.44\n' +
      '  • Stub 치형 (충격·소형): h_a* = 0.80, h_f* = 1.00, c* = 0.20\n\n' +
      '2. 기본 치수 관계식 (모듈 m 기준)\n' +
      '  • 기준 피치: p = π · m\n' +
      '  • 기준 치두께 / 치홈폭: s = e = (π/2) · m ≈ 1.5708 · m\n' +
      '  • 전치높이: h = (h_a* + h_f*) · m (표준 2.25m)\n' +
      '  • 작용치높이: h_w = 2 · h_a* · m (표준 2.00m)\n\n' +
      '3. 주요 압력각 인볼루트 함수값 inv(α) = tan(α) - α [rad]\n' +
      '  • inv(14.5°) = 0.00554484   |   inv(17.5°) = 0.00987279\n' +
      '  • inv(20.0°) = 0.01490438   |   inv(22.5°) = 0.02151447\n' +
      '  • inv(25.0°) = 0.02997535   |   inv(30.0°) = 0.05375149',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-54',
    code: 'ISO 54:1996',
    category: 'ISO',
    title: '원통 기어 표준 모듈 계열 (Standard Modules Series I / II)',
    content:
      '1. 제1계열 (Series I — 최우선 권장 표준 모듈, mm · ISO 54:1996 현행 유효)\n' +
      '  0.5, 0.6, 0.8, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10, 12, 16, 20, 25, 32, 40, 50\n\n' +
      '2. 제2계열 (Series II — 보조 선택 모듈, mm)\n' +
      '  0.55, 0.7, 0.9, 1.125, 1.375, 1.75, 2.25, 2.75, 3.5, 4.5, 5.5, 7.0, 9.0, 11, 14, 18, 22, 28, 36, 45\n\n' +
      '3. 인치 Diametral Pitch(DP) 환산\n' +
      '  • m [mm] = 25.4 / DP\n' +
      '  • DP 16 → m = 1.5875 mm   |   DP 12 → m = 2.1167 mm\n' +
      '  • DP 10 → m = 2.5400 mm   |   DP  8 → m = 3.1750 mm\n' +
      '  • 공구(호브/셰이퍼 커터) 조달 비용과 납기를 줄이기 위해 가급적 Series I 우선 선정.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-1122',
    code: 'ISO 1122-1:1998 / 1122-2:1999',
    category: 'ISO',
    title: '기어 기하학 국제 표준 용어 및 기호 정의 (Vocabulary of Gear Terms)',
    content:
      '1. 규격 구성 (ISO/TC 60 기준)\n' +
      '  • ISO 1122-1:1998 — 기어 기하학 일반 용어 (원통·베벨·교차축 기어, 치형·치선·물림·수정 용어)\n' +
      '  • ISO 1122-2:1999 — 웜 기어 기하학 전용 용어 (리드각 γ, 축피치 p_x, 스로트경 d_t 등)\n' +
      '  • 참고: 최신 원통 기어 기호·부호 규칙은 ISO 21771-1:2024 및 ANSI/AGMA 1012-H23과 연계 참조\n\n' +
      '2. 도면·해석 공통 핵심 기호\n' +
      '  • z₁, z₂ : 피니언/기어 잇수 (내치 기어는 ISO 21771-1:2024부터 음수 -z 표기 정식 채택)\n' +
      '  • m_n / m_t : 법선 모듈 / 축직각(횡단면) 모듈\n' +
      '  • α_n / α_t / α_wt : 법선 압력각 / 축직각 압력각 / 작용(물림) 압력각\n' +
      '  • β / β_b : 기준원 비틀림각(Hand of Helix: +/-) / 기초원 비틀림각\n' +
      '  • d, d_b, d_a, d_f, d_w : 기준원 · 기초원 · 이끝원 · 이뿌리원 · 피치(작용)원 지름\n' +
      '  • x : 전위계수 (Profile shift coefficient),  b : 유효 치폭 (Facewidth)',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-1328-1',
    code: 'ISO 1328-1:2013',
    category: 'ISO',
    title: '원통 기어 플랭크 정밀도 등급 (Cylindrical Gear Flank Tolerance)',
    content:
      '1. 정밀도 등급 체계 (ISO 1328-1:2013 현행 유효 · ANSI/AGMA ISO 1328-1-B14 동일 정합)\n' +
      '  • Class 1 (초고정밀 마스터 기어) ~ Class 11 (일반 저속 기어), 숫자가 작을수록 고정밀\n' +
      '  • 인접 등급 간 공차비: 약 √2 (≈ 1.414배)\n\n' +
      '2. 주요 검사 항목\n' +
      '  • f_p  (구 f_pt) : 단일 피치 오차 (Single pitch deviation)\n' +
      '  • F_p            : 누적 피치 오차 (Total cumulative pitch deviation)\n' +
      '  • F_α / f_fα / f_Hα : 전체 치형 오차 / 치형 형상 오차 / 치형 기울기 오차\n' +
      '  • F_β / f_fβ / f_Hβ : 전체 치선 오차 / 치선 형상 오차 / 치선 기울기 오차\n' +
      '  • F_r            : 치홈 흔들림 (Runout — ISO 1328-1 Annex 정보항목)\n\n' +
      '3. 가공 공법별 일반 달성 등급 및 적용 분야\n' +
      '  • ISO 3 ~ 4급 : 마스터 기어, 초고속 터빈·항공 감속기 (정밀 프로파일 연삭)\n' +
      '  • ISO 5 ~ 6급 : EV 감속기, 자동차 변속기, 정밀 서보 유성감속기 (열처리 후 치면 연삭/호닝)\n' +
      '  • ISO 6 ~ 7급 : 일반 산업용 감속기, 쉐이빙(Shaving) / 파워 스카이빙(Power Skiving) 정삭\n' +
      '  • ISO 8 ~ 9급 : 일반 호빙(Hobbing) / 셰이핑(Shaping) 단품 가공',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-1328-2',
    code: 'ISO 1328-2:2020',
    category: 'ISO',
    title: '원통 기어 양면 물림 오차 (Double-Flank Radial Composite Deviation)',
    content:
      '1. 양면 물림 시험(Double-Flank Composite Test · ISO 1328-2:2020 최신판)\n' +
      '  • 구 1997년판을 전면 개정하여 섹터 기어(Sector Gears)까지 적용 범위 확대 및 공차 체계 재정립\n' +
      '  • 마스터 기어와 피측정 기어를 백래시 없이 스프링 하중으로 밀착 회전시켜 중심거리 변화를 측정\n' +
      '  • 양산 라인 100% 전수 검사(Roll Testing) 및 타흔·버(Burr)·편심 검출에 최적화\n\n' +
      '2. 핵심 평가 지표 (Class R30 ~ R50 / 구 Class 4 ~ 12)\n' +
      '  • F_i\'\' (Total Radial Composite Deviation) : 1회전 중 중심거리 최대 변동량 (편심 + 치형/피치 복합)\n' +
      '  • f_i\'\' (Tooth-to-Tooth Radial Composite Deviation) : 1피치 회전 중 중심거리 변동량 (치형/인접피치 오차)\n' +
      '  • f_r\'\' (Runout component) : 장주기(1회전 주기) 정현파 성분\n\n' +
      '3. 현장 관리 포인트\n' +
      '  • F_i\'\' 급증 시 → 척킹 편심, 열처리 내경 타원 변형 의심\n' +
      '  • f_i\'\' 스파이크 발생 시 → 치면 찍힘(Nick), 버(Burr), 치형 압력각 오차 의심.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-21771',
    code: 'ISO 21771-1:2024 / 21771-2:2025',
    category: 'ISO',
    title: '인볼루트 원통 기어 기하학(Part 1) · 치두께·백래시(Part 2) [최신 개정]',
    content:
      '1. 2024~2025 전면 개정 핵심 변경 사항 (구 ISO 21771:2007 대체)\n' +
      '  • ISO 21771-1:2024 (2024.10 발행) — Part 1: 개념 및 기하학 (Concepts and geometry)\n' +
      '    - 내치 기어 잇수 음수(-z) 부호 체계를 ISO 6336과 통일 (지름·중심거리 공식 일관성 확보)\n' +
      '    - 치선 방향을 "Hand of Helix" (+/- 비틀림각 부호)로 명확화, Normal Surface 개념 도입\n' +
      '    - 치끝 모따기/R 및 치뿌리 필렛과 연계된 폼 직경(Form diameter) 계산식 및 교차축(Crossed-axis) 기어쌍 추가\n' +
      '  • ISO 21771-2:2025 (2025.12 발행) — Part 2: 치두께 및 백래시 계산·측정\n' +
      '    - 구 2007년판 부속서와 ISO/TR 10064-1 분산 항목을 독립 표준으로 통합하여 MOP/MBP·걸치기(W_k)·현치두께·백래시 계산 절차 표준화\n\n' +
      '2. 헬리컬 기어 핵심 변환식 (법선 모듈 m_n, 비틀림각 β)\n' +
      '  • 축직각 모듈: m_t = m_n / cos(β)   |   축직각 압력각: tan(α_t) = tan(α_n) / cos(β)\n' +
      '  • 기준원 지름: d = z · m_t   |   기초원 지름: d_b = d · cos(α_t)\n\n' +
      '3. 전위 기어 중심거리 및 물림률 (Contact Ratio)\n' +
      '  • inv(α_wt) = inv(α_t) + 2 · ((x₁ + x₂) / (z₁ + z₂)) · tan(α_n)\n' +
      '  • 중심거리: a = a_0 · (cos α_t / cos α_wt),   a_0 = m_t · (z₁ + z₂) / 2\n' +
      '  • 정면 물림률 ε_α ≥ 1.2 (EV 고속 저소음 1.4~1.8 권장),  잇줄 물림률 ε_β = (b · sin β) / (π · m_n)',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-6336',
    code: 'ISO 6336 (Part 1~6, 2019 / TR 30:2022)',
    category: 'ISO',
    title: '원통 기어 부하 용량 계산 (Load Capacity of Spur & Helical Gears)',
    content:
      '1. 최신 규격 구성\n' +
      '  • ISO 6336-1:2019 — 기본 원리 및 일반 영향 계수 (K_A, K_v, K_Hβ, K_Hα, K_Fβ, K_Fα)\n' +
      '  • ISO 6336-2:2019 — 치면 접촉 피로 강도 (Macropitting — σ_H ≤ σ_HP, 안전율 S_H)\n' +
      '  • ISO 6336-3:2019 — 치뿌리 굽힘 피로 강도 (Tooth Bending — σ_F ≤ σ_FP, 안전율 S_F)\n' +
      '  • ISO 6336-5:2016 — 소재 강도 및 품질 등급 (ML / MQ / ME, σ_Hlim, σ_Flim, 경화깊이 기준)\n' +
      '  • ISO 6336-6:2019 — 변동 하중(Load Spectrum) 수명 계산 (Miner 누적 손상 법칙)\n' +
      '  • ISO/TR 6336-30:2022 — Part 1, 2, 3, 5 적용 표준 계산 예제집 (2022.12 발행)\n\n' +
      '2. 핵심 응력 계산식 (Method B 기준)\n' +
      '  • 접촉 응력: σ_H = Z_B · Z_H · Z_E · Z_ε · Z_β · √((F_t / (d₁·b)) · ((u+1)/u)) · √(K_A·K_v·K_Hβ·K_Hα)\n' +
      '  • 굽힘 응력: σ_F = (F_t / (b·m_n)) · Y_F · Y_S · Y_β · Y_B · Y_DT · (K_A·K_v·K_Fβ·K_Fα)\n\n' +
      '3. 권장 최소 안전율 (일반 동력전달 / 자동차·EV 감속기)\n' +
      '  • 접촉면압 안전율 S_H : 1.05 ~ 1.30 이상\n' +
      '  • 치뿌리 굽힘 안전율 S_F : 1.30 ~ 1.60 이상 (파손 시 치명적이므로 S_H보다 높게 설정)',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-6336-4',
    code: 'ISO/TS 6336-4:2019',
    category: 'ISO',
    title: '원통 기어 치면 하부 파손(Tooth Flank Fracture, TFF) 부하 용량 계산',
    content:
      '1. 치면 하부 파손(TFF — Tooth Flank Fracture) 개요\n' +
      '  • 표면 피팅과 달리 침탄·질화·고주파 경화 기어의 유효경화깊이(ECD) 경계 부근(표면 하부 0.5~2.0 mm)에서\n' +
      '    헤르츠 전단응력과 잔류응력 조합으로 균열이 시작되어 치 전체가 대각선으로 파단되는 고위험 파손 모드\n' +
      '  • 고토크 EV 감속기, 풍력·대형 산업용 침탄 기어 설계 시 필수 검증 항목\n\n' +
      '2. ISO/TS 6336-4:2019 핵심 평가 지표\n' +
      '  • 국부 재료 노출도 (Material Exposure) A_FF(y) = τ_eff(y) / τ_per(y) ≤ A_FF,max (일반 권장 ≤ 0.8)\n' +
      '  • 깊이 y별 경도 프로파일 HV(y), 압축/인장 잔류응력 σ_RS(y), 심부 경도(Core Hardness) 반영\n\n' +
      '3. TFF 예방 설계·열처리 대책\n' +
      '  • 적정 유효경화깊이 확보 (너무 얕으면 최대 전단응력 깊이가 경화층을 통과해 TFF 급증)\n' +
      '  • 심부 경도 상향 (32~42 HRC 확보) 및 강재 청정도 향상(ME 등급, 비금속 개재물 저감)\n' +
      '  • 치면 쇼트피닝(Shot Peening)으로 표면~아표면 압축 잔류응력 증대.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-6336-20-22',
    code: 'ISO/TS 6336-20:2022 · 21:2022 · 22:2018',
    category: 'ISO',
    title: '원통 기어 스커핑(Scuffing) 및 마이크로피팅(Micropitting) 부하 용량',
    content:
      '1. 스커핑(Scuffing — 소부/눌어붙음) 계산 최신 규격 (2022년 개정)\n' +
      '  • ISO/TS 6336-20:2022 — 플래시 온도법 (Flash Temperature Method, Blok 접촉온도 이론 기반)\n' +
      '    - 물림 경로 각 지점의 순간 접촉온도 θ_B = θ_M + θ_fl,max ≤ θ_B,int / S_B\n' +
      '  • ISO/TS 6336-21:2022 — 적분 온도법 (Integral Temperature Method, 평균 접촉온도 기반)\n' +
      '    - θ_int = θ_M + C_2 · θ_fl,int ≤ θ_int,S / S_intS (권장 안전율 S_B, S_intS ≥ 1.5~2.0)\n' +
      '  • 고속·고하중 또는 저점도 EV 윤활유(ATF/e-Axle oil) 적용 시 필수 검토\n\n' +
      '2. 마이크로피팅(Micropitting — 회색 얼룩, Grey Staining) 계산 규격\n' +
      '  • ISO/TS 6336-22:2018 — 윤활유막 두께비 λ_GF = h_min / R_a 기반 안전율 S_λ = λ_GF,min / λ_GFP ≥ 1.0~1.5\n' +
      '  • 표면거칠기 R_a가 클수록, 오일 점도가 낮을수록, 슬라이딩 속도가 클수록 발생 위험 급증\n\n' +
      '3. 실무 저감 대책\n' +
      '  • 치면 연삭 후 호닝(Honing) / 슈퍼피니싱(Superfinishing)으로 R_a ≤ 0.2~0.4 μm 달성\n' +
      '  • 치끝 릴리프(Tip Relief) 최적화로 맞물림 진입부 충격 하중·미끄럼 속도 완화, FZG 고등급 오일 선정.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-10825',
    code: 'ISO 10825-1:2022 / TR 10825-2:2022',
    category: 'ISO',
    title: '기어 치면 마모 및 손상 용어·분류·원인 분석 (Wear & Damage) [2022 개정]',
    content:
      '1. 2022년 2부 분리 대개정 (구 ISO 10825:1995 대체 · ANSI/AGMA 1010-F14 정합)\n' +
      '  • ISO 10825-1:2022 (2022.10 발행) — Part 1: 치면 마모·손상 표준 용어 및 외관 특성 정의\n' +
      '  • ISO/TR 10825-2:2022 (2022.10 발행) — Part 2: 손상 발생 메커니즘, 근본 원인 및 예방 보충 지침\n\n' +
      '2. 6대 기어 손상 분류 체계\n' +
      '  • ① 마모 (Wear): 연마 마모(Abrasive), 응착 마모(Adhesive), 연마광택(Polishing), 부식/전식(EV 베어링·기어 전류부식)\n' +
      '  • ② 스커핑 (Scuffing): 유막 파괴로 인한 국부 용착·찢어짐 (미끄럼 방향 줄무늬)\n' +
      '  • ③ 소성 변형 (Plastic Deformation): 리플링(Rippling), 리징(Ridging), 치면 압흔(Indentation)\n' +
      '  • ④ 표면 피로 (Contact Fatigue): 마이크로피팅(Grey Staining), 매크로피팅(Pitting), 스폴링(Spalling), 케이스 크러싱\n' +
      '  • ⑤ 균열 (Cracks): 경화 균열(Hardening), 연삭 균열(Grinding), 피로 균열(Fatigue)\n' +
      '  • ⑥ 파손 (Breakage): 치뿌리 굽힘 피로 파손, 과부하 취성 파손, 치면 하부 파손(TFF), 림/웹 파손.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-4156',
    code: 'ISO 4156:2021 (Part 1~3)',
    category: 'ISO',
    title: '미터법 인볼루트 스플라인 규격 (Straight Cylindrical Involute Splines)',
    content:
      '1. 적용 범위 및 표준 압력각 (ISO 4156-1/2/3:2021 최신판)\n' +
      '  • Part 1 (일반 및 기하), Part 2 (치수표), Part 3 (검사 — M_Re / M_Ri, GO/NO-GO 게이지)\n' +
      '  • 표준 압력각: 30° (Flat Root / Fillet Root), 37.5° (Fillet Root), 45° (Fillet Root)\n' +
      '  • 모듈 범위: m = 0.25 ~ 10 mm (30° 기준), 0.5 ~ 10 mm (37.5°), 0.25 ~ 2.5 mm (45°)\n\n' +
      '2. 공차 등급 및 끼워맞춤 체계 (Side Fit — 치면 중심 맞춤)\n' +
      '  • 공차 등급: Class 4 (초정밀), Class 5 (표준 정밀), Class 6, Class 7 (일반)\n' +
      '  • 끼워맞춤 기호: 내치(H) 고정 + 외치(h, f, e, d) 조합\n' +
      '    - H/h : 최소 틈새 0 (정밀 압입·무백래시 결합)\n' +
      '    - H/f : 일반 슬라이딩·동력전달 결합\n' +
      '    - H/e, H/d : 여유 틈새 결합 (열팽창·편심 흡수)\n\n' +
      '3. 유효 치두께(Effective) vs 실제 치두께(Actual)\n' +
      '  • 총 공차(T + λ) = 가공 공차(T) + 형상/피치/리드 오차 허용량(λ)\n' +
      '  • GO 복합 링/플러그 게이지 → 유효 치두께(s_v max / e_v min) 검증\n' +
      '  • 오버핀(M_Re) / 비트윈핀(M_Ri) → 실제 치두께(s min / e max) 검증.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-23509',
    code: 'ISO 23509-1:2025 / TR 23509-2:2026',
    category: 'ISO',
    title: '베벨 및 하이포이드 기어 기하학 (Bevel & Hypoid Geometry) [2025/2026 개정]',
    content:
      '1. 2025~2026 전면 개정 핵심 사항 (구 ISO 23509:2016 대체 및 2부 분할)\n' +
      '  • ISO 23509-1:2025 (2025.07 발행) — Part 1: 기본 기하학 계산법\n' +
      '    - 스트레이트·스큐·스파이럴·제롤 베벨 및 하이포이드 기어 전 기종 통합\n' +
      '    - 전통 창성(Face Milling / Face Hobbing)과 현대 5축 CNC 밀링 가공 기하 공식 통합\n' +
      '    - 불균일 치높이(Non-uniform tooth depth) 및 ISO 17485 정밀도 연계 반영\n' +
      '  • ISO/TR 23509-2:2026 (2026.09 발행) — Part 2: 단계별 표준 계산 예제집\n\n' +
      '2. 직교축 (Σ = 90°) 기본 원추 기하\n' +
      '  • 피치 원추각: tan(δ₁) = z₁ / z₂,   δ₂ = 90° - δ₁\n' +
      '  • 외단 피치원 지름: d_e1 = m_et · z₁   |   외단 원추 거리: R_e = d_e1 / (2 · sin δ₁)\n' +
      '  • 평균 원추 거리: R_m = R_e - b / 2  (치폭 b ≤ 0.30 · R_e 또는 10 · m_mn 권장)\n\n' +
      '3. Tredgold 등가 평기어 근사 및 치형 방식 (Method 0 ~ 3)\n' +
      '  • 등가 잇수: z_v = z / cos(δ)  (스파이럴 베벨은 z_vn = z / (cos δ · cos³ β_m))\n' +
      '  • Constant Slot Width (Gleason Duplex / 5-Cut) vs Uniform Tooth Depth (Klingelnberg Cyclo-Palloid).',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-10300',
    code: 'ISO 10300:2023 (Part 1~3, TS 20:2021)',
    category: 'ISO',
    title: '베벨 및 하이포이드 기어 부하 용량 계산 (Load Capacity) [2023 개정]',
    content:
      '1. 최신 규격 구성 (2023년 전면 개정판 — 하이포이드 기어 통합 확대)\n' +
      '  • ISO 10300-1:2023 — 등가 원통기어(Virtual Cylindrical Gear) 변환 및 일반 영향계수 (K_A, K_v, K_Hβ-bevel)\n' +
      '  • ISO 10300-2:2023 — 치면 접촉 피로 강도 (Macropitting — Method B1 / B2 정격 공식)\n' +
      '  • ISO 10300-3:2023 — 치뿌리 굽힘 피로 강도 (Tooth Root Strength — σ_F)\n' +
      '  • ISO/TS 10300-20:2021 — 베벨·하이포이드 기어 스커핑 부하 용량 (플래시 온도법)\n\n' +
      '2. 베벨·하이포이드 기어 특유 설계 계수\n' +
      '  • 장착 강성 계수 K_Hβ-bevel : 양단 지지(Straddle) = 1.1~1.25 / 외팔 지지(Overhung) = 1.35~1.65\n' +
      '  • 치면 접촉 패턴(Tooth Contact Pattern) : 무부하 시 소단(Toe) 치우침 → 정격 하중 시 중앙 분산되도록 크라우닝 설계\n' +
      '  • 축방향 하중(Axial Thrust)이 회전 방향과 스파이럴 방향에 따라 반전되므로 베어링 예압·강성 검토 필수.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-17485',
    code: 'ISO 17485:2006',
    category: 'ISO',
    title: '베벨 기어 ISO 정밀도 등급 체계 (Bevel Gear System of Accuracy)',
    content:
      '1. 정밀도 등급 체계 (ISO 17485:2006 현행 · ISO 23509-1:2025 연계)\n' +
      '  • Class 2 (초정밀 연삭 마스터/항공) ~ Class 11 (일반 주조/단조), 숫자가 작을수록 고정밀\n' +
      '  • 인접 등급 간 공차비: 약 √2 (1.414배)\n\n' +
      '2. 주요 평가 항목\n' +
      '  • f_pt : 단일 피치 오차 (Single pitch deviation)\n' +
      '  • F_p  : 누적 피치 오차 (Total cumulative pitch deviation)\n' +
      '  • F_r  : 치홈 흔들림 (Runout)\n' +
      '  • 양면/단면 복합 오차(F_i\', f_i\', F_i\'\', f_i\'\') 및 치면 접촉 패턴(Contact Pattern) 보조 검증\n\n' +
      '3. 공법별 대표 등급\n' +
      '  • Class 4~5 : CNC 치면 연삭 스파이럴 베벨 (항공·고속 철도·정밀 로보틱스)\n' +
      '  • Class 6~7 : 래핑(Lapping) 마감 자동차 차동·액슬 스파이럴 베벨\n' +
      '  • Class 7~9 : 정밀 단조 / 일반 절삭 스트레이트 베벨.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-14521',
    code: 'ISO 14521:2026',
    category: 'ISO',
    title: '원통 웜 기어 부하 용량 계산 (Load Capacity of Worm Gears) [2026 정식 발행]',
    content:
      '1. 2026년 9월 정식 ISO 국제표준 승격 발행 (구 ISO/TS 14521:2020 대체)\n' +
      '  • 원통 웜 및 웜 휠 쌍(Cylindrical Worm Gears)의 종합 강도·수명·열용량 평가 국제 표준\n\n' +
      '2. 5대 핵심 평가 항목\n' +
      '  • ① 마모 부하 용량 (Wear — δ_W ≤ δ_Wlim): 청동 웜 휠 치면 마모량 및 안전율 S_W\n' +
      '  • ② 치면 피팅 강도 (Pitting — σ_Hm ≤ σ_HG): 접촉면압 안전율 S_H\n' +
      '  • ③ 웜 휠 치뿌리 파손 (Tooth Breakage — τ_F ≤ τ_FG): 전단응력 안전율 S_F\n' +
      '  • ④ 웜 축 처짐 (Worm Shaft Deflection — δ_m ≤ δ_lim): 과도한 휨으로 인한 편접촉 방지\n' +
      '  • ⑤ 열적 안전율 (Thermal Safety — θ_S ≤ θ_Slim): 높은 미끄럼 마찰 발열에 대한 오일 온도 한계 검토\n\n' +
      '3. 표준 적용 범위\n' +
      '  • 치면 미끄럼 속도 v_g ≤ 25 m/s (마모 계산은 > 0.1 m/s), 물림률 > 2.1, 중심거리 a ≥ 50 mm (소형은 Method A).',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-10064',
    code: 'ISO/TR 10064 (Part 1:2019, 3~6)',
    category: 'ISO',
    title: '기어 검사 실무 지침 (Code of Inspection Practice — 원통·베벨·CMM)',
    content:
      '1. 규격 구성 (ISO 1328 / ISO 17485 실무 동반 문서)\n' +
      '  • ISO/TR 10064-1:2019 (제3판) — 원통 기어 치면 측정 (최신 CMM·치형측정기 셋업, 필터링, 오차 해석)\n' +
      '  • ISO/TR 10064-2 (폐지) — 양면물림 검사는 ANSI/AGMA 915-2-B20 및 ISO 1328-2:2020으로 이관\n' +
      '  • ISO/TR 10064-3:1996 (Cor.2006) — 기어 블랭크, 축 평행도 및 중심거리 공차 권고\n' +
      '  • ISO/TR 10064-4:1998 — 치면 표면거칠기(R_a/R_z) 및 무부하/유부하 접촉 패턴 평가\n' +
      '  • ISO/TR 10064-5:2005 (Cor.2006) — 기어 측정기 평가 및 교정 권고 (ISO 18653 연계)\n' +
      '  • ISO/TR 10064-6:2009 — 베벨 기어 측정 방법 및 토포그래피(Ease-off) 검사 지침\n\n' +
      '2. 치면 오차 진단 요약 (ISO/TR 10064-1:2019)\n' +
      '  • 치형 기울기 f_Hα 과다 → 공구 압력각 오차, 연삭 휠 드레싱 오차, 열처리 변형\n' +
      '  • 치선 기울기 f_Hβ 과다 → 기계 축 기울어짐, 열처리 비틀림 풀림(Unwinding), 스핀들 편심.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-14104',
    code: 'ISO 14104:2017',
    category: 'ISO',
    title: '연삭 후 치면 템퍼링 에칭 검사 (Surface Temper Etch — Nital Etch)',
    content:
      '1. 개요 (ISO 14104:2017 제3판 · ANSI/AGMA ISO 14104-A17 완전 정합 · 구 AGMA 2007 대체)\n' +
      '  • 침탄·고주파 경화 기어의 치면 연삭 후 발생하는 국부 과열 손상(Grinding Burn)을 화학적 에칭(질산-알코올 용액, Nital)으로 검출하는 국제 표준\n\n' +
      '2. 템퍼링 손상 등급 분류 (Class A ~ E)\n' +
      '  • Class A : 이상 없음 (균일한 회색, 연삭 소손 없음)\n' +
      '  • Class B : 경미한 과템퍼링(Light Over-tempering — 옅은 암회색, 국부 영역 허용 여부 도면 지정)\n' +
      '  • Class C : 중등도 과템퍼링 (표면 경도 저하 시작, 고부하 기어 불합격)\n' +
      '  • Class D : 심한 과템퍼링 (진한 흑색, 표면 경도 급락 및 인장 잔류응력 발생)\n' +
      '  • Class E : 재경화 소손 (Rehardening Burn — 흰색 미템퍼 마르텐사이트 + 주변 흑색 테두리, 즉시 불합격 · 연삭균열 직결)\n\n' +
      '3. 현장 관리 포인트\n' +
      '  • 에칭 후 반드시 탈수·방청 처리 및 수소취성 방지 저온 베이킹(필요 시) 실시\n' +
      '  • 비파괴 전수 검사가 필요할 경우 바크하우젠 노이즈(Barkhausen Noise) 시험과 병행 교정.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-4468',
    code: 'ISO 4468:2020 / ISO 2490:2007',
    category: 'ISO',
    title: '기어 호브(Hob) 정밀도 등급 및 일체형 호브 기본 치수',
    content:
      '1. 기어 호브 정밀도 등급 (ISO 4468:2020 최신판 · DIN 3968 정합)\n' +
      '  • 적용 모듈: m = 0.5 ~ 40 mm, 단일/다줄(Multi-Start) 호브\n' +
      '  • 정밀도 등급: AAA (초초정밀), AA (초정밀 정삭), A (정밀 정삭), B (일반 정삭), C/D (황삭·프리호빙)\n' +
      '  • 주요 검사 항목: 호브 내경·보스 흔들림, 1회전/3회전 리드 오차(f_H), 절삭날 치형 오차, 홈 분할 피치 오차, 레이크면 평행도\n\n' +
      '2. 일체형 호브 기본 치수 (ISO 2490:2007)\n' +
      '  • 모듈별 호브 외경(d_a0), 전체 길이(L), 축경(d_B), 키홈/테논 드라이브 치수 표준화\n' +
      '  • 호브 장착 시 양단 테이퍼/보스 런아웃 ≤ 0.003~0.005 mm 관리가 기어 치형 오차(f_fα) 저감의 핵심.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-18653',
    code: 'ISO 18653:2003',
    category: 'ISO',
    title: '개별 기어 측정기(CMM·치형측정기) 교정 및 성능 평가 규격',
    content:
      '1. 목적 및 적용 (ISO 18653:2003 현행 유효 · VDI/VDE 2612/2613 연계)\n' +
      '  • 전용 기어 측정기(GMM) 및 기어 소프트웨어 탑재 3차원 측정기(CMM)의 측정 불확도(Uncertainty)와 교정 절차를 규정\n\n' +
      '2. 표준 교정용 마스터 아티팩트 (Master Artifacts)\n' +
      '  • 인볼루트 마스터 (Involute Artifact): 치형 오차(F_α, f_Hα, f_fα) 검증\n' +
      '  • 헬릭스/리드 마스터 (Helix Artifact): 치선 오차(F_β, f_Hβ, f_fβ) 검증\n' +
      '  • 피치/인덱스 마스터 (Pitch Artifact): 단일·누적 피치 오차(f_p, F_p) 및 로터리 테이블 검증\n' +
      '  • 마스터 기어 (Master Gear): 복합 검증 및 일상 점검\n\n' +
      '3. 측정 신뢰성 기준\n' +
      '  • 측정기 불확도 U_95는 기어 공차의 1/5 ~ 1/10 이하 권장 (ISO 5급 이상 검사 시 항온실 20±1°C 필수).',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-14635',
    code: 'ISO 14635:2023 (Part 1~3)',
    category: 'ISO',
    title: 'FZG 기어 오일 스커핑·극압 성능 시험법 [2023 최신 개정]',
    content:
      '1. 2023년 전 파트 최신 개정 (ISO 14635-1/2/3:2023)\n' +
      '  • 기어 윤활유의 스커핑(Scuffing) 하중 지지 능력을 평가하는 세계 표준 FZG 백투백(Back-to-Back) 시험기 규격\n' +
      '  • ISO 6336-20/21 스커핑 강도 계산의 오일 허용 부하단계(Failure Load Stage, FLS) 입력 근거\n\n' +
      '2. 파트별 시험 조건\n' +
      '  • ISO 14635-1:2023 (Method A/8.3/90) : 일반 산업용·자동차 기어 오일 표준 시험 (피치선속도 8.3 m/s, 90°C, 12단계)\n' +
      '  • ISO 14635-2:2023 (Method A10/16.6R/120) : 고극압(High EP) 하이포이드·고부하 기어 오일용 (16.6 m/s, 120°C)\n' +
      '  • ISO 14635-3:2023 (Method A/2.8/50) : 반유동 기어 그리스(Semi-fluid Gear Grease) 전용 시험\n\n' +
      '3. 실무 오일 선정 지표\n' +
      '  • 일반 산업용 감속기 오일: FZG A/8.3/90 ≥ 12단 (FLS ≥ 12) 권장\n' +
      '  • 저점도 EV 감속기 오일: 낮은 점도에서도 스커핑 방지를 위해 FZG ≥ 10~12단 및 마이크로피팅(FVA 54) High 등급 확인.',
    updatedAt: NOW,
  },
  {
    id: 'ref-iso-8579',
    code: 'ISO 8579-1:2002 / ISO 20816-9:2020',
    category: 'ISO',
    title: '기어 유닛 소음·진동 인수 시험 규격 (Noise & Vibration Acceptance)',
    content:
      '1. 기어 유닛 소음(공기전달음) 인수 시험 — ISO 8579-1:2002\n' +
      '  • 밀폐형 기어 감속기의 음향 파워 레벨(L_WA) 및 음압 레벨(L_pA) 측정 조건·등급 규정\n' +
      '  • 치면 맞물림 주파수(GMF = z · n / 60 [Hz]) 및 그 고조파(2×, 3× GMF), 사이드밴드(축 회전주파수 변조) 분석\n\n' +
      '2. 기어 유닛 기계 진동 평가 — ISO 20816-9:2020 (구 ISO 8579-2 대체!)\n' +
      '  • 구 ISO 8579-2:1993은 폐지되었으며, 현행 기어박스 진동 평가 표준은 ISO 20816-9:2020으로 통합 대체됨\n' +
      '  • 하우징 진동 속도(mm/s RMS) 및 축 상대 진동 변위(μm p-p) 기반 Zone A(신규 우수) ~ Zone D(손상 위험) 판정\n\n' +
      '3. EV·고속 기어 NVH 저감 설계 포인트\n' +
      '  • 전달 오차(Transmission Error, TE) 최소화: 마이크로 지오메트리(Tip/Root Relief, Lead Crowning, Twist 보정)\n' +
      '  • 총 물림률 ε_γ 극대화(정수 잇줄 물림률 ε_β ≈ 1.0 또는 2.0) 및 ISO 5급 이상 치면 연삭/호닝.',
    updatedAt: NOW,
  },

  // ===================== AGMA (Latest up to 2025/2026) =====================
  {
    id: 'ref-agma-2015',
    code: 'ANSI/AGMA ISO 1328-1-B14 / 2015-2-B15',
    category: 'AGMA',
    title: 'AGMA 원통 기어 정밀도 등급 (A/ISO 등급 ↔ 구 Q등급 대응 및 양면물림)',
    content:
      '1. 현행 AGMA 원통 기어 정밀도 표준 체계\n' +
      '  • ANSI/AGMA ISO 1328-1-B14 : 개별 치면 오차(f_p, F_p, F_α, F_β) — 구 ANSI/AGMA 2015-1-A01 및 2000-A88을 ISO 1328-1:2013과 완전 정합\n' +
      '  • ANSI/AGMA 2015-2-B15 : 양면 물림 반경방향 복합 오차(F_i\'\', f_i\'\', 구 -2-A06 대체)\n' +
      '  • 숫자가 작을수록 고정밀 (ISO 1328-1과 동일한 방향성)\n\n' +
      '2. 구 AGMA 2000-A88 (Q등급) ↔ 신 AGMA 2015/ISO 1328 (A/ISO 등급) 근사 대응표\n' +
      '  • AGMA Q14~Q15  ≈  AGMA A2 ~ A3  ≈  ISO 2 ~ 3급  (마스터/초고속)\n' +
      '  • AGMA Q12~Q13  ≈  AGMA A4 ~ A5  ≈  ISO 4 ~ 5급  (EV/항공/정밀연삭)\n' +
      '  • AGMA Q10~Q11  ≈  AGMA A6 ~ A7  ≈  ISO 6 ~ 7급  (자동차 변속기/산업용 정밀)\n' +
      '  • AGMA  Q8~Q9   ≈  AGMA A8 ~ A9  ≈  ISO 8 ~ 9급  (일반 호빙/산업기계)\n' +
      '  • AGMA  Q6~Q7   ≈  AGMA A10~A11  ≈  ISO 10~11급  (저속/농기계)\n\n' +
      '3. 도면 주의 사항\n' +
      '  • 구 AGMA 2000의 Q등급은 숫자가 클수록 고정밀이었으나, AGMA 2015/ISO 1328-1-B14부터는 숫자가 작을수록 고정밀로 전환됨.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-2001',
    code: 'ANSI/AGMA 2101-E25 (구 2001/2101-D04)',
    category: 'AGMA',
    title: '스퍼·헬리컬 기어 면압·굽힘 강도 정격 [2025년 7월 대개정 최신판]',
    content:
      '1. 2025년 7월 대개정 핵심 사항 (ANSI/AGMA 2101-E25)\n' +
      '  • 약 20년 만에 전면 개정되어 구 ANSI/AGMA 2101-D04 (메트릭) 및 2001-D04 (인치) 체계를 현대화 대체\n' +
      '  • ISO 6336 단순 복제가 아닌 AGMA 고유 정격 체계(응용표준 연계성)를 유지하면서 동하중·하중분포·수명계수·공식 정밀도 대폭 개선\n\n' +
      '2. 핵심 응력 및 허용 조건 (SI 단위계)\n' +
      '  • 굽힘 응력: σ_F = F_t · K_o · K_v · K_s · (1 / (b · m_t)) · (K_H · K_B / Y_J)  ≤  (σ_FP · Y_N) / (S_F · Y_θ · Y_Z)\n' +
      '  • 접촉 응력: σ_H = Z_E · √(F_t · K_o · K_v · K_s · (K_H / (d_w1 · b)) · (Z_R / Z_I))  ≤  (σ_HP · Z_N · Z_W) / (S_H · Y_θ · Y_Z)\n' +
      '  • K_B (림 두께 계수): 백업비 m_B = t_R / h_t < 1.2 일 때 림 굽힘 증폭 보정 필수!\n\n' +
      '3. 침탄강 (Carburized & Hardened, 58~62 HRC) AGMA 소재 등급\n' +
      '  • Grade 1 (일반 상용): σ_HP ≈ 1,240 MPa,  σ_FP ≈ 380 MPa\n' +
      '  • Grade 2 (청정강/품질관리): σ_HP ≈ 1,550 MPa,  σ_FP ≈ 450 MPa\n' +
      '  • Grade 3 (진공용해/항공급): σ_HP ≈ 1,895 MPa,  σ_FP ≈ 515 MPa',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-2003',
    code: 'ANSI/AGMA 2003-D19',
    category: 'AGMA',
    title: '스트레이트·스파이럴·제롤 베벨 기어 강도 정격 계산 [D19 개정판]',
    content:
      '1. 적용 대상 (ANSI/AGMA 2003-D19 현행 최신판 · 구 C10 개정)\n' +
      '  • 스트레이트 베벨(Straight), 제롤 베벨(Zerol), 스파이럴 베벨(Spiral Bevel) 기어의 면압(Pitting) 및 치뿌리 굽힘 강도 정격\n\n' +
      '2. 핵심 응력 식 (SI 단위계)\n' +
      '  • 접촉 응력: s_c = Z_E · √((2000·T_1 / (b·d_1²)) · (K_A·K_v·K_Hβ·Z_xc / Z_I))\n' +
      '  • 굽힘 응력: s_t = (2000·T_1 / (b·d_1·m_et)) · (K_A·K_v·K_Hβ·Y_x / (Y_β·Y_J))\n\n' +
      '3. 실무 설계 체크포인트\n' +
      '  • 크라우닝 계수 Z_xc : 정상 크라우닝 시 1.5, 비크라우닝 시 2.0\n' +
      '  • 하중 분포 계수 K_Hβ : 하우징 변형과 피니언 축 처짐에 매우 민감 (FEM 변형 해석 병행 권장)\n' +
      '  • 연삭(Grinding) vs 래핑(Lapping) 마감 및 ISO 10300:2023 결과와 교차 검증 권장.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-2002',
    code: 'ANSI/AGMA 2002-D19',
    category: 'AGMA',
    title: '기어 치두께 측정 및 백래시 규격 (Tooth Thickness & Backlash) [D19 개정판]',
    content:
      '1. 4대 치두께 측정법 (ANSI/AGMA 2002-D19 현행 최신판 · 구 C16 개정)\n' +
      '  • 오버핀/볼 측정 (Measurement Over Pins / Balls — MOP, MBP)\n' +
      '  • 걸치기 이두께 (Span Measurement — W_k, Base Tangent Length)\n' +
      '  • 현치두께 (Chordal Tooth Thickness — s_c, 치형 버니어 캘리퍼스)\n' +
      '  • 양면 물림 중심거리 (Functional Tooth Thickness via Composite Tester)\n\n' +
      '2. 측정법 선정 가이드\n' +
      '  • 걸치기(W_k) : 외경 공차 영향 없음, 헬리컬 기어에서 치폭이 충분할 때 가장 신속·정확\n' +
      '  • 오버핀(MOP) : 치폭이 좁은 헬리컬 기어, 소잇수 피니언, 내치 기어(MBP)에 필수\n' +
      '  • 헬리컬 기어 외치 핀 측정 시 원통 핀 대신 구형 볼(Ball) 사용 권장 (접촉점 왜곡 방지)\n\n' +
      '3. 권장 최소 원주 백래시 (Normal Backlash, mm)\n' +
      '  • m 1.0~2.0 : 0.04 ~ 0.08 mm   |   m 2.5~4.0 : 0.08 ~ 0.15 mm   |   m 5.0~8.0 : 0.15 ~ 0.25 mm',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-908',
    code: 'AGMA 908-B89',
    category: 'AGMA',
    title: '기어 형상 계수 (Geometry Factors J, I) 산정 가이드',
    content:
      '1. 굽힘 형상 계수 J (Y_J)\n' +
      '  • 치뿌리 필렛 응력집중(K_f), 치형 두께, 하중 작용점(HPSTC — Highest Point of Single Tooth Contact) 반영\n' +
      '  • 양(+)전위 적용 및 치뿌리 풀필렛(Full Fillet Root) 호브 사용 시 J값 최대 15~25% 향상\n' +
      '  • 헬리컬 기어는 하중 분담 계수(m_N) 효과로 동일 모듈 평기어 대비 J값이 높음\n\n' +
      '2. 면압 형상 계수 I (Z_I)\n' +
      '  • I = (cos α_t · sin α_t / (2 · m_N)) · (m_G / (m_G ± 1))  (+ 외접, - 내접)\n' +
      '  • 기어비 m_G = z₂/z₁가 커지거나 압력각 α가 증가(20° → 25°)할수록 I 증가(접촉응력 감소).',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-1012',
    code: 'ANSI/AGMA 1012-H23',
    category: 'AGMA',
    title: '기어 용어 및 기호 정의 (Gear Nomenclature & Symbols) [2023 개정]',
    content:
      '1. 2023년 최신 개정 핵심 사항 (구 ANSI/AGMA 1012-G05 대체)\n' +
      '  • 미국 인치 단위 혼용을 폐지하고 메트릭(SI) 단일 체계로 전환\n' +
      '  • ISO 1122 및 ISO 21771-1과의 용어·기호 정합성을 대폭 강화하여 글로벌 도면·소프트웨어 호환성 확보\n\n' +
      '2. 주요 정의 영역\n' +
      '  • 기어 유형 분류: 평행축(스퍼/헬리컬/더블헬리컬), 교차축(베벨), 엇갈림축(하이포이드/웜/크로스헬리컬)\n' +
      '  • 치형 수정 용어: Tip/Root Relief, Profile/Lead Crowning, End Relief, Helix Slope Modification(Twist)\n' +
      '  • 오차 및 공차 기호: ISO 1328-1 / AGMA 2015 체계의 f_p, F_p, F_α, F_β, F_r 일원화.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-1010',
    code: 'ANSI/AGMA 1010-F14 (R2025)',
    category: 'AGMA',
    title: '기어 치면 마모·파손 외관 분류 표준 (Wear & Failure) [2025 재확인]',
    content:
      '1. 개요 (ANSI/AGMA 1010-F14 · 2025년 재확인 · ISO 10825-1:2022 상호 대응)\n' +
      '  • 현장 파손품 검사 시 엔지니어·고객·열처리 업체 간 동일한 용어로 손상 모드를 판정하기 위한 기준\n\n' +
      '2. 주요 손상 모드 판별 요약\n' +
      '  • 마모 (Wear): 접착(Adhesion), 연마(Abrasion), 연마광택(Polishing), 부식(Corrosion), 프레팅(Fretting), 전식(Electric Discharge)\n' +
      '  • 스커핑 (Scuffing): 치끝/치뿌리 고미끄럼 영역의 거친 찢김 자국 (유막 파단·과열)\n' +
      '  • 소성 유동 (Plastic Deformation): 피치선 부근 리플링·리징, 치끝 버(Burr) 밀림\n' +
      '  • 헤르츠 피로 (Hertzian Fatigue): 마이크로피팅(10~20 μm 미세 피트) / 매크로피팅(초기→진행→스폴링)\n' +
      '  • 파손 (Breakage): 치뿌리 굽힘 피로(비치마크 관찰), 치면 하부 피로(TFF), 충격 과부하 파단.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-2004',
    code: 'ANSI/AGMA 2004-C08 (R2025)',
    category: 'AGMA',
    title: '기어 소재·열처리·공정 매뉴얼 (Materials & Heat Treatment) [2025 재확인]',
    content:
      '1. 개요 (ANSI/AGMA 2004-C08 · 2025년 4월 재확인)\n' +
      '  • 기어용 철강/비철 소재 선정, 단조·기계가공·열처리·표면처리 전반을 다루는 AGMA 핵심 실무 매뉴얼\n\n' +
      '2. 열처리 공법별 특성 비교\n' +
      '  • 침탄 소입 (Carburizing & Quenching): 58~62 HRC, 깊은 경화층(0.4~2.5 mm), 최고 면압·굽힘 강도, 변형 커서 후연삭 권장\n' +
      '  • 가스/플라즈마 질화 (Nitriding): 60~65 HRC, 얕은 경화층(0.2~0.6 mm), 500~530°C 저온 처리로 열처리 변형 극소\n' +
      '  • 고주파 소입 (Induction Hardening): 50~58 HRC, 대형 기어·치면/치홈 선택 경화(Contour Hardening 시 굽힘강도 우수)\n' +
      '  • 조질 (Through Hardening): 28~38 HRC, 열처리 후 호빙/셰이핑 가공 가능 (비용 효율적, 중·저하중용)\n\n' +
      '3. 후처리 및 강화 공정\n' +
      '  • 쇼트피닝(Shot Peening): 치뿌리 압축 잔류응력 부여 → 굽힘 피로강도 15~25% 향상\n' +
      '  • 심냉처리(Sub-zero / Cryogenic Treatment): 과도한 잔류 오스테나이트를 마르텐사이트로 변태시켜 치수 안정화.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-923',
    code: 'AGMA 923-C22',
    category: 'AGMA',
    title: '강·주철 기어 금속조직 품질 사양 (Metallurgical Specs) [2022 개정]',
    content:
      '1. 개요 (AGMA 923-C22 — 2022년 최신 개정 · ANSI/AGMA 2101-E25 Grade 1/2/3 근거 규격)\n' +
      '  • 기어 강도 등급(Grade 1 / Grade 2 / Grade 3)을 달성하기 위해 강재 및 열처리 후 반드시 만족해야 할 금속조직·비파괴 검사 기준\n\n' +
      '2. 침탄강 등급별 핵심 관리 항목 (Grade 1 → Grade 2 → Grade 3)\n' +
      '  • 강재 청정도 (ASTM E45 개재물) 및 초음파 탐상(UT) / 자분탐상(MT) 합격 기준 강화\n' +
      '  • 표면 탄소 농도: 0.70 ~ 1.00% C (망상 탄화물 금지, Grade 2/3은 구상화 분산 필수)\n' +
      '  • 잔류 오스테나이트 (Retained Austenite): Grade 1 ≤ 30%, Grade 2/3 ≤ 20~25%\n' +
      '  • 입계 산화 (IGO — Intergranular Oxidation) 깊이: Grade 2/3일수록 엄격 제한 (또는 연삭으로 완전 제거)\n' +
      '  • 오스테나이트 결정입도 (ASTM Grain Size): No. 5 이상 미세립 유지.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-925',
    code: 'AGMA 925-B22',
    category: 'AGMA',
    title: '윤활이 기어 치면 손상에 미치는 영향 (Lubrication & Surface Distress) [2022 개정]',
    content:
      '1. 개요 (AGMA 925-B22 — 2022년 최신 개정 · ISO/TS 6336-20/22와 보완 관계)\n' +
      '  • 윤활 조건에 따른 스커핑(Scuffing), 마모(Wear), 마이크로피팅(Micropitting) 발생 위험을 정량 예측하는 AGMA 정보시트\n\n' +
      '2. 3대 핵심 해석 지표\n' +
      '  • ① 탄성유체윤활(EHL) 최소 유막 두께 h_min 및 비유막 두께비 λ = h_min / σ_rms\n' +
      '    - λ < 0.4 : 경계 윤활 (마모·마이크로피팅 고위험)\n' +
      '    - 0.4 ≤ λ ≤ 1.0 : 혼합 윤활 (EP/AW 첨가제 및 표면조도 관리 필수)\n' +
      '    - λ > 1.0 ~ 2.0 : 완전 유막 윤활 (피로 수명 대폭 향상)\n' +
      '  • ② 플래시 온도 T_fl 및 총 접촉 온도 T_c = T_M + T_fl (Blok 이론 기반 스커핑 확률 산출)\n' +
      '  • ③ 저속 고하중 / 고속 EV 저점도 오일 조건별 점도·첨가제·표면거칠기(R_a) 트레이드오프 분석.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-9005',
    code: 'ANSI/AGMA 9005-F16 / 955-A22',
    category: 'AGMA',
    title: '산업용 기어 윤활 표준 (Industrial Gear Lubrication)',
    content:
      '1. 규격 구성\n' +
      '  • ANSI/AGMA 9005-F16 (구 E02 대체 현행) — 밀폐형·개방형 산업용 기어 윤활유 선정·점도 등급(ISO VG)·관리 표준\n' +
      '  • AGMA 955-A22 (2022 발행) — 기어 윤활유 성능·호환성·모니터링 최신 보완 정보시트\n\n' +
      '2. 윤활유 분류 및 점도 선정\n' +
      '  • R&O (방청·산화방지유): 저·중부하 일반 기어\n' +
      '  • EP (극압유, 황-인계): 고부하·충격하중 산업용/하이포이드 기어 (단, 청동 웜 휠 부식성 주의!)\n' +
      '  • 합성유 (PAO / PAG / Ester): 광범위 온도(-30~120°C), 높은 점도지수(VI), 웜 기어 효율 향상(PAG)\n' +
      '  • 피치선속도 v가 높을수록 저점도(ISO VG 68~150), 저속·고부하일수록 고점도(ISO VG 220~680) 선정\n\n' +
      '3. 윤활 방식 전환 기준\n' +
      '  • 비말 윤활(Splash): v ≤ 12~15 m/s (교반 손실 및 발열 한계)\n' +
      '  • 강제 분사 윤활(Forced Spray/Jet): v > 15 m/s 또는 고출력 밀도 감속기 (냉각 + 윤활 동시 수행).',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-915',
    code: 'ANSI/AGMA 915-1 / 915-2-B20 (R2025)',
    category: 'AGMA',
    title: '기어 검사 실무 지침 (Inspection Practices — 개별·양면물림·축) [2025 재확인]',
    content:
      '1. 규격 구성 (ANSI/AGMA 2015 / ISO 1328 검사 실무 동반 문서)\n' +
      '  • AGMA 915-1-A02 : 원통 기어 개별 오차(치형·치선·피치·흔들림) 측정·해석 실무\n' +
      '  • ANSI/AGMA 915-2-B20 (2025년 4월 재확인) : 양면 물림 반경방향 복합 측정(Double-Flank Composite) 실무\n' +
      '  • AGMA 915-3-A99 : 기어 블랭크, 축 평행도, 중심거리 공차 실무\n\n' +
      '2. 양면 물림 검사 핵심 실무 (915-2-B20)\n' +
      '  • 마스터 기어 정밀도는 피측정 기어보다 최소 2~3등급 이상 고정밀 선정\n' +
      '  • 측정 하중(Spring Force)은 모듈에 비례해 설정하여 과도한 치면 탄성변형·마모 방지\n' +
      '  • 복합 검사 차트의 장주기(1회전) 성분 = 편심/런아웃, 단주기(잇수 주기) 성분 = 치형/피치/타흔으로 분리 진단.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-6011',
    code: 'ANSI/AGMA 6011-K25',
    category: 'AGMA',
    title: '고속 헬리컬 기어 유닛 규격 (High Speed Helical Gear Units) [2025 최신 개정]',
    content:
      '1. 2025년 9~10월 최신 개정 (ANSI/AGMA 6011-K25 · 구 J14 대체)\n' +
      '  • 고속 터빈·압축기·발전기·고속 테스트벤치 및 고속 전동 드라이브용 헬리컬 기어 유닛 설계·제조·시험 표준\n\n' +
      '2. 고속 기어 적용 기준\n' +
      '  • 피치선속도 v ≥ 35 m/s 또는 입력/출력 회전수 n ≥ 4,500 rpm (또는 둘 다 해당 시)\n\n' +
      '3. 핵심 설계·품질 요구사항\n' +
      '  • 정밀도: ANSI/AGMA ISO 1328-1 Class 4~5 이상 정밀 연삭 + 정밀 치형·치선 수정\n' +
      '  • 로터 동역학: 측방향/비틀림 위험속도(Critical Speed) 해석 및 ISO 1940/21940 G1.0~G2.5 정밀 동밸런싱\n' +
      '  • 윤활·냉각: 강제 오일 제트 분사(진입부/이탈부 냉각), 원심 오일 바람막이(Shroud/Baffle)로 풍손·교반손실 최소화\n' +
      '  • 베어링 및 진동: 유체동압 저널 베어링(Tilting-pad 등) 적용 및 공장 무부하/부하 시운전 진동·소음 검증.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-6013',
    code: 'ANSI/AGMA 6013-B16 / 6113-B16 (R2021)',
    category: 'AGMA',
    title: '산업용 밀폐형 감속기 표준 (Industrial Enclosed Gear Drives)',
    content:
      '1. 규격 구성 (6013: 인치 단위 / 6113: 메트릭 SI 단위 · 2021 재확인)\n' +
      '  • 평행축(스퍼/헬리컬), 직교축(베벨/헬리컬-베벨) 밀폐형 산업용 감속기의 기계적·열적 정격 통합 표준\n\n' +
      '2. 기계적 정격 vs 열적 정격 (Thermal Rating)\n' +
      '  • 기계적 정격 (P_mech): ANSI/AGMA 2101 / 2003 강도 계산 기반 (서비스 계수 SF / 응용계수 K_o 적용)\n' +
      '  • 열적 정격 (P_therm): 외부 냉각 없이 오일 섬프 온도가 허용 한계(일반 93°C / 합성유 더 높음)를 넘지 않는 연속 전달 동력\n' +
      '  • 연속 운전 감속기에서는 기계적 강도가 충분해도 열적 정격 부족 시 쿨링 팬·오일 쿨러 추가 필수!\n\n' +
      '3. 대표 서비스 계수 (Service Factor, 일 10시간 운전 기준)\n' +
      '  • 균일 부하(U): 1.00   |   중간 충격(M): 1.25   |   중충격(H): 1.75 (24시간 연속 운전 시 +0.25 가산).',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-6123',
    code: 'ANSI/AGMA 6123-B06',
    category: 'AGMA',
    title: '밀폐형 유성(Epicyclic / Planetary) 기어 드라이브 설계 매뉴얼',
    content:
      '1. 적용 범위 (메트릭 에디션 · EV/로봇/풍력/항공 유성감속기 핵심 참고 표준)\n' +
      '  • 선기어(Sun) · 유성기어(Planet) · 링기어(Ring/Internal) · 캐리어(Carrier) 구성의 동축 유성 감속기 설계 지침\n\n' +
      '2. 유성 기어 특유 핵심 설계 항목\n' +
      '  • 조립 조건 (Assembly Condition): (z_Sun + |z_Ring|) / N_p = 정수 (등간격 배치 시)\n' +
      '  • 인접 조건 (Adjacent Condition): 유성기어 외경 d_ap < 2 · a_w · sin(180° / N_p) - 여유틈새\n' +
      '  • 하중 분배 계수 (Mesh Load Factor, K_γ): 피치·캐리어 핀 위치 오차로 인해 N_p개 유성기어에 하중이 불균등 분배되는 효과 반영\n' +
      '    - 플로팅 멤버(Floating Sun/Ring) 미적용 시 K_γ = 1.15~1.35, 정밀 플로팅 + ISO 5급 연삭 시 K_γ ≈ 1.05~1.12\n' +
      '  • 링기어 림 두께 계수(K_B) 및 고속 회전 시 유성기어 원심력·유성 베어링 수명(L_10) 검토 필수.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-6001',
    code: 'ANSI/AGMA 6001-F19',
    category: 'AGMA',
    title: '밀폐형 기어 드라이브 구성품(축·베어링·키·볼트) 설계 표준',
    content:
      '1. 개요 (ANSI/AGMA 6001-F19 현행 · 6013/6113 감속기 표준의 구성품 설계 기준)\n' +
      '  • 기어 치형 외에 감속기 신뢰성을 좌우하는 축(Shaft), 구름 베어링, 키(Key), 스플라인, 체결 볼트, 하우징 설계 공식 제공\n\n' +
      '2. 핵심 설계 기준\n' +
      '  • 기어 축 (Shaft): 굽힘 모멘트 + 비틀림 토크 조합 피로 안전율(Modified Goodman / ASME) 및 단차 필렛 응력집중계수(K_t) 적용\n' +
      '  • 축 처짐 한계: 기어 맞물림 위치의 기울기(Slope) 및 처짐량이 치면 편접촉(K_Hβ 증가)을 유발하지 않도록 강성 설계\n' +
      '  • 베어링: ISO 281 기반 정격 수명 L_10h 산출 (일반 산업용 20,000~50,000시간 이상 목표)\n' +
      '  • 키·스플라인·억지끼워맞춤(Press/Shrink Fit): 최대 피크 토크(200~300% 과부하) 기준 면압·전단 안전율 검증.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-2005',
    code: 'ANSI/AGMA 2005-D03 / 2009-B01',
    category: 'AGMA',
    title: '베벨 기어 설계 매뉴얼 및 분류·공차·측정 규격 (ISO 23509 연계)',
    content:
      '1. 규격 구성\n' +
      '  • ANSI/AGMA 2005-D03 (R2008) — 베벨 기어 설계 매뉴얼 (치형 비율, 블랭크 설계, 지지 강성, 장착 공차, 백래시)\n' +
      '  • ANSI/AGMA 2009-B01 (R2012) — 베벨 기어 정밀도 분류(B3~B11), 공차 및 측정 방법\n' +
      '  • 최신 국제 정합: 기하학은 ISO 23509-1:2025, 정밀도는 ISO 17485, 측정 실무는 ISO/TR 10064-6과 함께 병행 적용\n\n' +
      '2. 베벨 기어 장착·치면 패턴 실무 기준\n' +
      '  • 장착 거리(Mounting Distance, MD) 공차: ±0.025 ~ ±0.05 mm 정밀 심(Shim) 조정 필수\n' +
      '  • 무부하 접촉 패턴을 치폭 중앙~약간 소단(Toe) 측에 배치하여 부하 시 대단(Heel) 치끝 집중(Edge Loading) 방지.',
    updatedAt: NOW,
  },
  {
    id: 'ref-agma-2011',
    code: 'ANSI/AGMA 2011-B14 / ISO 14104-A17',
    category: 'AGMA',
    title: '원통 웜 기어 공차·검사(2025 정오 반영) 및 연삭 소손 에칭 표준',
    content:
      '1. 원통 웜 기어 정밀도 및 검사 — ANSI/AGMA 2011-B14 (2025 정오/업데이트 반영)\n' +
      '  • 원통 웜(Worm) 및 웜 휠(Wormgear)의 정밀도 등급, 리드/피치/치형 오차 및 양면 물림 복합 검사 기준\n' +
      '  • 강도·열용량 계산은 최신 정식 국제표준 ISO 14521:2026 및 ANSI/AGMA 6034-B92와 연계 참조\n\n' +
      '2. 연삭 소손 템퍼링 에칭 검사 — ANSI/AGMA ISO 14104-A17 (구 AGMA 2007 대체!)\n' +
      '  • 구 ANSI/AGMA 2007-C00은 폐지되고 ISO 14104:2017을 전면 채택한 ANSI/AGMA ISO 14104-A17로 통합됨\n' +
      '  • 연삭 후 나이탈(Nital) 에칭을 통해 Class A~E 연삭 소손 등급 판정 (Class E 재경화 소손 엄격 금지).',
    updatedAt: NOW,
  },

  // ===================== DIN =====================
  {
    id: 'ref-din-3960',
    code: 'DIN 3960 / 3961 / 3962',
    category: 'DIN',
    title: '원통 기어 기초 기하 및 정밀도 등급 (DIN 1~12)',
    content:
      '1. 독일 DIN 원통 기어 표준 체계 (유럽·자동차 업계 광범위 사용)\n' +
      '  • DIN 3960 : 인볼루트 원통 기어 기하학 정의 및 기호 체계 (ISO 21771의 모체)\n' +
      '  • DIN 3961 : 기어 공차 원리 및 계산 공식\n' +
      '  • DIN 3962 Part 1~3 : 개별 오차 공차표 (DIN Class 1 ~ 12)\n' +
      '    - Part 1: 치형 오차 (F_α, f_fα, f_Hα)\n' +
      '    - Part 2: 치선 오차 (F_β, f_fβ, f_Hβ)\n' +
      '    - Part 3: 피치 및 흔들림 오차 (f_p, F_p, F_r)\n\n' +
      '2. DIN 3962 vs ISO 1328-1 비교 포인트\n' +
      '  • 동일 숫자 등급(예: DIN 6 vs ISO 6)은 실무적으로 거의 동등 수준\n' +
      '  • 단, DIN 3962는 f_Hα(기울기)/f_fα(형상)를 별도 분리 관리하며 도면 표기에 "DIN 3962-6" 형식으로 흔히 기재됨.',
    updatedAt: NOW,
  },
  {
    id: 'ref-din-3967',
    code: 'DIN 3967',
    category: 'DIN',
    title: '기어 치두께 공차 및 백래시 체계 (Tooth Thickness Allowance & Tolerance)',
    content:
      '1. DIN 3967 표기법 (예: e25, f24, h23)\n' +
      '  • 앞 알파벳 (a ~ h, cd, de 등) : 상한 치두께 편차 A_sne (백래시 크기 결정)\n' +
      '    - a, b, c : 큰 백래시 (고온·오염·저정밀 환경)\n' +
      '    - d, e, f : 일반 동력전달 및 자동차/감속기 표준 (가장 많이 사용: e, f)\n' +
      '    - g, h    : 최소 백래시 / 정밀 서보·로봇 감속기 (h는 상한 편차 0)\n' +
      '  • 뒤 숫자 (21 ~ 30) : 치두께 공차폭 T_sn (가공 정밀도 등급)\n' +
      '    - 21 ~ 23 : 정밀 연삭 (Grinding)\n' +
      '    - 24 ~ 25 : 쉐이빙 / 고정밀 호빙\n' +
      '    - 26 ~ 27 : 일반 호빙 / 셰이핑\n\n' +
      '2. 실무 도면 적용 예시\n' +
      '  • EV 감속기 연삭 기어: DIN 3967 - f23 또는 e24\n' +
      '  • 일반 산업용 호빙 기어: DIN 3967 - e25 또는 d26.',
    updatedAt: NOW,
  },
  {
    id: 'ref-din-3990',
    code: 'DIN 3990',
    category: 'DIN',
    title: '원통 기어 부하 용량 계산 (ISO 6336 모체 규격)',
    content:
      '1. 구성 (DIN 3990 Part 1 ~ 6)\n' +
      '  • ISO 6336의 직접적인 모체 규격으로, 유럽 KISSsoft / FVA Workbench 해석에서 병행 참조\n' +
      '  • Part 1: 기본 원리 및 영향 계수\n' +
      '  • Part 2: 치면 접촉 강도 (Grübchen / Pitting)\n' +
      '  • Part 3: 치뿌리 굽힘 강도 (Zahnfuß / Root Bending)\n' +
      '  • Part 4: 스커핑 부하 용량 (Fressen / Scuffing — 플래시 온도법 & 적분 온도법)\n' +
      '  • Part 5: 내구성 수치 및 소재 품질 (MQ/ML/ME)\n\n' +
      '2. DIN 3990 vs ISO 6336 주요 차이\n' +
      '  • DIN 3990-3의 치뿌리 응력 계산 시 30° 접선법(30° Tangent Method)으로 위험 단면 s_Fn 결정\n' +
      '  • 저사이클 영역의 수명계수(Y_NT, Z_NT) 및 치수계수(Y_X) 곡선에 미세 차이 존재.',
    updatedAt: NOW,
  },
  {
    id: 'ref-din-5480',
    code: 'DIN 5480',
    category: 'DIN',
    title: '기준 원 중심 인볼루트 스플라인 (30°, 정수 기준경 d_B 체계)',
    content:
      '1. DIN 5480 핵심 특징 (유럽·자동차 샤프트 표준)\n' +
      '  • 표준 압력각: α = 30°\n' +
      '  • 기준 외경(Reference Diameter, d_B)을 베어링·오일실 치수에 맞춰 정수로 고정하고, 전위계수(x)를 조절하여 치형을 맞춤!\n' +
      '  • 표기 예시: DIN 5480 - W 30 × 1.25 × 22 × 8f  (W=외치 샤프트, N=내치 허브)\n' +
      '    - d_B = 30 mm, m = 1.25 mm, z = 22, 공차 등급 8f\n\n' +
      '2. 기본 치수 관계식\n' +
      '  • 기준 피치원: d = m · z\n' +
      '  • 외치 이끝원: d_a1 = d_B - 0.2m (또는 표 지정값)\n' +
      '  • 공차 등급: IT 7 ~ 10 수준 (보통 허브 9H / 샤프트 8f 또는 9e 조합)\n\n' +
      '3. ISO 4156과의 차이\n' +
      '  • ISO 4156은 전위 x=0 기준 피치원 중심, DIN 5480은 정수 d_B 기준 전위 설계로 축 경량화 및 베어링 단차 호환성이 뛰어남.',
    updatedAt: NOW,
  },
  {
    id: 'ref-din-3972',
    code: 'DIN 3972',
    category: 'DIN',
    title: '기어 절삭 공구(호브/셰이퍼 커터) 기본 랙 치형 (Profile I ~ IV)',
    content:
      '1. DIN 3972 공구 기준 프로파일 (모듈 m, α_n = 20°)\n' +
      '  • Profile I   (일반 호빙 정삭) : h_aP0 = 1.167m, ρ_aP0 = 0.20m\n' +
      '  • Profile II  (표준 정삭 / ISO 53 대응) : h_aP0 = 1.25m, ρ_aP0 = 0.38m (또는 0.25~0.38m)\n' +
      '  • Profile III (연삭/셰이빙 전 황삭, 여유 루트) : h_aP0 = 1.35~1.40m, 프로튜버런스(Protuberance) 적용 가능\n' +
      '  • Profile IV  (스터브/특수 강도용) : h_aP0 = 1.00~1.10m\n\n' +
      '2. 프로튜버런스 호브 (Protuberance Hob) 설계 기준\n' +
      '  • 열처리 후 치면 연삭 시 치뿌리 단차(Grinding Notch) 방지 목적\n' +
      '  • 프로튜버런스 돌출량: 편측 연삭 여유(Stock) + 0.02 ~ 0.04 mm\n' +
      '  • 치끝 R (ρ_a0)을 최대로 설계(Full Tip Radius)하면 기어 치뿌리 굽힘 피로 수명이 크게 향상됨.',
    updatedAt: NOW,
  },

  // ===================== JIS / KS =====================
  {
    id: 'ref-jis-1702',
    code: 'JIS B 1702-1 / KS B 1405',
    category: 'JIS / KS',
    title: '원통 기어 정밀도 등급 (구 JIS 0~8급 ↔ 신 ISO N등급 대응)',
    content:
      '1. 현행 규격 (JIS B 1702-1:2016 / KS B 1405)\n' +
      '  • ISO 1328-1과 완전 정합 (N0 ~ N12 등급 체계)\n\n' +
      '2. 구 JIS B 1702 (1976) 0~8급 ↔ 신 JIS/ISO 등급 대응표 (구 도면 해석 필수!)\n' +
      '  • 구 JIS 0급  ≈  신 ISO N4급  (고정밀 연삭)\n' +
      '  • 구 JIS 1급  ≈  신 ISO N5급  (자동차 변속기·EV 연삭)\n' +
      '  • 구 JIS 2급  ≈  신 ISO N6급  (정밀 쉐이빙·연삭)\n' +
      '  • 구 JIS 3급  ≈  신 ISO N7급  (고정밀 호빙·쉐이빙)\n' +
      '  • 구 JIS 4급  ≈  신 ISO N8급  (일반 호빙 정삭)\n' +
      '  • 구 JIS 5급  ≈  신 ISO N9급  (일반 호빙·셰이핑)\n' +
      '  • 구 JIS 6급  ≈  신 ISO N10급\n\n' +
      '3. 도면 확인 주의\n' +
      '  • 도면에 단순히 "JIS 2급"이라 표기된 경우 대부분 구 JIS 2급(= 신 N6급)을 의미하므로, "JIS B 1702-1 N6"처럼 연도/기호 명시 권장.',
    updatedAt: NOW,
  },
  {
    id: 'ref-jis-1701',
    code: 'JIS B 1701 / KS B 1401',
    category: 'JIS / KS',
    title: '인볼루트 기어 치형 및 표준 모듈 규격',
    content:
      '1. 표준 치형 (Full Depth Tooth)\n' +
      '  • 기준 압력각: α = 20°, 이끝높이 h_a = 1.00m, 이뿌리높이 h_f = 1.25m, 틈새 c = 0.25m\n' +
      '  • 언더컷 한계 잇수: z_min = 2 / sin²(20°) ≈ 17.1 (실용 최소 18매, 17매 이하는 전위 x ≥ (17 - z)/17 권장)\n\n' +
      '2. 스플라인 관련 KS / JIS 대응 규격\n' +
      '  • JIS B 1603 / KS B 2008 : 인볼루트 스플라인 (ISO 4156 대응)\n' +
      '  • JIS B 1704 : 베벨 기어 정밀도\n' +
      '  • JIS B 1759 : 플라스틱 기어 강도 계산 참고 규격.',
    updatedAt: NOW,
  },
  {
    id: 'ref-jis-4354',
    code: 'JIS B 4354 / B 4355',
    category: 'JIS / KS',
    title: '기어 호브(Hob) 및 피니언 커터 정밀도 등급 (AA, A, B, C)',
    content:
      '1. 기어 호브 정밀도 등급 (JIS B 4354 / ISO 4468:2020 / DIN 3968 대응)\n' +
      '  • Class AA : 초고정밀 정삭 호브 (ISO 5~6급 기어 가공용, 리드/치형 오차 극소)\n' +
      '  • Class A  : 정밀 정삭 호브 (ISO 6~7급, 자동차·감속기 양산 표준)\n' +
      '  • Class B  : 일반 정삭 / 준정삭 호브 (ISO 7~8급)\n' +
      '  • Class C  : 황삭(Roughing) 및 열처리 전 프리호빙 전용 (연삭/쉐이빙 전가공)\n\n' +
      '2. 호브 줄수(Starts) 선정 기준\n' +
      '  • 1줄 (Single Start) : 최고 치형 정밀도 (창성 다각형 오차 최소), 정삭용\n' +
      '  • 2줄~3줄 (Multi-Start) : 생산성 2~3배 향상, 황삭/프리호빙에 적합 (단, 기어 잇수 z와 줄수 z_0가 서로소인지 확인 권장)\n\n' +
      '3. 피니언 커터 (JIS B 4355 — 셰이핑)\n' +
      '  • 내치 기어·내측 스플라인·클러스터 기어 가공 시 커터 재연마에 따른 외경 감소(전위 변화) 보정 필수.',
    updatedAt: NOW,
  },

  // ===================== ANSI / SAE =====================
  {
    id: 'ref-ansi-b92',
    code: 'ANSI B92.1 / B92.2M',
    category: 'ANSI / SAE',
    title: '인치법(DP) 및 미터법 인볼루트 스플라인 규격',
    content:
      '1. ANSI B92.1 (인치법 Involute Splines)\n' +
      '  • 분수 피치 표기 (Stub Tooth): 예) 16/32 DP\n' +
      '    - 분자(16) : 피치원 지름 계산용 Diametral Pitch (d = z / 16 inch, m = 25.4/16 = 1.5875 mm)\n' +
      '    - 분모(32) : 이끝높이 계산용 (h_a = 1 / 32 inch = 0.5 · m)\n' +
      '  • 표준 압력각: 30° (Flat Root Side Fit / Major Dia Fit / Fillet Root Side Fit), 37.5°, 45°\n' +
      '  • 공차 등급: Class 4, 5 (표준), 6, 7\n\n' +
      '2. ANSI B92.2M (미터법 스플라인 — ISO 4156과 유사)\n' +
      '  • 모듈 기반 (m = 0.25 ~ 10 mm), 30° / 37.5° / 45° 압력각\n' +
      '  • 측정 핀 직경 기본값: 외치 d_p = 1.92·m (30°), 내치 d_p = 1.44·m (30°).',
    updatedAt: NOW,
  },
  {
    id: 'ref-sae-material',
    code: 'SAE J404 / ISO 683-3',
    category: 'ANSI / SAE',
    title: '기어용 침탄·질화 합금강 소재 규격 비교표',
    content:
      '1. 대표 침탄강 (Case Hardening Steels — 58~62 HRC)\n' +
      '  • SCM420H (KS/JIS) ≈ SAE 4120 / 20CrMo4 : 범용 자동차·산업용 기어 표준\n' +
      '  • SNCM420H (KS/JIS) ≈ SAE 4320 / 20NiCrMo2 : 고충격·대형 피니언·베벨 기어\n' +
      '  • SNCM220H (KS/JIS) ≈ SAE 8620H : 북미/자동차 차동·변속기 대표 소재\n' +
      '  • 20MnCr5 / 18CrNiMo7-6 (DIN/EN) : 유럽 고속 감속기·풍력·EV 고부하 기어\n\n' +
      '2. 조질강 / 질화강 (Through-Hardened / Nitriding Steels)\n' +
      '  • SCM440 (SAE 4140) : 고주파 소입(50~55 HRC) 또는 조질(28~34 HRC)\n' +
      '  • SACM645 / 31CrMoV9 : 가스·이온 질화 (열처리 변형 극소, 60~65 HRC 얕은 경화층, 0.2~0.5 mm)\n\n' +
      '3. 소재 선정 핵심\n' +
      '  • H-강(경화능 보증강, 예: SCM420H) 지정 시 열처리 치수 편차(ΔHT)를 크게 줄일 수 있음.',
    updatedAt: NOW,
  },

  // ===================== 측정·열처리·공구 =====================
  {
    id: 'ref-formula-mop',
    code: 'Over-Pin & Span Formulas',
    category: '측정·열처리·공구',
    title: '오버핀(MOP) · 비트윈핀(MBP) · 걸치기(Wk) 계산 공식집',
    content:
      '1. 외치 기어 오버핀 (External Over-Pin / Ball, M_Re — ISO 21771-2:2025 / AGMA 2002-D19)\n' +
      '  • inv(φ_p) = s_t / d + inv(α_t) + d_p / (d_b · cos β_b) - π / z\n' +
      '  • 짝수 잇수: M = d_b / cos(φ_p) + d_p\n' +
      '  • 홀수 잇수: M = (d_b / cos(φ_p)) · cos(90° / z) + d_p\n' +
      '  • 권장 측정핀: 외치 기어 d_p ≈ 1.728·m_n, 외측 스플라인(30°) d_p ≈ 1.92·m\n\n' +
      '2. 내치 스플라인 비트윈핀 (Internal Between-Pins, M_Ri)\n' +
      '  • inv(φ_i) = e_t / d + inv(α_t) - d_p / (d_b · cos β_b)\n' +
      '  • 짝수 잇수: M = d_b / cos(φ_i) - d_p\n' +
      '  • 홀수 잇수: M = (d_b / cos(φ_i)) · cos(90° / z) - d_p\n' +
      '  • 권장 측정핀: 내측 스플라인(30°) d_p ≈ 1.44·m\n\n' +
      '3. 걸치기 이두께 (Base Tangent Length, W_k)\n' +
      '  • W_k = m_n · cos(α_n) · [ π(k - 0.5) + z · inv(α_t) ] + 2 · x · m_n · sin(α_n)\n' +
      '  • 걸치기 치수 변화와 치두께 변화 환산: ΔW_k = Δs_n · cos(α_n)\n' +
      '  • 오버핀 변화와 치두께 변화 근사 환산: ΔM ≈ Δs_t / tan(φ_p)  (짝수 기준)',
    updatedAt: NOW,
  },
  {
    id: 'ref-ht-grinding',
    code: 'HT & Grinding Standard',
    category: '측정·열처리·공구',
    title: '침탄 유효경화깊이(ECD) · 열처리 변형 · 연삭 여유 기준표',
    content:
      '1. 모듈별 침탄 유효경화깊이 (ECD @ 550 HV, ISO 6336-5 / ISO/TS 6336-4 권장)\n' +
      '  • m = 1.0 ~ 1.5 mm : ECD = 0.25 ~ 0.45 mm\n' +
      '  • m = 1.75 ~ 2.5 mm : ECD = 0.45 ~ 0.70 mm\n' +
      '  • m = 3.0 ~ 4.0 mm : ECD = 0.65 ~ 1.00 mm\n' +
      '  • m = 5.0 ~ 6.0 mm : ECD = 0.90 ~ 1.35 mm\n' +
      '  • 경험식: ECD ≈ (0.15 ~ 0.22) · m_n  (치면 연삭 여유를 감안해 연삭 전 깊이로 관리)\n\n' +
      '2. 목표 경도 기준 (AGMA 923-C22 / ISO 6336-5)\n' +
      '  • 치면 표면 경도: 58 ~ 62 HRC (660 ~ 740 HV)\n' +
      '  • 치뿌리 심부 경도: 30 ~ 42 HRC (과도 시 취성, 부족 시 케이스 크러싱·TFF 위험)\n\n' +
      '3. 편측 정삭(연삭/호닝) 여유 및 열처리 변형 관리\n' +
      '  • 치면 연삭 여유 (Grinding Stock): m 1.5~3.0 기준 0.06 ~ 0.12 mm/flank (연삭 후 ISO 14104 나이탈 에칭 검증)\n' +
      '  • 기어 호닝 여유 (Honing Stock): 0.02 ~ 0.04 mm/flank\n' +
      '  • 침탄 소입 시 일반 변형 경향: 헬리컬 비틀림 풀림(Unwinding), 외경 팽창/내경 수축, 압력각(-f_Hα) 드리프트 → 로트별 ΔHT 누적 데이터로 전가공 보정치 산출.',
    updatedAt: NOW,
  },
];

function normalizeRefCodeKey(code: string): string {
  return (code || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function findMatchingBuiltInDef(existing: RefItem): RefItem | null {
  const existingId = (existing.id || '').trim();
  const existingCode = normalizeRefCodeKey(existing.code);

  // 1. Exact canonical ID match first (prevents prefix collisions like ref-iso-6336 vs ref-iso-6336-4)
  for (const def of DEFAULT_REF_ITEMS) {
    if (existingId === def.id) {
      return def;
    }
  }

  // 2. Exact normalized code match
  if (existingCode) {
    for (const def of DEFAULT_REF_ITEMS) {
      if (existingCode === normalizeRefCodeKey(def.code)) {
        return def;
      }
    }
  }

  // 3. Legacy standard code match (updates older built-in revisions in-place without duplicates)
  if (existingCode) {
    for (const def of DEFAULT_REF_ITEMS) {
      const legacy = BUILTIN_LEGACY_CODES[def.id];
      if (legacy && legacy.some((lc) => normalizeRefCodeKey(lc) === existingCode)) {
        return def;
      }
    }
  }

  // 4. Timestamped bulk-import ID match (e.g. "ref-iso-53-1764652800000-0")
  for (const def of DEFAULT_REF_ITEMS) {
    const prefix = `${def.id}-`;
    if (existingId.startsWith(prefix)) {
      const rest = existingId.slice(prefix.length);
      if (/^\d{10,}-\d+$/.test(rest)) {
        return def;
      }
    }
  }

  return null;
}

/**
 * Merges the latest built-in ISO/AGMA/DIN/JIS/ANSI standards into an existing REF list:
 * - Updates existing outdated built-in items in-place (preserving their IDs, avoiding duplicates)
 * - Adds newly available built-in standards in canonical group order
 * - Preserves 100% of custom user-created standards untouched
 */
export function syncBuiltInRefStandards(currentItems: RefItem[]): {
  items: RefItem[];
  addedCount: number;
  updatedCount: number;
  hasChanges: boolean;
} {
  const matchedDefIds = new Set<string>();
  let updatedCount = 0;

  const updatedExisting = currentItems.map((item) => {
    const def = findMatchingBuiltInDef(item);
    if (!def || matchedDefIds.has(def.id)) {
      return item;
    }
    matchedDefIds.add(def.id);
    const normalizedCat = normalizeLegacyRefCategory(item.category, def.code);
    const needsUpdate =
      item.code !== def.code ||
      item.title !== def.title ||
      item.content !== def.content ||
      normalizedCat !== def.category;
    if (!needsUpdate) {
      return item;
    }
    updatedCount += 1;
    return {
      ...item,
      code: def.code,
      category: def.category,
      title: def.title,
      content: def.content,
      updatedAt: NOW,
    };
  });

  const missingDefs = DEFAULT_REF_ITEMS.filter((def) => !matchedDefIds.has(def.id));
  const addedCount = missingDefs.length;

  if (addedCount === 0 && updatedCount === 0) {
    return {
      items: currentItems,
      addedCount: 0,
      updatedCount: 0,
      hasChanges: false,
    };
  }

  // Insert missing built-in standards right after the last item of their matching category group
  const merged = [...updatedExisting];
  missingDefs.forEach((def) => {
    let lastGroupIdx = -1;
    for (let i = merged.length - 1; i >= 0; i -= 1) {
      if ((merged[i].category || '').trim() === def.category) {
        lastGroupIdx = i;
        break;
      }
    }
    const freshItem: RefItem = {
      ...def,
      updatedAt: NOW,
    };
    if (lastGroupIdx >= 0) {
      merged.splice(lastGroupIdx + 1, 0, freshItem);
    } else {
      merged.push(freshItem);
    }
  });

  return {
    items: merged,
    addedCount,
    updatedCount,
    hasChanges: true,
  };
}

/**
 * Normalizes legacy category labels from earlier app versions into standard top-level groups
 * when displaying/migrating, while preserving any custom user groups untouched.
 */
export function normalizeLegacyRefCategory(category: string, code: string): string {
  const trimmed = (category || '').trim();
  const c = (code || '').toUpperCase();
  if (
    trimmed === '정밀도 규격' ||
    trimmed === '기초 치형' ||
    trimmed === '스플라인 규격' ||
    trimmed === '강도·베벨 규격'
  ) {
    if (c.startsWith('AGMA') || c.startsWith('ANSI/AGMA')) return 'AGMA';
    if (c.startsWith('DIN')) return 'DIN';
    if (c.startsWith('JIS') || c.startsWith('KS')) return 'JIS / KS';
    if (c.startsWith('ANSI') || c.startsWith('SAE')) return 'ANSI / SAE';
    return 'ISO';
  }
  if (trimmed === '측정 공식') return '측정·열처리·공구';
  return trimmed || '기타 규격';
}
