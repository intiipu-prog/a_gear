import {
  CompensationEntry,
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  HeatTreatmentEntry,
  NamedOption,
  PartIOInfo,
  ToolDesignEntry,
} from '../types/gear';
import { calcOverPinFromThickness, calculateGearMetrics } from './gearMath';
import {
  createLinkedGearSnapshot,
  createRecommendedHobSpecs,
} from './hobSimulation';
import {
  createRecommendedBevelSpecs,
  createRecommendedFormSpecs,
} from './formBevelSimulation';

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function encodeSvgDataUrl(svg: string): string {
  const compact = svg.replace(/\s+/g, ' ').trim();
  return `data:image/svg+xml;utf8,${encodeURIComponent(compact)}`;
}

/**
 * Generates crisp, ultra-lightweight engineering inspection drawings (~2KB SVG)
 * tailored to each gear category so heat-treatment pins & leader lines display cleanly
 * without bloating localStorage or Firestore document sizes.
 */
function buildGearInspectionSvg(gearType: GearType, titleCode: string): string {
  const safeCode = titleCode.replace(/[<>&"']/g, '');

  if (gearType === '베벨기어') {
    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
        <rect width="400" height="400" fill="#f8fafc"/>
        <rect x="14" y="14" width="372" height="372" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
        <g stroke="#e2e8f0" stroke-width="0.8">
          <line x1="200" y1="24" x2="200" y2="376" stroke-dasharray="6 4" stroke="#94a3b8"/>
          <line x1="24" y1="200" x2="376" y2="200" stroke-dasharray="6 4" stroke="#94a3b8"/>
        </g>
        <!-- Outer bevel crown ring -->
        <circle cx="200" cy="200" r="132" fill="#f1f5f9" stroke="#334155" stroke-width="2.2"/>
        <circle cx="200" cy="200" r="112" fill="none" stroke="#475569" stroke-width="1.2" stroke-dasharray="5 3"/>
        <circle cx="200" cy="200" r="82" fill="#e2e8f0" stroke="#334155" stroke-width="1.8"/>
        <circle cx="200" cy="200" r="48" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>
        <!-- Spiral bevel teeth hints -->
        <g stroke="#475569" stroke-width="1.8" fill="none" opacity="0.85">
          <path d="M200 72 Q222 92 212 118"/><path d="M264 89 Q276 116 254 134"/>
          <path d="M311 136 Q308 164 282 170"/><path d="M328 200 Q308 222 282 212"/>
          <path d="M311 264 Q284 276 266 254"/><path d="M264 311 Q236 308 230 282"/>
          <path d="M200 328 Q178 308 188 282"/><path d="M136 311 Q124 284 146 266"/>
          <path d="M89 264 Q92 236 118 230"/><path d="M72 200 Q92 178 118 188"/>
          <path d="M89 136 Q116 124 134 146"/><path d="M136 89 Q164 92 170 118"/>
        </g>
        <!-- Bolt holes -->
        <g fill="#ffffff" stroke="#475569" stroke-width="1.3">
          <circle cx="200" cy="135" r="7"/><circle cx="256" cy="168" r="7"/>
          <circle cx="256" cy="232" r="7"/><circle cx="200" cy="265" r="7"/>
          <circle cx="144" cy="232" r="7"/><circle cx="144" cy="168" r="7"/>
        </g>
        <!-- Dimension guide arrows -->
        <line x1="68" y1="350" x2="332" y2="350" stroke="#64748b" stroke-width="1"/>
        <text x="200" y="366" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">BEVEL INSPECTION · ${safeCode}</text>
      </svg>
    `);
  }

  if (gearType === '스플라인(IN)') {
    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
        <rect width="400" height="400" fill="#f8fafc"/>
        <rect x="14" y="14" width="372" height="372" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
        <line x1="200" y1="24" x2="200" y2="376" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="6 4"/>
        <line x1="24" y1="200" x2="376" y2="200" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="6 4"/>
        <!-- Outer sleeve housing -->
        <circle cx="200" cy="200" r="134" fill="#e2e8f0" stroke="#1e293b" stroke-width="2.4"/>
        <circle cx="200" cy="200" r="108" fill="#f8fafc" stroke="#475569" stroke-width="1.4" stroke-dasharray="4 3"/>
        <!-- Internal spline teeth ring -->
        <circle cx="200" cy="200" r="94" fill="#ffffff" stroke="#334155" stroke-width="2"/>
        <circle cx="200" cy="200" r="80" fill="#ffffff" stroke="#64748b" stroke-width="1.2" stroke-dasharray="7 5"/>
        <g stroke="#1e293b" stroke-width="2.4">
          <line x1="200" y1="106" x2="200" y2="120"/><line x1="247" y1="118" x2="240" y2="130"/>
          <line x1="282" y1="153" x2="270" y2="160"/><line x1="294" y1="200" x2="280" y2="200"/>
          <line x1="282" y1="247" x2="270" y2="240"/><line x1="247" y1="282" x2="240" y2="270"/>
          <line x1="200" y1="294" x2="200" y2="280"/><line x1="153" y1="282" x2="160" y2="270"/>
          <line x1="118" y1="247" x2="130" y2="240"/><line x1="106" y1="200" x2="120" y2="200"/>
          <line x1="118" y1="153" x2="130" y2="160"/><line x1="153" y1="118" x2="160" y2="130"/>
        </g>
        <!-- Measuring pins inside internal spline -->
        <circle cx="114" cy="200" r="7" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>
        <circle cx="286" cy="200" r="7" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>
        <line x1="121" y1="200" x2="279" y2="200" stroke="#1d4ed8" stroke-width="1.2" stroke-dasharray="3 2"/>
        <text x="200" y="366" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">INTERNAL SPLINE (M_Ri) · ${safeCode}</text>
      </svg>
    `);
  }

  if (gearType === '스플라인(EX)') {
    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
        <rect width="400" height="400" fill="#f8fafc"/>
        <rect x="14" y="14" width="372" height="372" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
        <line x1="36" y1="200" x2="364" y2="200" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="6 4"/>
        <!-- Side view of splined shaft -->
        <rect x="58" y="148" width="96" height="104" rx="4" fill="#e2e8f0" stroke="#1e293b" stroke-width="2"/>
        <g stroke="#475569" stroke-width="1.4">
          <line x1="62" y1="164" x2="150" y2="164"/><line x1="62" y1="182" x2="150" y2="182"/>
          <line x1="62" y1="200" x2="150" y2="200"/><line x1="62" y1="218" x2="150" y2="218"/>
          <line x1="62" y1="236" x2="150" y2="236"/>
        </g>
        <!-- Shoulder & Bearing Journal -->
        <rect x="154" y="132" width="34" height="136" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>
        <rect x="188" y="156" width="144" height="88" rx="3" fill="#f1f5f9" stroke="#1e293b" stroke-width="2"/>
        <!-- Cross section mini ring on right -->
        <circle cx="268" cy="200" r="30" fill="#ffffff" stroke="#334155" stroke-width="1.6" stroke-dasharray="4 3"/>
        <circle cx="268" cy="200" r="14" fill="#e2e8f0" stroke="#334155" stroke-width="1.5"/>
        <!-- Over-pin markers -->
        <circle cx="106" cy="140" r="6.5" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>
        <circle cx="106" cy="260" r="6.5" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>
        <line x1="106" y1="147" x2="106" y2="253" stroke="#1d4ed8" stroke-width="1.1" stroke-dasharray="3 2"/>
        <text x="200" y="366" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">EXTERNAL SPLINE SHAFT · ${safeCode}</text>
      </svg>
    `);
  }

  // Default: Involute external gear (front + side cross-section)
  return encodeSvgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
      <rect width="400" height="400" fill="#f8fafc"/>
      <rect x="14" y="14" width="372" height="372" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      <line x1="164" y1="36" x2="164" y2="340" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="6 4"/>
      <line x1="34" y1="192" x2="366" y2="192" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="6 4"/>
      <!-- Front gear profile -->
      <circle cx="164" cy="192" r="102" fill="#e2e8f0" stroke="#1e293b" stroke-width="2.2"/>
      <circle cx="164" cy="192" r="88" fill="#f8fafc" stroke="#2563eb" stroke-width="1.3" stroke-dasharray="6 3"/>
      <circle cx="164" cy="192" r="74" fill="#f1f5f9" stroke="#334155" stroke-width="1.6"/>
      <circle cx="164" cy="192" r="34" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>
      <rect x="158" y="149" width="12" height="12" fill="#ffffff" stroke="#1e293b" stroke-width="1.6"/>
      <!-- Over-pin circles -->
      <circle cx="164" cy="83" r="7" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>
      <circle cx="164" cy="301" r="7" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>
      <!-- Side section -->
      <rect x="292" y="96" width="54" height="192" rx="3" fill="#e2e8f0" stroke="#1e293b" stroke-width="2"/>
      <rect x="292" y="158" width="54" height="68" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
      <line x1="292" y1="114" x2="346" y2="114" stroke="#475569" stroke-width="1.2" stroke-dasharray="4 3"/>
      <line x1="292" y1="270" x2="346" y2="270" stroke="#475569" stroke-width="1.2" stroke-dasharray="4 3"/>
      <text x="200" y="366" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">INVOLUTE GEAR INSPECTION · ${safeCode}</text>
    </svg>
  `);
}

interface SampleBlueprint {
  codeSuffix: string;
  project: string;
  moduleName: string;
  gearName: string;
  gearType: GearType;
  specs: GearDesignSpecs;
  secondGear?: { label: string; gearType: GearType; specs: GearDesignSpecs };
  ioInfo?: PartIOInfo;
  toolProfile: 'HOB_FIN' | 'HOB_ROUGH' | 'SHP' | 'SKYVING' | 'FORM_MILL' | 'FORM_GRIND' | 'FORM_BROACH' | 'BEVEL_PINION' | 'BEVEL_GEAR';
  htOrders: number;
  hasNcAlert?: boolean;
  excludedFromReview?: boolean;
  htNote1: string;
  htNote2: string;
  htNote3?: string;
}

const SAMPLE_BLUEPRINTS: SampleBlueprint[] = [
  // 1~8: 인볼루트 기어 (8종 — 2개는 복합축 subGear 포함)
  {
    codeSuffix: '01',
    project: 'EV 감속기 프로젝트',
    moduleName: '1차 감속 모듈',
    gearName: 'EV 1단 입력 헬리컬 피니언',
    gearType: '인볼루트',
    specs: {
      module: 2.0, teeth: 23, pressureAngle: 20, helixAngle: 21, profileShift: 0.22,
      faceWidth: 30, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.055, boreDiameter: 24,
      mateTeeth: 67, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: {
      role: 'INPUT',
      input: { target: '구동 모터 로터축', rpm: '12,000 RPM', torque: '220 Nm', direction: '양방향' },
    },
    toolProfile: 'HOB_FIN',
    htOrders: 3,
    hasNcAlert: true,
    htNote1: '초도 침탄 930℃ 4h 유냉',
    htNote2: '치형 연삭 전 1차 보정',
    htNote3: '지그 고정압 20% 저감 적용',
  },
  {
    codeSuffix: '02',
    project: 'EV 감속기 프로젝트',
    moduleName: '1차 감속 모듈',
    gearName: 'EV 1단 종동 헬리컬 기어',
    gearType: '인볼루트',
    specs: {
      module: 2.0, teeth: 67, pressureAngle: 20, helixAngle: 21, profileShift: -0.1,
      faceWidth: 28, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.055, boreDiameter: 45,
      mateTeeth: 23, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: { role: 'OUTPUT' },
    toolProfile: 'HOB_ROUGH',
    htOrders: 2,
    htNote1: '초도 진공 침탄 0.85mm',
    htNote2: '가스 퀜칭 압력 10bar 변경',
  },
  {
    codeSuffix: '03',
    project: 'EV 감속기 프로젝트',
    moduleName: '2차 감속 모듈',
    gearName: '복합 카운터 샤프트 어셈블리',
    gearType: '인볼루트',
    specs: {
      module: 2.5, teeth: 19, pressureAngle: 20, helixAngle: 18, profileShift: 0.3,
      faceWidth: 36, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.065, boreDiameter: 28,
      mateTeeth: 59, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    secondGear: {
      label: '결합 스플라인(EX)',
      gearType: '스플라인(EX)',
      specs: {
        module: 1.5, teeth: 26, pressureAngle: 30, helixAngle: 0, profileShift: 0,
        faceWidth: 28, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.03, boreDiameter: 22,
        mateTeeth: 26, shaftAngle: 90, splineRootType: 'Fillet Root',
      },
    },
    ioInfo: { role: 'INPUT' },
    toolProfile: 'HOB_ROUGH',
    htOrders: 3,
    hasNcAlert: true,
    htNote1: '복합축 1차 침탄·탬퍼링',
    htNote2: '센터홀 연마 후 2차 측정',
    htNote3: '연삭 여유 편측 +0.09 적용',
  },
  {
    codeSuffix: '04',
    project: 'EV 감속기 프로젝트',
    moduleName: '2차 감속 모듈',
    gearName: '파이널 드라이브 링 기어',
    gearType: '인볼루트',
    specs: {
      module: 2.5, teeth: 59, pressureAngle: 20, helixAngle: 18, profileShift: -0.15,
      faceWidth: 34, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.065, boreDiameter: 92,
      mateTeeth: 19, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: { role: 'OUTPUT' },
    toolProfile: 'HOB_FIN',
    htOrders: 2,
    htNote1: '프레스 퀜칭 1차 시생산',
    htNote2: '내경 보어 확장 공차 보정',
  },
  {
    codeSuffix: '05',
    project: '산업용 서보 액추에이터',
    moduleName: '유성 감속 모듈',
    gearName: '고정밀 선 기어 (Sun Gear)',
    gearType: '인볼루트',
    specs: {
      module: 1.25, teeth: 18, pressureAngle: 20, helixAngle: 12, profileShift: 0.35,
      faceWidth: 22, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.025, boreDiameter: 12,
      mateTeeth: 27, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: { role: 'INPUT' },
    toolProfile: 'HOB_FIN',
    htOrders: 2,
    htNote1: '저변형 침질탄화 850℃',
    htNote2: '정밀 연삭 후 재측정',
  },
  {
    codeSuffix: '06',
    project: '산업용 서보 액추에이터',
    moduleName: '유성 감속 모듈',
    gearName: '유성 피니언 기어 (Planet)',
    gearType: '인볼루트',
    specs: {
      module: 1.25, teeth: 27, pressureAngle: 20, helixAngle: 12, profileShift: 0.1,
      faceWidth: 22, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.025, boreDiameter: 16,
      mateTeeth: 18, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    toolProfile: 'SHP',
    htOrders: 2,
    htNote1: '유성 3개조 균일 열처리',
    htNote2: '내경 호닝 후 치수 확인',
  },
  {
    codeSuffix: '07',
    project: '하이브리드 변속기',
    moduleName: '동력분배 기어 모듈',
    gearName: '단차 아이들러 스퍼 기어',
    gearType: '인볼루트',
    specs: {
      module: 3.0, teeth: 31, pressureAngle: 20, helixAngle: 0, profileShift: 0.15,
      faceWidth: 32, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.08, boreDiameter: 40,
      mateTeeth: 41, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    secondGear: {
      label: '보조 구동 스퍼',
      gearType: '인볼루트',
      specs: {
        module: 2.25, teeth: 28, pressureAngle: 20, helixAngle: 0, profileShift: 0.05,
        faceWidth: 20, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.06, boreDiameter: 40,
        mateTeeth: 44, shaftAngle: 90, splineRootType: 'Fillet Root',
      },
    },
    toolProfile: 'FORM_GRIND',
    htOrders: 2,
    hasNcAlert: true,
    htNote1: '스퍼 2단 침탄 열처리 초도',
    htNote2: '성형 연삭 프로파일 보정',
  },
  {
    codeSuffix: '08',
    project: '하이브리드 변속기',
    moduleName: '동력분배 기어 모듈',
    gearName: '오일펌프 구동 스퍼 기어',
    gearType: '인볼루트',
    specs: {
      module: 1.75, teeth: 34, pressureAngle: 20, helixAngle: 0, profileShift: 0,
      faceWidth: 18, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.05, boreDiameter: 25,
      mateTeeth: 24, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    toolProfile: 'HOB_FIN',
    htOrders: 2,
    excludedFromReview: true,
    htNote1: '고주파 열처리 시제품',
    htNote2: '치면 경화깊이 검증 완료',
  },

  // 9~13: 스플라인(EX) (5종)
  {
    codeSuffix: '09',
    project: 'EV 감속기 프로젝트',
    moduleName: '출력 스플라인 모듈',
    gearName: '로터 샤프트 외치 스플라인',
    gearType: '스플라인(EX)',
    specs: {
      module: 1.25, teeth: 28, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 34, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.028, boreDiameter: 18,
      mateTeeth: 28, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: { role: 'INPUT' },
    toolProfile: 'HOB_FIN',
    htOrders: 3,
    hasNcAlert: true,
    htNote1: '로터축 고주파 경화 1차',
    htNote2: '스플라인 오버핀 수축 보정',
    htNote3: '최종 양산 조건 검증',
  },
  {
    codeSuffix: '10',
    project: 'EV 감속기 프로젝트',
    moduleName: '출력 스플라인 모듈',
    gearName: '액슬 드라이브 출력축 스플라인',
    gearType: '스플라인(EX)',
    specs: {
      module: 1.5, teeth: 30, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 38, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.032, boreDiameter: 20,
      mateTeeth: 30, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: { role: 'OUTPUT' },
    toolProfile: 'FORM_MILL',
    htOrders: 2,
    htNote1: '유도가열 52HRC 초도 시험',
    htNote2: '선단 버 제거 후 재측정',
  },
  {
    codeSuffix: '11',
    project: '산업용 서보 액추에이터',
    moduleName: '출력 스플라인 모듈',
    gearName: '로봇 조인트 커플링 축',
    gearType: '스플라인(EX)',
    specs: {
      module: 1.0, teeth: 32, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 24, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.02, boreDiameter: 14,
      mateTeeth: 32, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    toolProfile: 'HOB_FIN',
    htOrders: 2,
    htNote1: '질화 열처리 변형 확인',
    htNote2: '오버핀 공차 중앙값 맞춤',
  },
  {
    codeSuffix: '12',
    project: '하이브리드 변속기',
    moduleName: '출력 스플라인 모듈',
    gearName: '클러치 입력 허브 스플라인',
    gearType: '스플라인(EX)',
    specs: {
      module: 1.75, teeth: 26, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 30, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.035, boreDiameter: 24,
      mateTeeth: 26, shaftAngle: 90, splineRootType: 'Flat Root',
    },
    toolProfile: 'FORM_MILL',
    htOrders: 2,
    htNote1: '침탄 후 Flat Root 변형 검증',
    htNote2: '외경 연삭 및 최종 치수 확인',
  },
  {
    codeSuffix: '13',
    project: '차동장치 (Differential)',
    moduleName: '출력 스플라인 모듈',
    gearName: 'PTO 동력인출 샤프트 스플라인',
    gearType: '스플라인(EX)',
    specs: {
      module: 2.0, teeth: 22, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 42, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.04, boreDiameter: 18,
      mateTeeth: 22, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    toolProfile: 'HOB_ROUGH',
    htOrders: 2,
    htNote1: '고토크 침탄 1.1mm 1차',
    htNote2: '축 휨 교정 프레스 적용',
  },

  // 14~17: 스플라인(IN) (4종)
  {
    codeSuffix: '14',
    project: 'EV 감속기 프로젝트',
    moduleName: '출력 스플라인 모듈',
    gearName: '로터 허브 내치 슬리브',
    gearType: '스플라인(IN)',
    specs: {
      module: 1.25, teeth: 28, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 30, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.028, boreDiameter: 50,
      mateTeeth: 28, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    toolProfile: 'SKYVING',
    htOrders: 3,
    hasNcAlert: true,
    htNote1: '스카이빙 가공 후 침탄 1차',
    htNote2: '핀간거리 수축량 반영 재가공',
    htNote3: '맨드릴 퀜칭 지그 적용',
  },
  {
    codeSuffix: '15',
    project: '산업용 서보 액추에이터',
    moduleName: '유성 감속 모듈',
    gearName: '유성 감속기 내치 링기어',
    gearType: '스플라인(IN)',
    specs: {
      module: 1.25, teeth: 72, pressureAngle: 20, helixAngle: 0, profileShift: 0,
      faceWidth: 26, addendumCoef: 0.8, dedendumCoef: 1.0, backlash: 0.03, boreDiameter: 112,
      mateTeeth: 27, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    ioInfo: { role: 'OUTPUT' },
    toolProfile: 'SKYVING',
    htOrders: 2,
    htNote1: '이온질화 520℃ 변형 측정',
    htNote2: '진원도 교정 후 최종 검사',
  },
  {
    codeSuffix: '16',
    project: '하이브리드 변속기',
    moduleName: '동력분배 기어 모듈',
    gearName: '클러치 드럼 내치 허브',
    gearType: '스플라인(IN)',
    specs: {
      module: 1.75, teeth: 26, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 28, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.035, boreDiameter: 64,
      mateTeeth: 26, shaftAngle: 90, splineRootType: 'Flat Root',
    },
    toolProfile: 'SHP',
    htOrders: 2,
    htNote1: '셰이퍼 가공 후 침질탄화',
    htNote2: '내치 핀간거리 보정',
  },
  {
    codeSuffix: '17',
    project: '차동장치 (Differential)',
    moduleName: '출력 스플라인 모듈',
    gearName: '디퍼렌셜 사이드 내치 커플러',
    gearType: '스플라인(IN)',
    specs: {
      module: 1.5, teeth: 30, pressureAngle: 30, helixAngle: 0, profileShift: 0,
      faceWidth: 32, addendumCoef: 0.5, dedendumCoef: 0.75, backlash: 0.032, boreDiameter: 62,
      mateTeeth: 30, shaftAngle: 90, splineRootType: 'Fillet Root',
    },
    toolProfile: 'FORM_BROACH',
    htOrders: 2,
    htNote1: '브로칭 1차 침탄 시료',
    htNote2: '내경 수축 보정 브로치 적용',
  },

  // 18~20: 베벨기어 (3종)
  {
    codeSuffix: '18',
    project: '차동장치 (Differential)',
    moduleName: '베벨 디퍼렌셜 모듈',
    gearName: '스파이럴 베벨 드라이브 피니언',
    gearType: '베벨기어',
    specs: {
      module: 3.25, teeth: 13, pressureAngle: 20, helixAngle: 35, profileShift: 0.2,
      faceWidth: 26, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.12, boreDiameter: 22,
      mateTeeth: 41, shaftAngle: 90, splineRootType: 'Fillet Root',
      bevelSpecs: {
        handOfSpiral: 'LH',
        datumRef: 'A - B AND C',
        backlashMin: 0.1,
        backlashMax: 0.16,
      },
    },
    ioInfo: {
      role: 'INPUT',
      input: { target: '프로펠러 샤프트', rpm: '3,600 RPM', torque: '420 Nm', direction: 'CW' },
    },
    toolProfile: 'BEVEL_PINION',
    htOrders: 3,
    hasNcAlert: true,
    htNote1: '글리슨 페이스밀 1차 침탄',
    htNote2: '래핑 후 치당 접촉흔 검증',
    htNote3: '취부거리(MD) +0.03 보정',
  },
  {
    codeSuffix: '19',
    project: '차동장치 (Differential)',
    moduleName: '베벨 디퍼렌셜 모듈',
    gearName: '스파이럴 베벨 링 기어',
    gearType: '베벨기어',
    specs: {
      module: 3.25, teeth: 41, pressureAngle: 20, helixAngle: 35, profileShift: -0.2,
      faceWidth: 26, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.12, boreDiameter: 72,
      mateTeeth: 13, shaftAngle: 90, splineRootType: 'Fillet Root',
      bevelSpecs: {
        handOfSpiral: 'RH',
        datumRef: 'A - B',
        backlashMin: 0.1,
        backlashMax: 0.16,
      },
    },
    ioInfo: { role: 'OUTPUT' },
    toolProfile: 'BEVEL_GEAR',
    htOrders: 2,
    htNote1: '프레스 퀜칭 링기어 초도',
    htNote2: '이면 연삭 평탄도 확보',
  },
  {
    codeSuffix: '20',
    project: '차동장치 (Differential)',
    moduleName: '베벨 디퍼렌셜 모듈',
    gearName: '차동 사이드 베벨 기어',
    gearType: '베벨기어',
    specs: {
      module: 2.75, teeth: 18, pressureAngle: 22.5, helixAngle: 0, profileShift: 0,
      faceWidth: 18, addendumCoef: 1.0, dedendumCoef: 1.25, backlash: 0.1, boreDiameter: 28,
      mateTeeth: 12, shaftAngle: 90, splineRootType: 'Fillet Root',
      bevelSpecs: {
        handOfSpiral: 'RH',
        datumRef: 'A - B',
        backlashMin: 0.08,
        backlashMax: 0.15,
      },
    },
    toolProfile: 'BEVEL_GEAR',
    htOrders: 2,
    htNote1: '냉간단조·침탄 초도 측정',
    htNote2: '치면 래핑 완료 기준치',
  },
];

function buildSampleToolDesign(
  part: GearPart,
  primaryEl: GearElement,
  profile: SampleBlueprint['toolProfile'],
  today: string,
  uidSuffix: string
): ToolDesignEntry {
  const linkedGear = createLinkedGearSnapshot(part, primaryEl);
  const id = `smp-tool-${uidSuffix}`;

  if (profile === 'BEVEL_PINION' || profile === 'BEVEL_GEAR') {
    const memberType = profile === 'BEVEL_PINION' ? 'PINION' : 'GEAR';
    const bevelSpecs = createRecommendedBevelSpecs(
      primaryEl.gearType,
      primaryEl.specs,
      'finishing',
      undefined,
      memberType,
      'FACE_MILLING',
      'OB'
    );
    return {
      id,
      toolType: 'BEVEL_FORM',
      toolName: `BEVEL-${part.gearName.slice(0, 18)}`,
      toolCode: `BVL-${primaryEl.specs.module.toFixed(2)}`,
      elementId: primaryEl.id,
      linkedGear,
      bevelSpecs,
      note: `${memberType === 'PINION' ? '피니언 OB/IB 단면 가공' : '링기어 페이스 밀링 완성'} · 샘플 자동 생성`,
      createdAt: today,
      updatedAt: today,
    };
  }

  if (profile === 'FORM_MILL' || profile === 'FORM_GRIND' || profile === 'FORM_BROACH') {
    const processKind =
      profile === 'FORM_GRIND' ? 'GRINDING' : profile === 'FORM_BROACH' ? 'BROACH' : 'MILLING';
    const cutType = profile === 'FORM_MILL' ? 'roughing' : 'finishing';
    const formSpecs = createRecommendedFormSpecs(
      primaryEl.gearType,
      primaryEl.specs,
      cutType,
      undefined,
      processKind
    );
    return {
      id,
      toolType: 'FORM',
      toolName: `FORM-${part.gearName.slice(0, 18)}`,
      toolCode: `FRM-M${primaryEl.specs.module.toFixed(2)}`,
      elementId: primaryEl.id,
      linkedGear,
      formSpecs,
      note: `성형 ${processKind === 'GRINDING' ? '연삭' : processKind === 'BROACH' ? '브로치' : '밀링'} 공구 · 샘플 자동 생성`,
      createdAt: today,
      updatedAt: today,
    };
  }

  // GENERATING (HOB / SHP / SKYVING)
  const cutType = profile === 'HOB_ROUGH' ? 'roughing' : 'finishing';
  const hobSpecs = createRecommendedHobSpecs(primaryEl.gearType, primaryEl.specs, cutType);
  if (profile === 'SHP') {
    hobSpecs.generatingKind = 'SHP';
  } else if (profile === 'SKYVING') {
    hobSpecs.generatingKind = 'SKYVING';
  } else {
    hobSpecs.generatingKind = 'HOB';
  }
  const kindLabel = hobSpecs.generatingKind || 'HOB';

  return {
    id,
    toolType: 'GENERATING',
    toolName: `${kindLabel}-${part.gearName.slice(0, 18)}`,
    toolCode: `${kindLabel}-M${primaryEl.specs.module.toFixed(2)}`,
    elementId: primaryEl.id,
    linkedGear,
    hobSpecs,
    note: `${kindLabel} ${cutType === 'roughing' ? '황삭 (정삭여유 포함)' : '완성'} · TiAlN 코팅 조건 샘플`,
    createdAt: today,
    updatedAt: today,
  };
}

function buildSampleHeatEntries(
  bp: SampleBlueprint,
  primaryEl: GearElement,
  seqNum: number,
  uidPrefix: string
): HeatTreatmentEntry[] {
  const metrics = calculateGearMetrics(primaryEl.gearType, primaryEl.specs);
  const isInternal = primaryEl.gearType === '스플라인(IN)';
  const isBevel = primaryEl.gearType === '베벨기어';
  const orderNotes = [bp.htNote1, bp.htNote2, bp.htNote3 || '최종 보정 검증'];

  // Clean, distinct pin/leader layouts per gear type matching the SVG drawings
  const pinCoords = isBevel
    ? [
        { pinX: 16, pinY: 18, pinTargetX: 34, pinTargetY: 32 },
        { pinX: 84, pinY: 20, pinTargetX: 62, pinTargetY: 42 },
        { pinX: 50, pinY: 50 }, // Direct position pin on bore center
        { pinX: 84, pinY: 82, pinTargetX: 72, pinTargetY: 66 },
      ]
    : isInternal
      ? [
          { pinX: 15, pinY: 22, pinTargetX: 29, pinTargetY: 48 },
          { pinX: 85, pinY: 20, pinTargetX: 72, pinTargetY: 30 },
          { pinX: 50, pinY: 74 }, // Direct position pin inside internal bore
          { pinX: 84, pinY: 82, pinTargetX: 74, pinTargetY: 64 },
        ]
      : primaryEl.gearType === '스플라인(EX)'
        ? [
            { pinX: 18, pinY: 18, pinTargetX: 27, pinTargetY: 35 },
            { pinX: 84, pinY: 22, pinTargetX: 67, pinTargetY: 44 },
            { pinX: 43, pinY: 50 }, // Direct position pin on shoulder
            { pinX: 82, pinY: 82, pinTargetX: 67, pinTargetY: 58 },
          ]
        : [
            { pinX: 16, pinY: 16, pinTargetX: 41, pinTargetY: 21 },
            { pinX: 18, pinY: 82, pinTargetX: 39, pinTargetY: 52 },
            { pinX: 80, pinY: 48 }, // Direct position pin on side section face width
            { pinX: 86, pinY: 20, pinTargetX: 76, pinTargetY: 28 },
          ];

  const entries: HeatTreatmentEntry[] = [];
  const baseMop = isBevel
    ? round3(metrics.pitchDiameter)
    : round3(metrics.overPinMeasurement);
  const baseBore = round3(Math.max(8, primaryEl.specs.boreDiameter || 24));
  const baseOuter = isBevel
    ? round3(metrics.tipDiameter)
    : isInternal
      ? round3(metrics.rootDiameter)
      : round3(metrics.baseTangentLengthWk > 1 ? metrics.baseTangentLengthWk : metrics.tipDiameter);

  const label1 = isBevel
    ? '피치원경 / 취부기준'
    : isInternal
      ? '핀간 거리 (M_Ri)'
      : primaryEl.gearType === '스플라인(EX)'
        ? '오버핀 치수 (M_Re)'
        : '오버핀 치수 (MOP)';
  const label2 = isInternal ? '외경 슬리브 (OD)' : '내경 보어 (Bore ID)';
  const label3 = isBevel
    ? '외경 (Outside Dia)'
    : isInternal
      ? '내치 치저경 (df)'
      : metrics.baseTangentLengthWk > 1
        ? `걸치기 치수 (Wk, k=${metrics.spanTeethK})`
        : '이끝원경 (Tip Dia)';
  const label4 = '흔들림 (Runout)';

  const orderCount = Math.max(2, Math.min(3, bp.htOrders));
  for (let oIdx = 0; oIdx < orderCount; oIdx += 1) {
    const batchNo = `HT-26${String(seqNum).padStart(2, '0')}-${String.fromCharCode(65 + oIdx)}`;
    const changeNote = orderNotes[oIdx] || `오더 ${oIdx + 1} 열처리 측정`;
    // Progressive improvement across orders
    const driftScale = oIdx === 0 ? 1.0 : oIdx === 1 ? 0.65 : 0.4;
    const htShiftMop = round3((isInternal ? -0.032 : 0.036) * driftScale * (1 + (seqNum % 3) * 0.12));
    const htShiftBore = round3((isInternal ? 0.022 : -0.024) * driftScale);
    const htShiftSpan = round3((isInternal ? -0.018 : 0.021) * driftScale);
    const runoutBefore = 9 + (seqNum % 4) * 2;
    const runoutAfter = Math.round((runoutBefore + 22 * driftScale) * 10) / 10;
    const runoutFinal = Math.round((7 + (oIdx === 0 && bp.hasNcAlert ? 11 : 2)) * 10) / 10;

    const rows: Array<{
      pinNo: string;
      label: string;
      unit: 'mm' | 'μm';
      beforeHT: number;
      afterHT: number;
      afterMachining: number;
      pinAlert?: boolean;
    }> = [
      {
        pinNo: '1',
        label: label1,
        unit: 'mm',
        beforeHT: round3(baseMop + (isInternal ? -0.04 : 0.05)),
        afterHT: round3(baseMop + (isInternal ? -0.04 : 0.05) + htShiftMop),
        afterMachining: round3(baseMop + (oIdx === 0 ? 0.004 : 0.001)),
      },
      {
        pinNo: '2',
        label: label2,
        unit: 'mm',
        beforeHT: round3(baseBore + (isInternal ? 0.06 : -0.07)),
        afterHT: round3(baseBore + (isInternal ? 0.06 : -0.07) + htShiftBore),
        afterMachining: round3(baseBore + 0.003),
      },
      {
        pinNo: '3',
        label: label3,
        unit: 'mm',
        beforeHT: round3(baseOuter + (isInternal ? -0.02 : 0.03)),
        afterHT: round3(baseOuter + (isInternal ? -0.02 : 0.03) + htShiftSpan),
        afterMachining: round3(baseOuter + 0.002),
      },
      {
        pinNo: '4',
        label: label4,
        unit: 'μm',
        beforeHT: runoutBefore,
        afterHT: runoutAfter,
        afterMachining: runoutFinal,
        pinAlert: Boolean(bp.hasNcAlert && oIdx === 0),
      },
    ];

    rows.forEach((r, rIdx) => {
      const coords = pinCoords[rIdx];
      const entry: HeatTreatmentEntry = {
        id: `smp-ht-${uidPrefix}-o${oIdx + 1}-${rIdx + 1}`,
        batchNo,
        changeNote: rIdx === 0 ? changeNote : undefined,
        pinNo: r.pinNo,
        label: r.label,
        unit: r.unit,
        beforeHT: r.beforeHT,
        afterHT: r.afterHT,
        afterMachining: r.afterMachining,
        pinAlert: r.pinAlert || undefined,
      };
      if (oIdx === 0 && coords) {
        entry.pinX = coords.pinX;
        entry.pinY = coords.pinY;
        if (typeof coords.pinTargetX === 'number' && typeof coords.pinTargetY === 'number') {
          entry.pinTargetX = coords.pinTargetX;
          entry.pinTargetY = coords.pinTargetY;
        }
      }
      entries.push(entry);
    });
  }

  return entries;
}

function buildSampleCompEntries(
  primaryEl: GearElement,
  today: string,
  uidPrefix: string
): CompensationEntry[] {
  const metrics = calculateGearMetrics(primaryEl.gearType, primaryEl.specs);
  const pinDia = round3(metrics.measurePinDia || primaryEl.specs.module * 1.728);
  const nominalThick = round4(metrics.toothThickness);
  const isInternal = primaryEl.gearType === '스플라인(IN)';

  // Entry 1: Roughing target (leaving +0.08mm stock per flank -> +0.16mm thickness for external, -0.16mm space for internal)
  const roughThick = round4(
    Math.max(0.2, nominalThick + (isInternal ? -0.14 : 0.16))
  );
  const roughMop = round4(
    calcOverPinFromThickness(
      primaryEl.gearType,
      metrics.transverseModule,
      primaryEl.specs.teeth,
      metrics.transversePressureAngle,
      roughThick,
      pinDia
    )
  );

  // Entry 2: Post-HT Finish target
  const finishThick = round4(nominalThick);
  const finishMop = round4(
    calcOverPinFromThickness(
      primaryEl.gearType,
      metrics.transverseModule,
      primaryEl.specs.teeth,
      metrics.transversePressureAngle,
      finishThick,
      pinDia
    )
  );

  return [
    {
      id: `smp-cmp-${uidPrefix}-1`,
      label: `황삭 치절 타겟 (d_p=${pinDia.toFixed(2)})`,
      mode: 'thickness_to_mop',
      pinDiaMm: pinDia,
      toothThicknessMm: roughThick,
      mopMm: roughMop,
      note: '열처리 전 정삭여유(편측 0.08mm) 반영 기준치',
      updatedAt: today,
    },
    {
      id: `smp-cmp-${uidPrefix}-2`,
      label: `열처리 후 정삭 타겟 (d_p=${pinDia.toFixed(2)})`,
      mode: 'pin_to_thickness',
      pinDiaMm: pinDia,
      toothThicknessMm: finishThick,
      mopMm: finishMop,
      note: '최종 도면 공차 중앙값 기준 보정 타겟',
      updatedAt: today,
    },
  ];
}

export interface GenerateSamplePartsResult {
  newGears: GearPart[];
  newProjects: NamedOption[];
  newModules: NamedOption[];
}

/**
 * Generates 20 realistic, fully-populated sample GearPart entries (gears + tools +
 * heat-treatment orders/drawings/pins/leader lines + machining compensation).
 * Always tags generated parts with `isSample: true` and guarantees unique IDs/partNumbers.
 */
export function generateSampleGearParts(
  existingGears: GearPart[],
  existingProjects: NamedOption[],
  existingModules: NamedOption[]
): GenerateSamplePartsResult {
  const today = new Date().toISOString().slice(0, 10);
  const stamp = Date.now().toString(36);

  // Find a unique batch prefix if previous samples already exist so partNumbers stay distinct
  const existingPartNos = new Set(
    existingGears.map((g) => (g.partNumber || '').trim().toUpperCase())
  );
  let batchTag = 'SMP';
  if (existingPartNos.has('SMP-01')) {
    let seq = 2;
    while (existingPartNos.has(`SMP${seq}-01`)) {
      seq += 1;
    }
    batchTag = `SMP${seq}`;
  }

  const newGears: GearPart[] = SAMPLE_BLUEPRINTS.map((bp, idx) => {
    const seqNum = idx + 1;
    const partId = `sample-gear-${stamp}-${String(seqNum).padStart(2, '0')}`;
    const partNumber = `${batchTag}-${bp.codeSuffix}`;
    const primaryEl: GearElement = {
      id: `${partId}-g1`,
      label: bp.secondGear ? '주 기어 (1단)' : '기어 1',
      gearType: bp.gearType,
      specs: { ...bp.specs },
    };

    const subGears: GearElement[] = [primaryEl];
    if (bp.secondGear) {
      subGears.push({
        id: `${partId}-g2`,
        label: bp.secondGear.label,
        gearType: bp.secondGear.gearType,
        specs: { ...bp.secondGear.specs },
      });
    }

    const basePart: GearPart = {
      id: partId,
      project: bp.project,
      moduleName: bp.moduleName,
      partNumber,
      gearName: bp.gearName,
      gearType: primaryEl.gearType,
      specs: primaryEl.specs,
      subGears,
      ioInfo: bp.ioInfo,
      excludedFromReview: bp.excludedFromReview || undefined,
      isSample: true,
      toolNote: `${bp.gearType} 샘플 공구 · 열처리 및 보정 연동 완료`,
      heatImageUrl: buildGearInspectionSvg(bp.gearType, partNumber),
      heatEntries: [],
      compEntries: [],
      createdAt: today,
    };

    const uidSuffix = `${stamp}-${String(seqNum).padStart(2, '0')}`;
    const primaryTool = buildSampleToolDesign(basePart, primaryEl, bp.toolProfile, today, uidSuffix);
    const toolDesigns: ToolDesignEntry[] = [primaryTool];

    // If compound shaft has a 2nd gear element, also attach a matched tool for the 2nd gear
    if (subGears.length > 1) {
      const secEl = subGears[1];
      const secProfile: SampleBlueprint['toolProfile'] =
        secEl.gearType === '스플라인(EX)' ? 'FORM_MILL' : 'HOB_FIN';
      toolDesigns.push(
        buildSampleToolDesign(basePart, secEl, secProfile, today, `${uidSuffix}-2`)
      );
    }

    basePart.toolDesigns = toolDesigns;
    basePart.heatEntries = buildSampleHeatEntries(bp, primaryEl, seqNum, uidSuffix);
    basePart.compEntries = buildSampleCompEntries(primaryEl, today, uidSuffix);

    return basePart;
  });

  // Ensure any new project/module names used by samples exist in master options
  const existingProjSet = new Set(existingProjects.map((p) => p.name.trim().toLowerCase()));
  const newProjects: NamedOption[] = [];
  const projDescriptions: Record<string, string> = {
    '하이브리드 변속기': 'HEV 전용 동력분배 기어 및 클러치 스플라인 (샘플)',
  };

  const existingModSet = new Set(existingModules.map((m) => m.name.trim().toLowerCase()));
  const newModules: NamedOption[] = [];
  const modDescriptions: Record<string, string> = {
    '2차 감속 모듈': '최종 감속 카운터 및 파이널 링기어',
    '유성 감속 모듈': '선·유성·링기어 고정밀 감속부',
    '동력분배 기어 모듈': '스퍼·클러치 동력 분배부',
  };

  newGears.forEach((g, idx) => {
    const pKey = g.project.trim().toLowerCase();
    if (!existingProjSet.has(pKey)) {
      existingProjSet.add(pKey);
      newProjects.push({
        id: `projects-smp-${stamp}-${idx}`,
        name: g.project,
        description: projDescriptions[g.project] || '',
      });
    }
    const mKey = g.moduleName.trim().toLowerCase();
    if (!existingModSet.has(mKey)) {
      existingModSet.add(mKey);
      newModules.push({
        id: `modules-smp-${stamp}-${idx}`,
        name: g.moduleName,
        description: modDescriptions[g.moduleName] || '',
      });
    }
  });

  return { newGears, newProjects, newModules };
}

export const SAMPLE_PARTS_COUNT = SAMPLE_BLUEPRINTS.length;
