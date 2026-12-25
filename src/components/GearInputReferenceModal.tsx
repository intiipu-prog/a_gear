import React, { useEffect, useState } from 'react';
import { BookOpen, Info, X } from 'lucide-react';
import { GearType } from '../types/gear';

interface GearInputReferenceModalProps {
  isOpen: boolean;
  initialGearType: GearType;
  onClose: () => void;
}

interface RefFieldItem {
  id: string;
  code: string;
  label: string;
  group: 'basic' | 'profile';
  unit: string;
  desc: string;
  diagram: 'front' | 'axial';
}

const GEAR_TABS: Array<{ type: GearType; label: string; subtitle: string }> = [
  { type: '인볼루트', label: '인볼루트', subtitle: '표준 외치 평·헬리컬 기어' },
  { type: '스플라인(EX)', label: '스플라인(EX)', subtitle: '외치 인볼루트 스플라인' },
  { type: '스플라인(IN)', label: '스플라인(IN)', subtitle: '내치 인볼루트 스플라인' },
  { type: '베벨기어', label: '베벨기어', subtitle: '스트레이트 / 스파이럴 베벨' },
];

const EXTERNAL_FIELDS: RefFieldItem[] = [
  // 기본 정보
  { id: 'm', code: 'm', label: '모듈 (Module)', group: 'basic', unit: 'mm', desc: '치형 크기의 기본 단위 (피치원경 d = m·z / cosβ).', diagram: 'front' },
  { id: 'z', code: 'z', label: '잇수 (Teeth)', group: 'basic', unit: 'ea', desc: '기어 원주 전체의 이빨 개수.', diagram: 'front' },
  { id: 'alpha', code: 'α', label: '압력각 (Pressure Angle)', group: 'basic', unit: 'deg', desc: '피치점에서의 작용선과 공통접선 사이 각도 (표준 20°, 스플라인 30°).', diagram: 'front' },
  { id: 'beta', code: 'β', label: '비틀림각 (Helix Angle)', group: 'basic', unit: 'deg', desc: '기어 축선에 대한 치줄의 기울기 각도 (0° = 평기어, >0° = 헬리컬).', diagram: 'axial' },
  { id: 'x', code: 'x', label: '전위계수 (Profile Shift)', group: 'basic', unit: '-', desc: '기준 치형을 반경 방향으로 이동한 비율 (+전위: 치두께 증가, 언더컷 방지).', diagram: 'front' },
  { id: 'b', code: 'b', label: '치폭 (Face Width)', group: 'basic', unit: 'mm', desc: '축 방향 이빨의 유효 길이.', diagram: 'axial' },
  { id: 'bore', code: 'D', label: '축내경 (Bore Dia)', group: 'basic', unit: 'mm', desc: '기어 중심 축 구멍의 내경.', diagram: 'axial' },
  { id: 'jt', code: 'jt', label: '백래시 (Backlash)', group: 'basic', unit: 'mm', desc: '상대 기어와 맞물림 시 원주 방향 이빨 틈새.', diagram: 'front' },
  // 치형 세부
  { id: 'da', code: 'da', label: 'TIP Dia / 외경', group: 'profile', unit: 'mm', desc: '이끝원 직경 (치선 끝단을 연결한 최대 외경).', diagram: 'front' },
  { id: 'd', code: 'd', label: 'P.C.D (피치원경)', group: 'profile', unit: 'mm', desc: '기준 피치원 직경 (d = mt × z). 맞물림 기준원.', diagram: 'front' },
  { id: 'db', code: 'db', label: 'B.C.D (기초원경)', group: 'profile', unit: 'mm', desc: '인볼루트 곡선이 시작되는 기초원 직경 (db = d·cosαt).', diagram: 'front' },
  { id: 'sap', code: 'SAP', label: 'SAP / Form Dia', group: 'profile', unit: 'mm', desc: '유효 인볼루트 치형이 시작되는 최소 직경 (Start of Active Profile).', diagram: 'front' },
  { id: 'tif', code: 'TIF', label: 'TIF (True Involute Form)', group: 'profile', unit: 'mm', desc: '인볼루트 곡선과 이뿌리 필렛이 만나는 경계 직경.', diagram: 'front' },
  { id: 'df', code: 'df', label: '치저경 (Root Dia)', group: 'profile', unit: 'mm', desc: '이뿌리 바닥면을 연결한 최소 직경 (d - 2·hf).', diagram: 'front' },
  { id: 'ha', code: 'ha', label: '이끝높이 (Addendum)', group: 'profile', unit: 'mm', desc: '피치원(P.C.D)에서 이끝원(da)까지의 반경 거리.', diagram: 'front' },
  { id: 'hf', code: 'hf', label: '이뿌리높이 (Dedendum)', group: 'profile', unit: 'mm', desc: '피치원(P.C.D)에서 치저원(df)까지의 반경 거리.', diagram: 'front' },
  { id: 'mop', code: 'MOP', label: '오버핀 (Pin Dia / M.O.P)', group: 'profile', unit: 'mm', desc: '대칭 치홈에 측정핀을 끼워 측정한 외측 치수 (치두께 간접 관리).', diagram: 'front' },
  { id: 'wk', code: 'Wk', label: '걸치기 이두께 (Span Wk)', group: 'profile', unit: 'mm', desc: 'k개 이빨을 바깥쪽에서 마이크로미터로 물려 측정한 기초접선 길이.', diagram: 'front' },
  { id: 'ca', code: 'Cα', label: '치형수정 / 프로파일 크라운', group: 'profile', unit: 'μm', desc: '이끝(Tip)·이뿌리(Root) 끝단의 미소 릴리프량 및 치형 볼록량.', diagram: 'axial' },
  { id: 'cb', code: 'Cβ', label: '리드수정 / 리드 크라운', group: 'profile', unit: 'μm', desc: '치폭 양단의 엔드 릴리프(Cβ) 및 중앙부 배부름(Lead Crown).', diagram: 'axial' },
];

const INTERNAL_FIELDS: RefFieldItem[] = [
  // 기본 정보
  { id: 'm', code: 'm', label: '모듈 (Module)', group: 'basic', unit: 'mm', desc: '내치 치형 크기의 기본 단위 (d = m·z / cosβ).', diagram: 'front' },
  { id: 'z', code: 'z', label: '잇수 (Teeth)', group: 'basic', unit: 'ea', desc: '링 내측에 가공된 전체 이빨 개수.', diagram: 'front' },
  { id: 'alpha', code: 'α', label: '압력각 (Pressure Angle)', group: 'basic', unit: 'deg', desc: '내치 치면의 기준 압력각 (스플라인 표준 30°).', diagram: 'front' },
  { id: 'beta', code: 'β', label: '비틀림각 (Helix Angle)', group: 'basic', unit: 'deg', desc: '축선에 대한 내치 치줄의 경사각 (0° = 직선 스플라인).', diagram: 'axial' },
  { id: 'x', code: 'x', label: '전위계수 (Profile Shift)', group: 'basic', unit: '-', desc: '내치 치형 이동 비율. 중심거리·백래시 조정에 사용.', diagram: 'front' },
  { id: 'b', code: 'b', label: '치폭 (Face Width)', group: 'basic', unit: 'mm', desc: '내치 스플라인의 축 방향 유효 길이.', diagram: 'axial' },
  { id: 'bore', code: 'D', label: '외경 (Outer Rim Dia)', group: 'basic', unit: 'mm', desc: '내치 기어(링기어/허브)의 바깥쪽 블랭크 외경.', diagram: 'axial' },
  { id: 'jt', code: 'jt', label: '백래시 (Backlash)', group: 'basic', unit: 'mm', desc: '외치 스플라인과 결합 시 치홈 원주 방향 틈새.', diagram: 'front' },
  // 치형 세부
  { id: 'da', code: 'da', label: 'TIP Dia (내측 소경)', group: 'profile', unit: 'mm', desc: '내치 이빨 끝단을 이은 최소 내경 (외치와 반대로 가장 안쪽 원).', diagram: 'front' },
  { id: 'd', code: 'd', label: 'P.C.D (피치원경)', group: 'profile', unit: 'mm', desc: '내치 기준 피치원 직경 (d = mt × z).', diagram: 'front' },
  { id: 'db', code: 'db', label: 'B.C.D (기초원경)', group: 'profile', unit: 'mm', desc: '인볼루트 곡선 생성 기초원 (db = d·cosαt).', diagram: 'front' },
  { id: 'sap', code: 'SAP', label: 'SAP / Form Dia', group: 'profile', unit: 'mm', desc: '상대 외치와 실제 접촉하는 유효 인볼루트 최대 직경.', diagram: 'front' },
  { id: 'tif', code: 'TIF', label: 'TIF (True Involute Form)', group: 'profile', unit: 'mm', desc: '인볼루트 치면과 외측 이뿌리 필렛 경계 직경.', diagram: 'front' },
  { id: 'df', code: 'df', label: '치저경 (외측 대경)', group: 'profile', unit: 'mm', desc: '내치 이뿌리 바닥을 연결한 최대 직경 (d + 2·hf).', diagram: 'front' },
  { id: 'ha', code: 'ha', label: '이끝높이 (Addendum)', group: 'profile', unit: 'mm', desc: '피치원(P.C.D)에서 안쪽 이끝원(da)까지의 반경 거리.', diagram: 'front' },
  { id: 'hf', code: 'hf', label: '이뿌리높이 (Dedendum)', group: 'profile', unit: 'mm', desc: '피치원(P.C.D)에서 바깥쪽 치저원(df)까지의 반경 거리.', diagram: 'front' },
  { id: 'mop', code: 'MBP', label: '비트윈핀 (Pin Dia / M.B.P)', group: 'profile', unit: 'mm', desc: '대칭 내치 홈에 핀을 끼워 핀 안쪽 사이 거리를 측정 (치홈 폭 관리).', diagram: 'front' },
  { id: 'ca', code: 'Cα', label: '치형수정 / 프로파일 크라운', group: 'profile', unit: 'μm', desc: '내치 치면 끝단 릴리프 및 프로파일 크라운.', diagram: 'axial' },
  { id: 'cb', code: 'Cβ', label: '리드수정 / 리드 크라운', group: 'profile', unit: 'μm', desc: '내치 축방향 끝단 릴리프 및 크라운량.', diagram: 'axial' },
];

const BEVEL_FIELDS: RefFieldItem[] = [
  // 기본 정보
  { id: 'm', code: 'm', label: '대단 모듈 (Outer Module)', group: 'basic', unit: 'mm', desc: '베벨기어 대단(바깥쪽 힐) 기준 모듈 (Mx = m × z).', diagram: 'front' },
  { id: 'z', code: 'z/z₂', label: '잇수 / 상대잇수', group: 'basic', unit: 'ea', desc: '본 기어 잇수(z)와 맞물리는 상대 베벨기어 잇수(z₂). 피치각 결정.', diagram: 'front' },
  { id: 'sigma', code: 'Σ', label: '축각 (Shaft Angle)', group: 'basic', unit: 'deg', desc: '두 베벨기어 회전축이 이루는 교차 각도 (표준 직교 90°).', diagram: 'front' },
  { id: 'alpha', code: 'αn', label: '압력각 (Pressure Angle)', group: 'basic', unit: 'deg', desc: '치면 평균 위치 기준 법선 압력각 (표준 20°).', diagram: 'axial' },
  { id: 'betam', code: 'βm', label: '스파이럴각 / 방향 (RH·LH)', group: 'basic', unit: 'deg', desc: '원추 모선에 대한 치줄 비틀림각 및 감김 방향 (0° = 스트레이트 베벨).', diagram: 'axial' },
  { id: 'tx', code: 'Tx', label: '치폭 (Face Width)', group: 'basic', unit: 'mm', desc: '피치 원추 모선을 따라 측정한 이빨 길이 (권장 Px의 30% 이하).', diagram: 'front' },
  { id: 'bore', code: 'D', label: '축내경 (Bore Dia)', group: 'basic', unit: 'mm', desc: '베벨기어 블랭크 중심 축 구멍 직경.', diagram: 'front' },
  // 원추각 · 치형 치수 & 가공
  { id: 'betax', code: 'βx', label: '피치각 (Pitch Angle)', group: 'profile', unit: 'deg', desc: '회전축과 피치원추 모선이 이루는 각도 (tanβx = sinΣ / (z₂/z + cosΣ)).', diagram: 'front' },
  { id: 'gammax', code: 'γx', label: '뿌리각 (Root Angle)', group: 'profile', unit: 'deg', desc: '회전축과 치저원추 모선이 이루는 각도 (βx − θf). 치저경은 자동 환산.', diagram: 'front' },
  { id: 'alphax', code: 'αx', label: '블랭크끝각 (Face Angle)', group: 'profile', unit: 'deg', desc: '회전축과 이끝원추(블랭크 외면)가 이루는 각도 (βx + θa).', diagram: 'front' },
  { id: 'px', code: 'Px', label: '외부원추거리 (Outer Cone Dist)', group: 'profile', unit: 'mm', desc: '원추 정점(Apex)에서 대단 피치원까지의 모선 거리 (Mx / (2·sinβx)).', diagram: 'front' },
  { id: 'mx', code: 'Mx', label: '피치원경 (P.C.D)', group: 'profile', unit: 'mm', desc: '대단(Outer) 위치의 피치원 직경 (m × z).', diagram: 'front' },
  { id: 'nx', code: 'Nx', label: '외경 (Outside Dia)', group: 'profile', unit: 'mm', desc: '대단 이끝 모서리의 최대 외경 (Mx + 2·ha·cosβx).', diagram: 'front' },
  { id: 'ha', code: 'ha', label: 'Addendum (이끝높이)', group: 'profile', unit: 'mm', desc: '대단 피치원추에서 이끝원추까지의 수직 높이.', diagram: 'front' },
  { id: 'hf', code: 'hf', label: 'Dedendum (이뿌리높이)', group: 'profile', unit: 'mm', desc: '대단 피치원추에서 치저원추까지의 수직 깊이.', diagram: 'front' },
  { id: 'h', code: 'h', label: '치고 (Whole Depth)', group: 'profile', unit: 'mm', desc: '대단 전체 이빨 높이 (h = ha + hf).', diagram: 'front' },
  { id: 'j', code: 'j', label: '법선 백래시 분담량', group: 'profile', unit: 'mm', desc: '본 기어에 배분되는 법선 방향 백래시 허용 범위 (Min ~ Max).', diagram: 'axial' },
  { id: 's', code: 's', label: '평균현치두께 (Mean Chordal)', group: 'profile', unit: 'mm', desc: '치폭 중앙(Mean) 위치의 이론 현치두께 및 치높이 측정 기준.', diagram: 'axial' },
  { id: 'rc', code: 'rc', label: '커터반경 / 휠엣지R', group: 'profile', unit: 'mm/in', desc: '스파이럴 가공 페이스밀 커터 반경(rc) 및 최소 휠 엣지 반경.', diagram: 'axial' },
];

function getFieldsForType(type: GearType): RefFieldItem[] {
  if (type === '베벨기어') return BEVEL_FIELDS;
  if (type === '스플라인(IN)') return INTERNAL_FIELDS;
  return EXTERNAL_FIELDS;
}

const CalloutBadge: React.FC<{
  x: number;
  y: number;
  code: string;
  active: boolean;
  color?: string;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
}> = ({ x, y, code, active, color = '#2563eb', onSelect, onHover }) => {
  const w = Math.max(28, code.length * 7.2 + 12);
  return (
    <g
      transform={`translate(${x}, ${y})`}
      onClick={onSelect}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className="cursor-pointer"
    >
      {active && (
        <rect
          x={-w / 2 - 3}
          y={-12}
          width={w + 6}
          height={24}
          rx={6}
          fill={color}
          opacity={0.22}
        />
      )}
      <rect
        x={-w / 2}
        y={-9}
        width={w}
        height={18}
        rx={4}
        fill={active ? color : '#ffffff'}
        stroke={color}
        strokeWidth={active ? 1.8 : 1.2}
      />
      <text
        x={0}
        y={3.5}
        textAnchor="middle"
        fontSize={9.5}
        fontWeight={700}
        fontFamily="ui-monospace, SFMono-Regular, monospace"
        fill={active ? '#ffffff' : color}
      >
        {code}
      </text>
    </g>
  );
};

export const GearInputReferenceModal: React.FC<GearInputReferenceModalProps> = ({
  isOpen,
  initialGearType,
  onClose,
}) => {
  const [activeType, setActiveType] = useState<GearType>(initialGearType);
  const [selectedId, setSelectedId] = useState<string>('d');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveType(initialGearType);
      setSelectedId(initialGearType === '베벨기어' ? 'betax' : 'd');
      setHoveredId(null);
    }
  }, [isOpen, initialGearType]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const fields = getFieldsForType(activeType);
  const activeFieldId = hoveredId || selectedId;
  const activeField = fields.find((f) => f.id === activeFieldId) || fields[0];
  const basicFields = fields.filter((f) => f.group === 'basic');
  const profileFields = fields.filter((f) => f.group === 'profile');

  const isHi = (id: string) => activeFieldId === id;
  const strokeFor = (id: string, base: string) => (isHi(id) ? '#2563eb' : base);
  const widthFor = (id: string, base = 1.2) => (isHi(id) ? base + 1.4 : base);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-[1160px] max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                기어설계 입력참조 가이드
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                항목을 클릭하거나 도면 배지에 마우스를 올리면 해당 기하학 위치와 의미를 강조 표시합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
              {GEAR_TABS.map((t) => {
                const active = activeType === t.type;
                return (
                  <button
                    key={t.type}
                    type="button"
                    onClick={() => {
                      setActiveType(t.type);
                      setSelectedId(t.type === '베벨기어' ? 'betax' : 'd');
                    }}
                    className={`px-2.5 py-1 text-[11.5px] font-semibold rounded-md transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Technical SVG Diagrams + Right Field Legend */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.28fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {/* LEFT: Annotated SVG Diagrams */}
          <div className="p-4 overflow-y-auto space-y-3 bg-slate-50/40 dark:bg-slate-950/30">
            {/* Active Selection Callout Bar */}
            {activeField && (
              <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-start gap-2.5">
                <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-mono font-bold shrink-0 mt-0.5">
                  {activeField.code}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {activeField.label}
                    </span>
                    <span className="text-[10.5px] font-mono text-blue-700 dark:text-blue-300">
                      [{activeField.unit}]
                    </span>
                    <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      · {activeField.group === 'basic' ? '기어 기본 정보' : '치형 세부 / 공차'}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-700 dark:text-slate-300 mt-0.5 leading-snug">
                    {activeField.desc}
                  </p>
                </div>
              </div>
            )}

            {/* DIAGRAM 1 & 2 BY GEAR TYPE */}
            {activeType === '베벨기어' ? (
              <>
                {/* Bevel Diagram 1: Axial Cone Cross-Section */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                      ① 베벨기어 원추 단면도 (원추각 · 직경 · 치형 치수)
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      치저경 df 는 뿌리각(γx)에서 자동 환산
                    </span>
                  </div>
                  <svg viewBox="0 0 560 285" className="w-full h-auto select-none">
                    <defs>
                      <marker id="ref-arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                      </marker>
                      <marker id="ref-arr-b" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
                      </marker>
                    </defs>

                    {/* Background subtle grid */}
                    <rect x="0" y="0" width="560" height="285" rx="8" fill="#f8fafc" />

                    {/* Apex point (Origin of cones) at (120, 235) */}
                    {/* Gear Rotation Axis (horizontal line y=235) */}
                    <line x1="65" y1="235" x2="500" y2="235" stroke="#64748b" strokeWidth="1.2" strokeDasharray="10 4 2 4" />
                    <text x="498" y="250" textAnchor="end" fontSize="9.5" fill="#64748b" fontWeight="600">
                      기어 회전축
                    </text>

                    {/* Mate Shaft Axis (vertical line x=120, representing Σ=90°) */}
                    <line x1="120" y1="28" x2="120" y2="265" stroke={strokeFor('sigma', '#94a3b8')} strokeWidth={widthFor('sigma', 1.2)} strokeDasharray="8 4 2 4" />
                    <text x="125" y="40" fontSize="9.5" fill="#64748b" fontWeight="600">
                      상대 기어 축
                    </text>
                    <circle cx="120" cy="235" r="3.5" fill="#0f172a" />
                    <text x="112" y="250" textAnchor="end" fontSize="9.5" fill="#475569" fontWeight="700">
                      원추 정점 (Apex)
                    </text>

                    {/* Shaft angle Σ arc */}
                    <path
                      d="M 120 198 A 37 37 0 0 1 157 235"
                      fill="none"
                      stroke={strokeFor('sigma', '#64748b')}
                      strokeWidth={widthFor('sigma', 1.4)}
                    />

                    {/* Cone rays from Apex (120, 235):
                        Pitch cone ray βx (~36° from horizontal): to (390, 62)
                        Face cone ray αx (~41°): to (375, 42)
                        Root cone ray γx (~30°): to (404, 84)
                    */}
                    {/* Bevel Gear Blank Body (cross section) */}
                    <polygon
                      points="265,142 375,44 405,86 426,112 426,192 265,192"
                      fill="#e2e8f0"
                      stroke="#334155"
                      strokeWidth="1.4"
                    />
                    {/* Tooth region highlight */}
                    <polygon
                      points="265,142 375,44 405,86 292,155"
                      fill="#dbeafe"
                      stroke="#1d4ed8"
                      strokeWidth="1.5"
                    />
                    {/* Bore hollow section */}
                    <rect
                      x="265"
                      y="192"
                      width="161"
                      height="43"
                      fill="#ffffff"
                      stroke={strokeFor('bore', '#64748b')}
                      strokeWidth={widthFor('bore', 1.2)}
                      strokeDasharray="4 3"
                    />

                    {/* Pitch Cone Line βx */}
                    <line
                      x1="120"
                      y1="235"
                      x2="405"
                      y2="52"
                      stroke={strokeFor('betax', '#dc2626')}
                      strokeWidth={widthFor('betax', 1.5)}
                      strokeDasharray="6 3"
                    />
                    {/* Face Cone Line αx */}
                    <line
                      x1="120"
                      y1="235"
                      x2="386"
                      y2="34"
                      stroke={strokeFor('alphax', '#0ea5e9')}
                      strokeWidth={widthFor('alphax', 1.3)}
                    />
                    {/* Root Cone Line γx */}
                    <line
                      x1="120"
                      y1="235"
                      x2="416"
                      y2="80"
                      stroke={strokeFor('gammax', '#059669')}
                      strokeWidth={widthFor('gammax', 1.3)}
                    />

                    {/* Angle arcs near Apex */}
                    <path d="M 190 235 A 70 70 0 0 0 179 197" fill="none" stroke={strokeFor('gammax', '#059669')} strokeWidth={widthFor('gammax', 1.4)} />
                    <path d="M 218 235 A 98 98 0 0 0 202 182" fill="none" stroke={strokeFor('betax', '#dc2626')} strokeWidth={widthFor('betax', 1.4)} />
                    <path d="M 244 235 A 124 124 0 0 0 220 159" fill="none" stroke={strokeFor('alphax', '#0ea5e9')} strokeWidth={widthFor('alphax', 1.4)} />

                    {/* Outer Cone Distance Px dimension line parallel to pitch ray */}
                    <line
                      x1="108"
                      y1="216"
                      x2="378"
                      y2="43"
                      stroke={strokeFor('px', '#7c3aed')}
                      strokeWidth={widthFor('px', 1.3)}
                      markerStart={isHi('px') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                      markerEnd={isHi('px') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                    />

                    {/* Face Width Tx along tooth */}
                    <line
                      x1="258"
                      y1="130"
                      x2="365"
                      y2="34"
                      stroke={strokeFor('tx', '#0f172a')}
                      strokeWidth={widthFor('tx', 1.5)}
                      markerStart={isHi('tx') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                      markerEnd={isHi('tx') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                    />

                    {/* Outer Pitch Dia Mx & Outside Dia Nx vertical dimensions on right */}
                    <line
                      x1="452"
                      y1="62"
                      x2="452"
                      y2="235"
                      stroke={strokeFor('mx', '#dc2626')}
                      strokeWidth={widthFor('mx', 1.4)}
                      markerStart={isHi('mx') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                      markerEnd={isHi('mx') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                    />
                    <line x1="390" y1="62" x2="458" y2="62" stroke="#cbd5e1" strokeDasharray="3 2" />

                    <line
                      x1="494"
                      y1="44"
                      x2="494"
                      y2="235"
                      stroke={strokeFor('nx', '#0284c7')}
                      strokeWidth={widthFor('nx', 1.4)}
                      markerStart={isHi('nx') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                      markerEnd={isHi('nx') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                    />
                    <line x1="375" y1="44" x2="500" y2="44" stroke="#cbd5e1" strokeDasharray="3 2" />

                    {/* Addendum ha, Dedendum hf, Whole depth h markers at outer heel */}
                    <line x1="375" y1="44" x2="390" y2="62" stroke={strokeFor('ha', '#2563eb')} strokeWidth={widthFor('ha', 2.4)} />
                    <line x1="390" y1="62" x2="405" y2="86" stroke={strokeFor('hf', '#059669')} strokeWidth={widthFor('hf', 2.4)} />
                    <line
                      x1="398"
                      y1="38"
                      x2="424"
                      y2="78"
                      stroke={strokeFor('h', '#334155')}
                      strokeWidth={widthFor('h', 1.3)}
                      markerStart={isHi('h') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                      markerEnd={isHi('h') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                    />

                    {/* Bore vertical dimension */}
                    <line
                      x1="345"
                      y1="194"
                      x2="345"
                      y2="233"
                      stroke={strokeFor('bore', '#475569')}
                      strokeWidth={widthFor('bore', 1.3)}
                      markerStart={isHi('bore') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                      markerEnd={isHi('bore') ? 'url(#ref-arr-b)' : 'url(#ref-arr)'}
                    />

                    {/* Interactive Callout Badges */}
                    <CalloutBadge x={148} y={208} code="Σ" active={isHi('sigma')} color="#475569" onSelect={() => setSelectedId('sigma')} onHover={(h) => setHoveredId(h ? 'sigma' : null)} />
                    <CalloutBadge x={182} y={178} code="γx" active={isHi('gammax')} color="#059669" onSelect={() => setSelectedId('gammax')} onHover={(h) => setHoveredId(h ? 'gammax' : null)} />
                    <CalloutBadge x={218} y={160} code="βx" active={isHi('betax')} color="#dc2626" onSelect={() => setSelectedId('betax')} onHover={(h) => setHoveredId(h ? 'betax' : null)} />
                    <CalloutBadge x={246} y={136} code="αx" active={isHi('alphax')} color="#0284c7" onSelect={() => setSelectedId('alphax')} onHover={(h) => setHoveredId(h ? 'alphax' : null)} />
                    <CalloutBadge x={200} y={115} code="Px" active={isHi('px')} color="#7c3aed" onSelect={() => setSelectedId('px')} onHover={(h) => setHoveredId(h ? 'px' : null)} />
                    <CalloutBadge x={295} y={66} code="Tx" active={isHi('tx')} color="#0f172a" onSelect={() => setSelectedId('tx')} onHover={(h) => setHoveredId(h ? 'tx' : null)} />
                    <CalloutBadge x={360} y={24} code="ha" active={isHi('ha')} color="#2563eb" onSelect={() => setSelectedId('ha')} onHover={(h) => setHoveredId(h ? 'ha' : null)} />
                    <CalloutBadge x={428} y={96} code="hf" active={isHi('hf')} color="#059669" onSelect={() => setSelectedId('hf')} onHover={(h) => setHoveredId(h ? 'hf' : null)} />
                    <CalloutBadge x={424} y={48} code="h" active={isHi('h')} color="#334155" onSelect={() => setSelectedId('h')} onHover={(h) => setHoveredId(h ? 'h' : null)} />
                    <CalloutBadge x={452} y={150} code="Mx" active={isHi('mx')} color="#dc2626" onSelect={() => setSelectedId('mx')} onHover={(h) => setHoveredId(h ? 'mx' : null)} />
                    <CalloutBadge x={516} y={120} code="Nx" active={isHi('nx')} color="#0284c7" onSelect={() => setSelectedId('nx')} onHover={(h) => setHoveredId(h ? 'nx' : null)} />
                    <CalloutBadge x={345} y={214} code="D" active={isHi('bore')} color="#475569" onSelect={() => setSelectedId('bore')} onHover={(h) => setHoveredId(h ? 'bore' : null)} />
                    <CalloutBadge x={58} y={78} code="m · z" active={isHi('m') || isHi('z')} color="#2563eb" onSelect={() => setSelectedId('m')} onHover={(h) => setHoveredId(h ? 'm' : null)} />
                  </svg>
                </div>

                {/* Bevel Diagram 2: Spiral Angle, Backlash, Tooth Thickness & Cutter */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                    ② 스파이럴 비틀림 · 치두께 · 커터 가공 기준
                  </div>
                  <svg viewBox="0 0 560 155" className="w-full h-auto select-none">
                    <rect x="0" y="0" width="560" height="155" rx="8" fill="#f8fafc" />

                    {/* Left half: Spiral tooth trace & cutter radius */}
                    <text x="16" y="20" fontSize="10" fontWeight="700" fill="#475569">
                      스파이럴 치줄 &amp; 커터 반경 (rc)
                    </text>
                    {/* Cone pitch line */}
                    <line x1="25" y1="88" x2="255" y2="88" stroke="#94a3b8" strokeDasharray="6 3" />
                    {/* Spiral curved teeth */}
                    <path d="M 65 130 Q 130 92 205 42" fill="none" stroke={strokeFor('betam', '#1e293b')} strokeWidth={widthFor('betam', 3)} />
                    <path d="M 105 134 Q 170 96 240 48" fill="none" stroke="#94a3b8" strokeWidth="2.2" />
                    {/* Tangent at mean point */}
                    <line x1="115" y1="100" x2="180" y2="54" stroke={strokeFor('betam', '#2563eb')} strokeWidth={widthFor('betam', 1.4)} strokeDasharray="4 2" />
                    {/* Cutter arc */}
                    <path d="M 62 128 A 145 145 0 0 1 206 42" fill="none" stroke={strokeFor('rc', '#d97706')} strokeWidth={widthFor('rc', 1.6)} strokeDasharray="3 3" />
                    <line x1="140" y1="84" x2="88" y2="42" stroke={strokeFor('rc', '#d97706')} strokeWidth={widthFor('rc', 1.4)} />
                    <circle cx="88" cy="42" r="2.5" fill="#d97706" />

                    <CalloutBadge x={178} y={102} code="βm" active={isHi('betam')} color="#2563eb" onSelect={() => setSelectedId('betam')} onHover={(h) => setHoveredId(h ? 'betam' : null)} />
                    <CalloutBadge x={88} y={42} code="rc" active={isHi('rc')} color="#d97706" onSelect={() => setSelectedId('rc')} onHover={(h) => setHoveredId(h ? 'rc' : null)} />

                    {/* Divider */}
                    <line x1="278" y1="14" x2="278" y2="142" stroke="#cbd5e1" strokeDasharray="3 3" />

                    {/* Right half: Normal section tooth thickness s, pressure angle αn, backlash j */}
                    <text x="296" y="20" fontSize="10" fontWeight="700" fill="#475569">
                      평균 단면 치두께(s) · 압력각(αn) · 백래시(j)
                    </text>
                    {/* Pitch line */}
                    <line x1="296" y1="86" x2="540" y2="86" stroke="#dc2626" strokeWidth="1.2" strokeDasharray="6 3" />
                    {/* Tooth 1 (current gear) */}
                    <path d="M 310 128 L 336 46 L 374 46 L 400 128" fill="#dbeafe" stroke="#1d4ed8" strokeWidth="1.8" />
                    {/* Mating tooth flank (dashed) showing backlash j */}
                    <path d="M 412 128 L 436 46 L 474 46 L 500 128" fill="#f1f5f9" stroke="#64748b" strokeWidth="1.5" strokeDasharray="4 3" />
                    {/* Mean chordal thickness s */}
                    <line x1="323" y1="86" x2="387" y2="86" stroke={strokeFor('s', '#059669')} strokeWidth={widthFor('s', 2.6)} />
                    {/* Pressure angle vertical reference */}
                    <line x1="387" y1="42" x2="387" y2="120" stroke={strokeFor('alpha', '#7c3aed')} strokeWidth={widthFor('alpha', 1.2)} strokeDasharray="3 2" />
                    {/* Backlash gap j */}
                    <line x1="391" y1="74" x2="418" y2="74" stroke={strokeFor('j', '#dc2626')} strokeWidth={widthFor('j', 2.2)} />

                    <CalloutBadge x={355} y={110} code="s" active={isHi('s')} color="#059669" onSelect={() => setSelectedId('s')} onHover={(h) => setHoveredId(h ? 's' : null)} />
                    <CalloutBadge x={386} y={36} code="αn" active={isHi('alpha')} color="#7c3aed" onSelect={() => setSelectedId('alpha')} onHover={(h) => setHoveredId(h ? 'alpha' : null)} />
                    <CalloutBadge x={430} y={74} code="j" active={isHi('j')} color="#dc2626" onSelect={() => setSelectedId('j')} onHover={(h) => setHoveredId(h ? 'j' : null)} />
                  </svg>
                </div>
              </>
            ) : activeType === '스플라인(IN)' ? (
              <>
                {/* Internal Spline Diagram 1: Front Tooth Profile (Inverted radial order!) */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                      ① 내치 스플라인 단면도 (안쪽이 TIP Dia da · 바깥쪽이 치저경 df)
                    </span>
                    <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                      da &lt; d &lt; SAP &lt; TIF &lt; df &lt; 외경(D)
                    </span>
                  </div>
                  <svg viewBox="0 0 560 285" className="w-full h-auto select-none">
                    <rect x="0" y="0" width="560" height="285" rx="8" fill="#f8fafc" />

                    {/* Ring body (outer top, internal teeth pointing DOWN toward center) */}
                    <path
                      d="M 50 32 L 510 32 L 510 82 L 455 82 L 442 184 L 404 184 L 390 82 L 325 82 L 310 184 L 250 184 L 235 82 L 170 82 L 156 184 L 118 184 L 105 82 L 50 82 Z"
                      fill="#e2e8f0"
                      stroke="#334155"
                      strokeWidth="1.6"
                    />
                    {/* Center highlight tooth */}
                    <path
                      d="M 235 82 L 250 184 L 310 184 L 325 82 Z"
                      fill="#dbeafe"
                      stroke="#1d4ed8"
                      strokeWidth="1.7"
                    />

                    {/* Horizontal Reference Diameter Lines (Top = Outer, Bottom = Inner center) */}
                    {/* Outer Rim D */}
                    <line x1="42" y1="32" x2="520" y2="32" stroke={strokeFor('bore', '#334155')} strokeWidth={widthFor('bore', 1.4)} />
                    {/* Root Dia df (Outer groove bottom) */}
                    <line x1="42" y1="82" x2="520" y2="82" stroke={strokeFor('df', '#059669')} strokeWidth={widthFor('df', 1.5)} strokeDasharray="6 3" />
                    {/* TIF */}
                    <line x1="42" y1="98" x2="520" y2="98" stroke={strokeFor('tif', '#0891b2')} strokeWidth={widthFor('tif', 1.2)} strokeDasharray="3 3" />
                    {/* SAP */}
                    <line x1="42" y1="114" x2="520" y2="114" stroke={strokeFor('sap', '#7c3aed')} strokeWidth={widthFor('sap', 1.2)} strokeDasharray="4 2" />
                    {/* P.C.D d */}
                    <line x1="42" y1="142" x2="520" y2="142" stroke={strokeFor('d', '#dc2626')} strokeWidth={widthFor('d', 1.7)} strokeDasharray="8 3 2 3" />
                    {/* TIP Dia da (Inner bore tip) */}
                    <line x1="42" y1="184" x2="520" y2="184" stroke={strokeFor('da', '#2563eb')} strokeWidth={widthFor('da', 1.6)} />
                    {/* Base Circle db (below da for visualization) */}
                    <line x1="42" y1="210" x2="520" y2="210" stroke={strokeFor('db', '#d97706')} strokeWidth={widthFor('db', 1.2)} strokeDasharray="5 3" />

                    {/* Between-Pin Circle (MBP) seated in tooth space */}
                    <circle
                      cx="202"
                      cy="132"
                      r="20"
                      fill="#fef3c7"
                      stroke={strokeFor('mop', '#d97706')}
                      strokeWidth={widthFor('mop', 1.8)}
                    />
                    <line x1="202" y1="152" x2="202" y2="255" stroke={strokeFor('mop', '#d97706')} strokeWidth={widthFor('mop', 1.4)} strokeDasharray="3 2" />
                    <text x="280" y="272" textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">
                      ▼ 기어 중심 방향 (내측) ▼
                    </text>

                    {/* ha & hf vertical brackets */}
                    <line x1="348" y1="142" x2="348" y2="184" stroke={strokeFor('ha', '#2563eb')} strokeWidth={widthFor('ha', 2.4)} />
                    <line x1="348" y1="82" x2="348" y2="142" stroke={strokeFor('hf', '#059669')} strokeWidth={widthFor('hf', 2.4)} />

                    {/* Pressure angle line */}
                    <line x1="244" y1="142" x2="244" y2="225" stroke={strokeFor('alpha', '#7c3aed')} strokeWidth={widthFor('alpha', 1.3)} strokeDasharray="3 2" />
                    <line x1="244" y1="142" x2="270" y2="225" stroke={strokeFor('alpha', '#7c3aed')} strokeWidth={widthFor('alpha', 1.4)} />

                    {/* Callout Badges */}
                    <CalloutBadge x={75} y={32} code="D (외경)" active={isHi('bore')} color="#334155" onSelect={() => setSelectedId('bore')} onHover={(h) => setHoveredId(h ? 'bore' : null)} />
                    <CalloutBadge x={485} y={82} code="df" active={isHi('df')} color="#059669" onSelect={() => setSelectedId('df')} onHover={(h) => setHoveredId(h ? 'df' : null)} />
                    <CalloutBadge x={485} y={102} code="TIF" active={isHi('tif')} color="#0891b2" onSelect={() => setSelectedId('tif')} onHover={(h) => setHoveredId(h ? 'tif' : null)} />
                    <CalloutBadge x={485} y={122} code="SAP" active={isHi('sap')} color="#7c3aed" onSelect={() => setSelectedId('sap')} onHover={(h) => setHoveredId(h ? 'sap' : null)} />
                    <CalloutBadge x={485} y={146} code="P.C.D" active={isHi('d')} color="#dc2626" onSelect={() => setSelectedId('d')} onHover={(h) => setHoveredId(h ? 'd' : null)} />
                    <CalloutBadge x={485} y={184} code="da (소경)" active={isHi('da')} color="#2563eb" onSelect={() => setSelectedId('da')} onHover={(h) => setHoveredId(h ? 'da' : null)} />
                    <CalloutBadge x={485} y={210} code="db" active={isHi('db')} color="#d97706" onSelect={() => setSelectedId('db')} onHover={(h) => setHoveredId(h ? 'db' : null)} />

                    <CalloutBadge x={365} y={163} code="ha" active={isHi('ha')} color="#2563eb" onSelect={() => setSelectedId('ha')} onHover={(h) => setHoveredId(h ? 'ha' : null)} />
                    <CalloutBadge x={365} y={112} code="hf" active={isHi('hf')} color="#059669" onSelect={() => setSelectedId('hf')} onHover={(h) => setHoveredId(h ? 'hf' : null)} />
                    <CalloutBadge x={202} y={232} code="MBP" active={isHi('mop')} color="#d97706" onSelect={() => setSelectedId('mop')} onHover={(h) => setHoveredId(h ? 'mop' : null)} />
                    <CalloutBadge x={268} y={222} code="α" active={isHi('alpha')} color="#7c3aed" onSelect={() => setSelectedId('alpha')} onHover={(h) => setHoveredId(h ? 'alpha' : null)} />
                    <CalloutBadge x={85} y={142} code="m · z · x" active={isHi('m') || isHi('z') || isHi('x')} color="#2563eb" onSelect={() => setSelectedId('m')} onHover={(h) => setHoveredId(h ? 'm' : null)} />
                    <CalloutBadge x={202} y={102} code="jt" active={isHi('jt')} color="#dc2626" onSelect={() => setSelectedId('jt')} onHover={(h) => setHoveredId(h ? 'jt' : null)} />
                  </svg>
                </div>

                {/* Axial & Modification Diagram (Shared for Cylindrical) */}
                <AxialModDiagram activeFieldId={activeFieldId} isInternal onSelect={setSelectedId} onHover={setHoveredId} />
              </>
            ) : (
              <>
                {/* External Gear (Involute / Spline EX) Diagram 1: Front Tooth Profile */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                      ① 외치 치형 단면도 (직경 기준 · 측정 치수)
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      df &lt; TIF &lt; SAP &lt; db &lt; P.C.D(d) &lt; da
                    </span>
                  </div>
                  <svg viewBox="0 0 560 285" className="w-full h-auto select-none">
                    <rect x="0" y="0" width="560" height="285" rx="8" fill="#f8fafc" />

                    {/* External Gear 3-Tooth Profile */}
                    <path
                      d="M 45 242 L 75 242 L 94 218 L 116 66 L 154 66 L 176 218 L 210 218 L 232 66 L 288 66 L 310 218 L 344 218 L 366 66 L 404 66 L 426 218 L 455 242 L 515 242 L 515 270 L 45 270 Z"
                      fill="#e2e8f0"
                      stroke="#334155"
                      strokeWidth="1.6"
                    />
                    {/* Highlighted Center Tooth */}
                    <path
                      d="M 210 218 C 218 216 222 195 224 176 L 232 66 L 288 66 L 296 176 C 298 195 302 216 310 218 Z"
                      fill="#dbeafe"
                      stroke="#1d4ed8"
                      strokeWidth="1.8"
                    />

                    {/* Horizontal Reference Diameter Lines */}
                    {/* Tip Dia da */}
                    <line x1="36" y1="66" x2="522" y2="66" stroke={strokeFor('da', '#2563eb')} strokeWidth={widthFor('da', 1.6)} />
                    {/* Pitch Dia d (P.C.D) */}
                    <line x1="36" y1="132" x2="522" y2="132" stroke={strokeFor('d', '#dc2626')} strokeWidth={widthFor('d', 1.7)} strokeDasharray="8 3 2 3" />
                    {/* Base Circle db (B.C.D) */}
                    <line x1="36" y1="158" x2="522" y2="158" stroke={strokeFor('db', '#d97706')} strokeWidth={widthFor('db', 1.3)} strokeDasharray="5 3" />
                    {/* SAP */}
                    <line x1="36" y1="178" x2="522" y2="178" stroke={strokeFor('sap', '#7c3aed')} strokeWidth={widthFor('sap', 1.2)} strokeDasharray="4 2" />
                    {/* TIF */}
                    <line x1="36" y1="198" x2="522" y2="198" stroke={strokeFor('tif', '#0891b2')} strokeWidth={widthFor('tif', 1.2)} strokeDasharray="3 3" />
                    {/* Root Dia df */}
                    <line x1="36" y1="218" x2="522" y2="218" stroke={strokeFor('df', '#059669')} strokeWidth={widthFor('df', 1.6)} strokeDasharray="6 3" />

                    {/* Over-Pin (MOP) seated in left tooth space */}
                    <circle
                      cx="193"
                      cy="118"
                      r="20"
                      fill="#fef3c7"
                      stroke={strokeFor('mop', '#d97706')}
                      strokeWidth={widthFor('mop', 1.8)}
                    />
                    <line x1="193" y1="98" x2="193" y2="30" stroke={strokeFor('mop', '#d97706')} strokeWidth={widthFor('mop', 1.3)} strokeDasharray="3 2" />

                    {/* Span Measurement Wk caliper across 2 teeth */}
                    <line x1="112" y1="42" x2="296" y2="42" stroke={strokeFor('wk', '#0f766e')} strokeWidth={widthFor('wk', 1.8)} />
                    <line x1="112" y1="36" x2="112" y2="122" stroke={strokeFor('wk', '#0f766e')} strokeWidth={widthFor('wk', 1.2)} strokeDasharray="3 2" />
                    <line x1="296" y1="36" x2="296" y2="122" stroke={strokeFor('wk', '#0f766e')} strokeWidth={widthFor('wk', 1.2)} strokeDasharray="3 2" />

                    {/* Addendum ha & Dedendum hf vertical bars */}
                    <line x1="334" y1="66" x2="334" y2="132" stroke={strokeFor('ha', '#2563eb')} strokeWidth={widthFor('ha', 2.4)} />
                    <line x1="334" y1="132" x2="334" y2="218" stroke={strokeFor('hf', '#059669')} strokeWidth={widthFor('hf', 2.4)} />

                    {/* Pressure angle α */}
                    <line x1="292" y1="132" x2="292" y2="75" stroke={strokeFor('alpha', '#7c3aed')} strokeWidth={widthFor('alpha', 1.2)} strokeDasharray="3 2" />
                    <line x1="292" y1="132" x2="275" y2="75" stroke={strokeFor('alpha', '#7c3aed')} strokeWidth={widthFor('alpha', 1.5)} />

                    {/* Backlash jt marker */}
                    <line x1="316" y1="132" x2="352" y2="132" stroke={strokeFor('jt', '#dc2626')} strokeWidth={widthFor('jt', 2.4)} />

                    {/* Interactive Callout Badges */}
                    <CalloutBadge x={485} y={66} code="da (TIP)" active={isHi('da')} color="#2563eb" onSelect={() => setSelectedId('da')} onHover={(h) => setHoveredId(h ? 'da' : null)} />
                    <CalloutBadge x={485} y={132} code="P.C.D (d)" active={isHi('d')} color="#dc2626" onSelect={() => setSelectedId('d')} onHover={(h) => setHoveredId(h ? 'd' : null)} />
                    <CalloutBadge x={485} y={158} code="B.C.D (db)" active={isHi('db')} color="#d97706" onSelect={() => setSelectedId('db')} onHover={(h) => setHoveredId(h ? 'db' : null)} />
                    <CalloutBadge x={485} y={178} code="SAP" active={isHi('sap')} color="#7c3aed" onSelect={() => setSelectedId('sap')} onHover={(h) => setHoveredId(h ? 'sap' : null)} />
                    <CalloutBadge x={485} y={198} code="TIF" active={isHi('tif')} color="#0891b2" onSelect={() => setSelectedId('tif')} onHover={(h) => setHoveredId(h ? 'tif' : null)} />
                    <CalloutBadge x={485} y={218} code="df (치저)" active={isHi('df')} color="#059669" onSelect={() => setSelectedId('df')} onHover={(h) => setHoveredId(h ? 'df' : null)} />

                    <CalloutBadge x={193} y={24} code="MOP" active={isHi('mop')} color="#d97706" onSelect={() => setSelectedId('mop')} onHover={(h) => setHoveredId(h ? 'mop' : null)} />
                    <CalloutBadge x={252} y={42} code="Wk" active={isHi('wk')} color="#0f766e" onSelect={() => setSelectedId('wk')} onHover={(h) => setHoveredId(h ? 'wk' : null)} />
                    <CalloutBadge x={352} y={98} code="ha" active={isHi('ha')} color="#2563eb" onSelect={() => setSelectedId('ha')} onHover={(h) => setHoveredId(h ? 'ha' : null)} />
                    <CalloutBadge x={352} y={174} code="hf" active={isHi('hf')} color="#059669" onSelect={() => setSelectedId('hf')} onHover={(h) => setHoveredId(h ? 'hf' : null)} />
                    <CalloutBadge x={282} y={92} code="α" active={isHi('alpha')} color="#7c3aed" onSelect={() => setSelectedId('alpha')} onHover={(h) => setHoveredId(h ? 'alpha' : null)} />
                    <CalloutBadge x={382} y={132} code="jt" active={isHi('jt')} color="#dc2626" onSelect={() => setSelectedId('jt')} onHover={(h) => setHoveredId(h ? 'jt' : null)} />
                    <CalloutBadge x={75} y={132} code="m · z · x" active={isHi('m') || isHi('z') || isHi('x')} color="#2563eb" onSelect={() => setSelectedId('m')} onHover={(h) => setHoveredId(h ? 'm' : null)} />
                  </svg>
                </div>

                {/* Axial & Modification Diagram */}
                <AxialModDiagram activeFieldId={activeFieldId} isInternal={false} onSelect={setSelectedId} onHover={setHoveredId} />
              </>
            )}
          </div>

          {/* RIGHT: Interactive Field Reference List */}
          <div className="p-4 overflow-y-auto space-y-4 bg-white dark:bg-slate-900">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  기어 기본 정보 ({basicFields.length})
                </h3>
                <span className="text-[10.5px] text-slate-400">클릭 시 도면 강조</span>
              </div>
              <div className="space-y-1">
                {basicFields.map((f) => {
                  const active = activeFieldId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedId(f.id)}
                      onMouseEnter={() => setHoveredId(f.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700'
                          : 'bg-slate-50/50 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono font-bold shrink-0 ${
                              active
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {f.code}
                          </span>
                          <span className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 truncate">
                            {f.label}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {f.unit}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                        {f.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {activeType === '베벨기어'
                    ? `원추각 · 치형 · 가공 사양 (${profileFields.length})`
                    : `치형 세부 · 측정 · 수정 (${profileFields.length})`}
                </h3>
                <span className="text-[10.5px] text-slate-400">미입력 시 자동계산</span>
              </div>
              <div className="space-y-1">
                {profileFields.map((f) => {
                  const active = activeFieldId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedId(f.id)}
                      onMouseEnter={() => setHoveredId(f.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700'
                          : 'bg-slate-50/50 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono font-bold shrink-0 ${
                              active
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {f.code}
                          </span>
                          <span className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 truncate">
                            {f.label}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {f.unit}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                        {f.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <Info className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
              <span>
                각 입력 칸에서 사칙연산(예: <code className="font-mono">25.4*2</code>)을 바로 입력할 수 있으며, 치형 세부 항목은 도면 값이 없을 때 비워두면 표준 공식으로 자동 계산됩니다.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const AxialModDiagram: React.FC<{
  activeFieldId: string;
  isInternal: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}> = ({ activeFieldId, isInternal, onSelect, onHover }) => {
  const isHi = (id: string) => activeFieldId === id;
  const strokeFor = (id: string, base: string) => (isHi(id) ? '#2563eb' : base);
  const widthFor = (id: string, base = 1.3) => (isHi(id) ? base + 1.4 : base);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
      <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100 mb-1.5">
        ② 축방향 치폭 · 비틀림각 · 치형/리드 수정 (Cα · Cβ)
      </div>
      <svg viewBox="0 0 560 155" className="w-full h-auto select-none">
        <rect x="0" y="0" width="560" height="155" rx="8" fill="#f8fafc" />

        {/* Left: Axial view (Face width b, Helix β, Bore/Outer D) */}
        <text x="16" y="20" fontSize="10" fontWeight="700" fill="#475569">
          축방향 투영 (치폭 b · 비틀림각 β · {isInternal ? '외경 D' : '축내경 D'})
        </text>
        {/* Gear body rectangle */}
        <rect x="48" y="40" width="150" height="88" rx="3" fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
        {/* Helical tooth slant lines */}
        <line x1="62" y1="40" x2="104" y2="128" stroke={strokeFor('beta', '#1d4ed8')} strokeWidth={widthFor('beta', 1.6)} />
        <line x1="100" y1="40" x2="142" y2="128" stroke={strokeFor('beta', '#1d4ed8')} strokeWidth={widthFor('beta', 1.6)} />
        <line x1="138" y1="40" x2="180" y2="128" stroke={strokeFor('beta', '#1d4ed8')} strokeWidth={widthFor('beta', 1.6)} />
        {/* Axis centerline */}
        <line x1="28" y1="84" x2="218" y2="84" stroke="#64748b" strokeDasharray="8 3 2 3" />
        {/* Bore inner hole (dashed) */}
        <rect
          x="48"
          y="66"
          width="150"
          height="36"
          fill="#ffffff"
          fillOpacity={0.75}
          stroke={strokeFor('bore', '#475569')}
          strokeWidth={widthFor('bore', 1.3)}
          strokeDasharray="4 3"
        />
        {/* Face width b dimension */}
        <line x1="48" y1="142" x2="198" y2="142" stroke={strokeFor('b', '#0f172a')} strokeWidth={widthFor('b', 1.6)} />
        <line x1="48" y1="130" x2="48" y2="146" stroke="#64748b" />
        <line x1="198" y1="130" x2="198" y2="146" stroke="#64748b" />

        <CalloutBadge x={123} y={142} code="b" active={isHi('b')} color="#0f172a" onSelect={() => onSelect('b')} onHover={(h) => onHover(h ? 'b' : null)} />
        <CalloutBadge x={132} y={54} code="β" active={isHi('beta')} color="#2563eb" onSelect={() => onSelect('beta')} onHover={(h) => onHover(h ? 'beta' : null)} />
        <CalloutBadge x={228} y={84} code="D" active={isHi('bore')} color="#475569" onSelect={() => onSelect('bore')} onHover={(h) => onHover(h ? 'bore' : null)} />

        {/* Divider */}
        <line x1="266" y1="14" x2="266" y2="142" stroke="#cbd5e1" strokeDasharray="3 3" />

        {/* Middle: Profile modification Cα */}
        <text x="282" y="20" fontSize="10" fontWeight="700" fill="#475569">
          치형수정 (Cα)
        </text>
        <line x1="330" y1="36" x2="330" y2="132" stroke="#94a3b8" strokeDasharray="4 3" />
        <path
          d="M 320 42 Q 334 84 322 126"
          fill="none"
          stroke={strokeFor('ca', '#2563eb')}
          strokeWidth={widthFor('ca', 2.2)}
        />
        <text x="342" y="48" fontSize="9" fill="#64748b">이끝 릴리프</text>
        <text x="342" y="128" fontSize="9" fill="#64748b">이뿌리 릴리프</text>
        <CalloutBadge x={306} y={84} code="Cα" active={isHi('ca')} color="#2563eb" onSelect={() => onSelect('ca')} onHover={(h) => onHover(h ? 'ca' : null)} />

        {/* Right: Lead modification Cβ */}
        <text x="430" y="20" fontSize="10" fontWeight="700" fill="#475569">
          리드수정 (Cβ)
        </text>
        <line x1="422" y1="84" x2="542" y2="84" stroke="#94a3b8" strokeDasharray="4 3" />
        <path
          d="M 426 98 Q 482 68 538 98"
          fill="none"
          stroke={strokeFor('cb', '#059669')}
          strokeWidth={widthFor('cb', 2.2)}
        />
        <text x="482" y="118" textAnchor="middle" fontSize="9" fill="#64748b">
          치폭 중앙 크라운 · 양단 릴리프
        </text>
        <CalloutBadge x={482} y={76} code="Cβ" active={isHi('cb')} color="#059669" onSelect={() => onSelect('cb')} onHover={(h) => onHover(h ? 'cb' : null)} />
      </svg>
    </div>
  );
};
