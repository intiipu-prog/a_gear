import { NoteItem } from '../types/gear';

export const BASIC_CATALOG_VERSION = '2026-12-02';
const NOW = BASIC_CATALOG_VERSION;

const LEGACY_BASIC_TITLES: Record<string, string> = {
  'basic-1': '인볼루트 치형 기초 (Involute Tooth Profile)',
  'basic-2': '전위 계수 및 백래시 설계 (Profile Shift & Backlash)',
  'basic-3': '물림률 및 치면 접촉 해석 (Contact Ratio)',
};

function makeSlidePage(id: string, title: string, html: string) {
  return { id, title, html };
}

export const DEFAULT_BASIC_ITEMS: NoteItem[] = [
  // ===================== 1. 기어 개요 및 종류 · 동력전달 기초 =====================
  {
    id: 'basic-gear-types',
    groupName: '1. 기어 개요 및 종류 · 동력전달 기초',
    title: '기어의 역할과 축 배치별 종류 총정리 (평행축 · 교차축 · 엇갈린축)',
    content:
      '1. 기어의 3대 기능\n' +
      '• 확실한 동력 전달 (미끄럼 없는 정속비 전달, 높은 전달 효율)\n' +
      '• 회전 속도 및 토크 변환 (감속비 i = z2 / z1 = n1 / n2 = T2 / (T1 · η))\n' +
      '• 회전 방향 전환 및 축 방향(직각·교차·직선운동) 변환\n\n' +
      '2. 축 배치별 대표 기어 종류와 특징\n' +
      '• 평행축 (Parallel Axes):\n' +
      '  - 평기어 (Spur): 잇줄이 축과 평행, 축방향 추력 0, 제작 용이·저원가, 고속 시 소음 큼 (효율 98~99.5%)\n' +
      '  - 헬리컬 기어 (Helical): 비틀림각 β 부여 → 물림률 증가로 정숙·고부하 가능, 축방향 추력 발생 (효율 97~99%)\n' +
      '  - 더블 헬리컬 / 헤링본 (Herringbone): 좌우 대칭 비틀림으로 축추력 상쇄, 대형·고출력 터빈/압연기용\n' +
      '  - 내치 기어 (Internal): 링 내측 치형, 소형화·유성감속기 핵심, 중심거리 축소\n' +
      '  - 랙과 피니언 (Rack & Pinion): 회전 운동 ↔ 직선 운동 변환 (조향장치, 공작기계 이송)\n' +
      '• 교차축 (Intersecting Axes, 보통 90°):\n' +
      '  - 스트레이트 베벨 (Straight Bevel): 저속·차동장치, 축방향+반경 하중\n' +
      '  - 스파이럴 베벨 (Spiral Bevel): 곡선 잇줄 → 정숙·고속·고하중 (효율 96~98%)\n' +
      '  - 제로르 베벨 (Zerol Bevel): 비틀림각 0° 곡선치, 스트레이트 대비 추력 적고 연삭 용이\n' +
      '• 엇갈린축 (Skew / Non-Intersecting Axes):\n' +
      '  - 하이포이드 기어 (Hypoid): 피니언 축 오프셋 → 피니언 대형화·고토크·저소음, 미끄럼 커서 EP 오일 필수 (효율 92~96%)\n' +
      '  - 웜과 웜휠 (Worm): 1단 고감속비(10:1~100:1), 정숙·자립성(Self-locking) 가능, 미끄럼 손실로 효율 낮음(40~85%)\n' +
      '  - 나사 기어 (Crossed Helical): 점 접촉으로 경부하·계측/보조구동 전용.',
    htmlPages: [
      makeSlidePage(
        'basic-gear-types-p1',
        '축 배치별 기어 종류 종합 비교표',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 8px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">축 배치별 기어 종류 및 공학적 특성 총정리</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11px;line-height:1.45;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;width:13%;">축 배치</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;width:18%;">기어 형식</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;width:13%;">단일 효율</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;width:13%;">감속비 범위</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;">핵심 특징 및 대표 적용처</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td rowspan="4" style="padding:5px 7px;border:1px solid #cbd5e1;background:#eff6ff;font-weight:700;color:#1d4ed8;">평행축<br/>(Parallel)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>평기어 (Spur)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">98~99.5%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 : 1 ~ 6 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">축추력 0 · 구조 단순 · 저비용 · 고속 시 치물림 소음 큼</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>헬리컬 (Helical)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">97~99%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 : 1 ~ 8 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">높은 물림률 · 정숙/고속(EV·변속기 표준) · 축방향 추력 발생</td>
      </tr>
      <tr>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>헤링본 (Double Helical)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">97~99%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 : 1 ~ 10 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">좌우 대칭 비틀림으로 축추력 자체 상쇄 · 대형 중하중/터빈</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>내치 / 랙 (Internal·Rack)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">98~99.5%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">유성 3~12:1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">내치: 유성감속기 소형화 · 랙: 회전↔직선운동 변환(조향·이송)</td>
      </tr>
      <tr>
        <td rowspan="2" style="padding:5px 7px;border:1px solid #cbd5e1;background:#fefce8;font-weight:700;color:#92400e;">교차축<br/>(Intersecting)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>스트레이트 베벨</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">96~98%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 : 1 ~ 5 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">직선 치형 · 차동장치(Differential)·저속 직각 동력 전달</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>스파이럴 / 제로르 베벨</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">96~98%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 : 1 ~ 7 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">곡선 치형으로 연속 맞물림 · 고속·고토크·항공/산업용 직각 감속</td>
      </tr>
      <tr>
        <td rowspan="2" style="padding:5px 7px;border:1px solid #cbd5e1;background:#f0fdf4;font-weight:700;color:#166534;">엇갈린축<br/>(Skew)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>하이포이드 (Hypoid)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">92~96%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">3 : 1 ~ 10 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">축 오프셋 → 피니언 강성↑·초정숙(차량 액슬) · 극압(GL-5) 오일 필수</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>웜 기어 (Worm)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">40~85%</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">10 : 1 ~ 100 : 1</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">1단 초대형 감속·자립성(역전 방지) · 미끄럼 발열 커서 청동 휠 적용</td>
      </tr>
    </tbody>
  </table>
</div>`
      ),
      makeSlidePage(
        'basic-gear-types-p2',
        '동력전달 기본 관계식과 기어 선정 체크리스트',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">동력 전달 기본 공식 및 설계 초기 기어 형식 선정 가이드</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.6;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">필수 동력·속도·토크 관계식</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>감속비 (Gear Ratio)</strong>: i = z2 / z1 = n1 / n2 = d2 / d1</li>
        <li><strong>토크 (Torque)</strong>: T [N·m] = 9549 × P [kW] / n [rpm]</li>
        <li><strong>출력 토크</strong>: T2 = T1 × i × η (η: 기어단 전달 효율)</li>
        <li><strong>피치원 주속 (Pitch Line Velocity)</strong>: v [m/s] = π · d · n / 60,000</li>
        <li><strong>소잇수 조합 팁</strong>: 피니언과 기어 잇수를 <strong>서로소(Hunting Tooth)</strong>로 설계하면 동일 치면 반복 접촉 방지 → 편마모·소음 저감</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">설계 목적별 최적 기어 형식 선정</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>초고속·저소음 (EV 감속기, >15,000 rpm)</strong>: 정밀 연삭/호닝 헬리컬 기어 (β = 18°~28°)</li>
        <li><strong>고감속·콤팩트 (로봇/서보 감속기)</strong>: 유성 기어열(Planetary), 하모닉·사이클로이드</li>
        <li><strong>직각 고하중 전달 (차량 액슬/산업)</strong>: 스파이럴 베벨 또는 하이포이드 기어</li>
        <li><strong>역구동 방지·초고감속 (승강기/컨베이어)</strong>: 저리드각 웜 기어</li>
        <li><strong>축 토크 결합 (비회전 정합)</strong>: 인볼루트 스플라인 (ISO 4156 / ANSI B92.1)</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-terminology-dimensions',
    groupName: '1. 기어 개요 및 종류 · 동력전달 기초',
    title: '기어 핵심 용어, 각부 치수 및 모듈(m) · DP · CP 환산 (ISO 21771-1)',
    content:
      '1. 기어 크기의 기준 — 모듈(Module, m)\n' +
      '• 모듈 m = d / z = p / π [mm]: 기준원 지름을 잇수로 나눈 값 (SI/ISO/KS/JIS 표준). 모듈이 클수록 이가 크고 강도가 높음.\n' +
      '• 다이아메트럴 피치 (Diametral Pitch, DP = z / d_inch): 인치당 잇수 (미국 AGMA). 환산식: m = 25.4 / DP\n' +
      '• 원주 피치 (Circular Pitch, p = π · m): 기준원 상에서 인접한 두 이의 대응점 간 원호 거리.\n\n' +
      '2. 표준 원통 평기어 각부 치수 공식 (ISO 21771-1 기준, h_a* = 1.0, c* = 0.25, x = 0)\n' +
      '• 기준원 지름 (Reference Diameter): d = m · z\n' +
      '• 기초원 지름 (Base Diameter): d_b = d · cos α\n' +
      '• 이끝원 지름 (Tip Diameter): d_a = d + 2 · h_a = d + 2m(1 + x)\n' +
      '• 이뿌리원 지름 (Root Diameter): d_f = d - 2 · h_f = d - 2m(1.25 - x)\n' +
      '• 이끝높이 (Addendum): h_a = m(h_a* + x) ≈ 1.0 · m\n' +
      '• 이뿌리높이 (Dedendum): h_f = m(h_a* + c* - x) ≈ 1.25 · m\n' +
      '• 전치높이 (Whole Depth): h = h_a + h_f = 2.25 · m (표준 치형)\n' +
      '• 틈새 (Bottom Clearance): c = h_f - h_a = 0.25 · m\n' +
      '• 표준 중심거리 (Center Distance): a = m(z1 + z2) / 2 (외접), a = m(z2 - z1) / 2 (내접)\n' +
      '• 기준 원주 이두께 (Tooth Thickness): s = π · m / 2 + 2 · x · m · tan α\n\n' +
      '3. ISO 54 권장 표준 모듈 (제1계열 우선 사용)\n' +
      '• 제1계열: 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20 mm (공구 보유·비용 절감 유리).',
    htmlPages: [
      makeSlidePage(
        'basic-terminology-p1',
        '기어 각부 치수 공식 및 모듈·DP 환산표',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 핵심 용어 · 각부 치수 계산식 (ISO 21771-1:2024 표준)</h2>
  <div style="display:grid;grid-template-columns:1.25fr 0.75fr;gap:14px;font-size:11.5px;line-height:1.5;">
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr style="background:#1e293b;color:#ffffff;">
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;">치수 명칭 (영문)</th>
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">기호</th>
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;">표준 계산식 (평기어)</th>
        </tr>
      </thead>
      <tbody>
        <tr><td style="padding:4px 7px;border:1px solid #cbd5e1;">기준원 지름 (Reference Dia.)</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>d</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">m · z (헬리컬: m_n · z / cosβ)</td></tr>
        <tr style="background:#f8fafc;"><td style="padding:4px 7px;border:1px solid #cbd5e1;">기초원 지름 (Base Dia.)</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>d_b</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">d · cos α_t (인볼루트 생성 기준원)</td></tr>
        <tr><td style="padding:4px 7px;border:1px solid #cbd5e1;">이끝원 지름 (Tip Dia.)</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>d_a</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">d + 2m(h_a* + x) ≈ d + 2m</td></tr>
        <tr style="background:#f8fafc;"><td style="padding:4px 7px;border:1px solid #cbd5e1;">이뿌리원 지름 (Root Dia.)</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>d_f</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">d - 2m(h_a* + c* - x) ≈ d - 2.5m</td></tr>
        <tr><td style="padding:4px 7px;border:1px solid #cbd5e1;">이끝 / 이뿌리 높이</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>h_a / h_f</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">1.0m / 1.25m (전치높이 h = 2.25m)</td></tr>
        <tr style="background:#f8fafc;"><td style="padding:4px 7px;border:1px solid #cbd5e1;">원주 피치 / 기초 피치</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>p / p_b</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">p = π·m,  p_b = π·m·cos α</td></tr>
        <tr><td style="padding:4px 7px;border:1px solid #cbd5e1;">표준 중심거리 (외접/내접)</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>a</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">m(z1 + z2)/2  /  m(z2 - z1)/2</td></tr>
      </tbody>
    </table>
    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px;">
        <h3 style="margin:0 0 5px 0;font-size:13px;color:#1d4ed8;">단위계 환산 (m ↔ DP ↔ CP)</h3>
        <ul style="margin:0;padding-left:15px;">
          <li><strong>m = 25.4 / DP</strong> (예: DP 10 → m 2.54)</li>
          <li><strong>CP = π · m</strong> (원주 피치)</li>
          <li><strong>ISO 54 제1계열</strong>: 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10</li>
        </ul>
      </div>
      <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:10px;">
        <h3 style="margin:0 0 5px 0;font-size:13px;color:#92400e;">압력각 (α) 선정 기준</h3>
        <ul style="margin:0;padding-left:15px;">
          <li><strong>20° (표준)</strong>: 강도·물림률·공구 호환성 최적</li>
          <li><strong>25° (고하중)</strong>: 굽힘강도↑·언더컷 감소 (베어링 하중↑)</li>
          <li><strong>14.5°~17.5° (저소음)</strong>: 물림률↑·EV NVH 유리</li>
        </ul>
      </div>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 2. 인볼루트 치형 이론 및 기하 설계 =====================
  {
    id: 'basic-involute-law',
    groupName: '2. 인볼루트 치형 이론 및 기하 설계',
    title: '기어 물림의 기본 법칙, 인볼루트 곡선 원리 및 언더컷(Undercut)',
    content:
      '1. 기어 물림의 기본 법칙 (Fundamental Law of Gearing)\n' +
      '• 두 기어가 일정한 각속도비(ω1 / ω2 = 일정)로 회전하려면, 임의의 접촉점에서 그은 공통 법선(Common Normal)이 항상 두 축 중심선 위의 고정된 한 점인 피치점(Pitch Point, P)을 통과해야 합니다.\n\n' +
      '2. 인볼루트(Involute) 곡선이 표준 치형인 4가지 이유\n' +
      '• 중심거리 오차 불감성: 조립·열팽창으로 중심거리가 미세하게 변해도 기초원 지름(d_b)은 불변이므로 각속도비가 항상 일정하게 유지됨(작용 압력각 α_w만 변화).\n' +
      '• 직선 작용선 (Line of Action): 접촉점이 두 기초원의 공통 내접선 위를 직선 이동하여 하중 방향이 일정함.\n' +
      '• 제작 용이성: 기준 랙(Basic Rack) 치형이 직선이므로 호브·연삭 숫돌 제작 및 정밀 검증이 쉬움.\n' +
      '• 호환성: 모듈과 압력각이 같으면 잇수가 다른 어떤 기어와도 공액 맞물림 가능.\n\n' +
      '3. 인볼루트 함수 (Involute Function)와 언더컷 (Undercutting)\n' +
      '• 인볼루트 함수: inv α = tan α - α [rad] (전위 중심거리·오버핀 치수 계산의 핵심 함수)\n' +
      '• 언더컷 발생 원리: 잇수가 적으면 창성 공구(랙)의 이끝이 기초원 안쪽 간섭점을 넘어 이뿌리를 파먹는 현상 → 치뿌리 굽힘강도 급감 및 유효 치형 단축.\n' +
      '• 이론적 최소 잇수: z_min = 2 · h_a* / sin²α → α=20°, h_a*=1.0 일 때 z_min = 17.1 (실용 14~17매 미만 시 양(+)전위 필수).',
    htmlPages: [
      makeSlidePage(
        'basic-involute-law-p1',
        '인볼루트 곡선 원리 및 언더컷 한계 잇수',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 물림의 법칙 · 인볼루트 곡선의 공학적 장점 · 언더컷(Undercut)</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.58;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">인볼루트 치형이 산업 표준인 4대 이유</h3>
      <ol style="margin:0;padding-left:18px;">
        <li><strong>중심거리 오차 허용</strong>: 조립 공차·열팽창으로 중심거리가 변해도 각속도비(ω1/ω2)가 100% 일정 유지</li>
        <li><strong>직선 작용선</strong>: 하중 작용 방향이 일정하여 베어링 반력 변동·진동 최소화</li>
        <li><strong>직선 기준 랙</strong>: 호브·숫돌 공구 날이 직선이라 초정밀 제작·재연마 용이</li>
        <li><strong>완전 호환성</strong>: 동일 모듈·압력각이면 잇수와 무관하게 상호 공액 물림</li>
      </ol>
      <p style="margin:8px 0 0 0;padding:6px 8px;background:#ffffff;border-radius:6px;font-size:11.5px;"><strong>인볼루트 함수</strong>: inv α = tan α - α (rad) · cos α_w = (a / a_w) · cos α</p>
    </div>
    <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#be123c;">언더컷 (Undercutting) 원인과 방지 대책</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>발생 원인</strong>: 공구 이끝선이 간섭점(기초원 접점)을 통과하여 치뿌리 살을 절삭 손실</li>
        <li><strong>피해</strong>: 치뿌리 굽힘강도 급락 + 유효 인볼루트 구간 축소(물림률 저하)</li>
        <li><strong>최소 한계 잇수</strong>: z_min = 2·h_a* / sin²α
          <br/>· α = 20° → <strong>17.1매</strong> (실용 14매 이하 위험)
          <br/>· α = 25° → <strong>11.2매</strong> / α = 14.5° → <strong>31.9매</strong></li>
        <li><strong>방지 대책</strong>: <strong>양(+)전위(x ≥ (17 - z)/17)</strong> 적용, 압력각 상향, 저치(Stub tooth) 또는 잇수 증가</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-profile-shift',
    groupName: '2. 인볼루트 치형 이론 및 기하 설계',
    title: '전위 기어 설계 원리 (Profile Shift — 양전위·음전위·한계 조건)',
    content:
      '1. 전위(Profile Shift / Addendum Modification)의 정의\n' +
      '• 기준 랙 공구를 표준 위치에서 기어 중심으로부터 반경 방향으로 x·m 만큼 이동(+: 바깥쪽, -: 안쪽)시켜 창성하는 설계 기법입니다.\n\n' +
      '2. 전위 설계의 4대 목적\n' +
      '• 소잇수 피니언의 언더컷 방지: x_min = (z_min - z) / z_min (α=20° 기준 (17 - z)/17)\n' +
      '• 임의 중심거리(a_w) 맞춤: 모듈·잇수 변경 없이 전위합(x1 + x2)으로 정해진 하우징 중심거리 구현\n' +
      '• 피니언·기어 굽힘강도 균등화: 잇수가 적은 피니언에 양(+)전위를 주어 치뿌리 두께 증대\n' +
      '• 비끄러짐률(Specific Sliding) 균등화: 맞물림 시 피니언과 기어 치면의 마모·스커핑 수명 균형 확보\n\n' +
      '3. 전위 방식 및 설계 주의사항 (한계 조건)\n' +
      '• S0 전위 (x1 + x2 = 0): 중심거리 불변, 피니언(+x) 보강 + 기어(-x) 상쇄 (단, 기어 언더컷 주의)\n' +
      '• S 전위 (x1 + x2 ≠ 0): 중심거리 변화(a_w ≠ a), 작용 압력각 α_w 변화: inv α_w = inv α + 2·tan α·(x1+x2)/(z1+z2)\n' +
      '• 과전위 주의 (Tip Pointing): 양전위가 과도하면 이끝 폭(s_a)이 뾰족해져 열처리 시 과침탄·치끝 파손 유발 → 권장 이끝 두께 s_a ≥ 0.25~0.40 · m_n (침탄 기어는 ≥ 0.4 · m_n 권장)\n' +
      '• 물림률 저하: x1 + x2 > 0 일수록 작용 압력각 α_w가 커져 정면 물림률 ε_α가 소폭 감소하므로 최소 1.2 이상 확보 확인 필수.',
    htmlPages: [
      makeSlidePage(
        'basic-profile-shift-p1',
        '전위 기어 설계 원리 및 양·음전위 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">전위 기어 (Profile Shift) 설계 원리 · 효과 및 설계 한계</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:10px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:22%;">비교 항목</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:39%;">양(+)전위 (x &gt; 0, 공구 외측 이동)</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:39%;">음(-)전위 (x &lt; 0, 공구 내측 이동)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>치형 형상 변화</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">치뿌리 두꺼워짐 · 이끝 좁아짐 · 곡률반경 증가</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">치뿌리 얇아짐 · 이끝 넓어짐 · 곡률반경 감소</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>강도 및 언더컷</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>굽힘강도↑ · 면압강도↑ · 언더컷 방지</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">굽힘/면압강도↓ · 소잇수 시 언더컷 위험 증가</td>
      </tr>
      <tr>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>물림률 및 중심거리</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">전위합(+) 시 중심거리 증가 · 물림률(ε_α) 소폭 감소</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">중심거리 축소(S0 전위 상대 기어 등에 제한적 사용)</td>
      </tr>
    </tbody>
  </table>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:11.5px;line-height:1.55;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px;">
      <strong>핵심 계산식 (ISO 21771)</strong><br/>
      • inv α_w = inv α_t + 2·tan α_n·(x1 + x2)/(z1 + z2)<br/>
      • 작용 중심거리: a_w = a · (cos α_t / cos α_w)<br/>
      • 치높이 절삭 보정(이끝원 단축): Δy = (x1 + x2) - (a_w - a)/m_n
    </div>
    <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:10px;">
      <strong>실무 설계 한계 체크</strong><br/>
      • <strong>언더컷 방지</strong>: x ≥ (17 - z) / 17 (표준 20° 평기어)<br/>
      • <strong>이끝 두께 한계 (Tip Pointing)</strong>: 일반강 s_a ≥ 0.25·m_n, <strong>침탄강 s_a ≥ 0.40·m_n</strong> (과침탄 치끝 취성파괴 방지)
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-contact-ratio-backlash',
    groupName: '2. 인볼루트 치형 이론 및 기하 설계',
    title: '물림률(Contact Ratio) · 비끄러짐률 및 백래시(Backlash) 설계',
    content:
      '1. 물림률 (Contact Ratio, ε)\n' +
      '• 정의: 기어가 회전할 때 동시에 맞물려 하중을 분담하는 평균 치쌍 수. 연속 회전을 위해 이론상 ε > 1.0 필수.\n' +
      '• 정면 물림률 (ε_α): 작용선 유효 길이 / 기초 피치(p_bt). 일반 동력전달 ≥ 1.2, 정숙·고부하 ≥ 1.4~1.6, 고치형(High Contact Ratio, HCR) ≥ 2.0.\n' +
      '• 잇줄 물림률 (ε_β — 헬리컬): ε_β = (b · sin β) / (π · m_n). ε_β ≥ 1.0 또는 정수(1.0, 2.0)에 근접시키면 강성 변동이 최소화되어 EV 소음 저감에 탁월.\n' +
      '• 총 물림률 (ε_γ = ε_α + ε_β): 헬리컬 기어에서 2.5~4.0 이상 확보 가능.\n\n' +
      '2. 비끄러짐률 (Specific Sliding)\n' +
      '• 피치점(P)에서는 순수 구름 접촉(미끄럼 0)이며, 치끝과 치뿌리로 갈수록 미끄럼 속도가 커짐. 피니언·기어 치뿌리 최대 비끄러짐률을 균등하게 맞추도록 전위 배분.\n\n' +
      '3. 백래시 (Backlash, j)의 목적과 종류\n' +
      '• 목적: ① 윤활유막 공간 확보 ② 온도 상승에 의한 열팽창 흡수 ③ 가공·조립(중심거리·흔들림) 공차 흡수로 치면 물림(Jamming) 방지.\n' +
      '• 관계식: 법선 백래시 j_n = j_t · cos α_n · cos β, 중심거리 변화 Δa에 의한 백래시 변화 Δj_t = 2 · Δa · tan α_w.\n' +
      '• 권장 원주 백래시 (m 1.5~3.0): 정밀 서보 0.02~0.06 mm, 일반 동력 0.06~0.14 mm.\n' +
      '• 제로 백래시 구현: 스플릿 시저 기어(Spring-loaded Split Gear), 편심 부시 중심거리 조정, 테이퍼 랙.',
    htmlPages: [
      makeSlidePage(
        'basic-contact-ratio-backlash-p1',
        '물림률 및 백래시 설계 기준',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">물림률 (Contact Ratio) · 비끄러짐 · 백래시 (Backlash) 설계 가이드</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.58;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">물림률 (Contact Ratio) 설계 목표</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>정면 물림률 (ε_α)</strong>: 최소 1.2 이상, 저소음 1.4~1.7, HCR 치형 ≥ 2.0</li>
        <li><strong>잇줄 물림률 (ε_β)</strong>: (b · sin β) / (π · m_n) → <strong>정수(1.0, 2.0)</strong> 근접 시 맞물림 강성 변동 극소화</li>
        <li><strong>총 물림률 (ε_γ)</strong>: ε_α + ε_β (높을수록 하중 분산↑·진동↓)</li>
        <li><strong>비끄러짐률</strong>: 피치점(P)에서 미끄럼 0, 치끝/치뿌리 최대 → 전위 계수 배분으로 스커핑·마모 균형화</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#166534;">백래시 (Backlash) 역할 및 관리</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>3대 필수 이유</strong>: 윤활유막 공간 · 열팽창 보상 · 가공/조립 오차 흡수</li>
        <li><strong>종류 변환</strong>: j_n = j_t · cos α_n · cos β (법선 ↔ 원주)</li>
        <li><strong>중심거리 민감도</strong>: Δj_t = 2 · Δa · tan α_w (α=20° 시 Δa의 0.728배)</li>
        <li><strong>권장 범위 (m 1.5~3.0)</strong>: 정밀 감속기 0.04~0.10 mm / 일반 산업 0.08~0.18 mm</li>
        <li><strong>백래시 저감</strong>: 시저(Split) 기어, 편심 축 조정, 정밀 이두께 선별 조립</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 3. 주요 기어 형식별 설계 특징 =====================
  {
    id: 'basic-helical-internal',
    groupName: '3. 주요 기어 형식별 설계 특징 (헬리컬 · 베벨 · 웜 · 유성)',
    title: '헬리컬 기어(Helical) 및 내치 기어(Internal) 설계 핵심',
    content:
      '1. 헬리컬 기어 (Helical Gear) 치형 관계식\n' +
      '• 치직각(Normal, n) vs 축직각(Transverse, t) 시스템 (호브 공구 표준은 치직각 m_n, α_n 기준):\n' +
      '  - m_t = m_n / cos β\n' +
      '  - tan α_t = tan α_n / cos β\n' +
      '  - 기준원 지름: d = m_t · z = (m_n · z) / cos β\n' +
      '• 상당 평기어 잇수 (Virtual Number of Teeth): z_v = z / cos³β → 헬리컬은 언더컷 한계 잇수가 평기어보다 작아짐(z_min = 17·cos³β).\n' +
      '• 비틀림각(β) 선정: 보통 8°~25° (β가 클수록 정숙성↑·ε_β↑이지만 축방향 추력 F_a = F_t·tanβ 급증 → 베어링 검토 필수).\n' +
      '• 맞물림 조건: 외접은 반대 방향(우-좌), 내접은 동일 방향(우-우 또는 좌-좌) 비틀림각.\n\n' +
      '2. 내치 기어 (Internal Gear) 설계 시 3대 간섭 주의\n' +
      '• 인볼루트 간섭: 외치 피니언 이뿌리와 내치 이끝의 간섭 → 내치 이끝원 확대 또는 양전위.\n' +
      '• 트로코이드(Trochoid) 간섭: 피니언과 내치 잇수 차(z2 - z1)가 너무 작을 때 이끝끼리 겹치는 간섭.\n' +
      '• 트리밍(Trimming) 간섭: 조립 시 반경 방향 삽입 또는 셰이핑 가공 시 공구와 내치 이끝이 간섭 → 일반적으로 z2 - z1 ≥ 8~12 이상 확보 (셰이퍼 커터 잇수는 내치 잇수 대비 최소 10~15매 이상 작게 선정).',
    htmlPages: [
      makeSlidePage(
        'basic-helical-internal-p1',
        '헬리컬 기어 및 내치 기어 설계 포인트',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">헬리컬 기어 치직각·축직각 관계 및 내치 기어 간섭 방지</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.58;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">헬리컬 기어 핵심 공식 (Normal vs Transverse)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>축직각 모듈</strong>: m_t = m_n / cos β</li>
        <li><strong>축직각 압력각</strong>: tan α_t = tan α_n / cos β</li>
        <li><strong>상당 잇수</strong>: z_v = z / cos³β (언더컷 감소·강도 유리)</li>
        <li><strong>축방향 추력</strong>: F_a = F_t · tan β (β = 15°~25° 일반적)</li>
        <li><strong>맞물림 비틀림 방향</strong>: 외접 = 반대(LH↔RH) / <strong>내접 = 동일(RH↔RH)</strong></li>
      </ul>
    </div>
    <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#be123c;">내치 기어 (Internal) 특징 및 3대 간섭 체크</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>장점</strong>: 오목-볼록 접촉으로 헤르츠 면압강도 우수, 소형화, 동일 회전 방향</li>
        <li><strong>① 인볼루트 간섭</strong>: 내치 이끝이 피니언 기초원 침범 → 내치 이끝 단축</li>
        <li><strong>② 트로코이드 간섭</strong>: 잇수차(z2 - z1) 부족 시 이끝 중첩 → <strong>z2 - z1 ≥ 10</strong> 권장</li>
        <li><strong>③ 트리밍 간섭</strong>: 셰이핑 공구 잇수 과다 시 발생 → 공구 잇수 여유 확보</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-bevel-hypoid-worm',
    groupName: '3. 주요 기어 형식별 설계 특징 (헬리컬 · 베벨 · 웜 · 유성)',
    title: '베벨 · 하이포이드 · 웜 기어 기초 설계 원리',
    content:
      '1. 베벨 기어 (Bevel Gear — ISO 23509)\n' +
      '• 원추각 관계 (축각 Σ = 90°): tan δ1 = z1 / z2, δ2 = 90° - δ1.\n' +
      '• 트레드골드 근사 (Tredgold Approximation): 배면원추(Back Cone)를 평면 전개한 상당 평기어 잇수 z_v = z / cos δ 로 치형·강도를 근사 이해.\n' +
      '• 치폭 제한: 외단(Heel)에서 내단(Toe)으로 갈수록 이가 작아지므로 치폭 b ≤ R_e / 3 또는 b ≤ 10·m_e 권장.\n' +
      '• 스파이럴 베벨 (β_m ≈ 35°): 연속 물림으로 고속·저소음·고강도. 단, 회전 방향과 비틀림 방향에 따라 축방향 추력이 바깥(+) 또는 안쪽(-)으로 바뀌므로 베어링 예압·간극 관리가 매우 중요.\n\n' +
      '2. 하이포이드 기어 (Hypoid Gear)\n' +
      '• 피니언 축을 기어 중심에서 오프셋(E)시켜 피니언 비틀림각(≈45°~50°)이 링기어(≈25°~35°)보다 커짐 → 피니언 외경 20~30% 확대 가능(강성·토크 대폭 향상), 차량 바닥고 저감.\n' +
      '• 잇줄 방향 미끄럼이 크므로 API GL-5 극압(EP) 윤활유 필수.\n\n' +
      '3. 웜과 웜휠 (Worm Gear — ISO 14521)\n' +
      '• 감속비 i = z2 / z1 (z1: 웜 줄수 1~4, z2: 웜휠 잇수). 리드각 tan γ = (z1 · m_x) / d1.\n' +
      '• 자립성 (Self-locking): 정적 마찰각 ρ > 리드각 γ (보통 γ < 4°~5°)일 때 웜휠에서 웜으로 역구동 불가 (단, 진동 환경에서는 별도 브레이크 필수).\n' +
      '• 효율 η ≈ tan γ / tan(γ + ρ): 리드각이 클수록 효율 상승(1줄 45~65%, 2~4줄 75~88%). 미끄럼 마모·발열 방지를 위해 강(침탄) 웜 + 청동(CuSn12) 웜휠 조합 표준.',
    htmlPages: [
      makeSlidePage(
        'basic-bevel-hypoid-worm-p1',
        '베벨 · 하이포이드 · 웜 기어 기초 설계 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">교차축 · 엇갈린축 기어 (베벨 · 하이포이드 · 웜) 핵심 설계 원리</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;font-size:11.5px;line-height:1.56;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#1d4ed8;">베벨 기어 (Bevel)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>원추각(Σ=90°)</strong>: tan δ1 = z1 / z2</li>
        <li><strong>트레드골드 근사</strong>: z_v = z / cos δ</li>
        <li><strong>치폭 제한</strong>: b ≤ R_e / 3 (내단 치얇아짐 방지)</li>
        <li><strong>조립 핵심</strong>: 취부거리(Mounting Distance) 심(Shim) 조정으로 치당(Tooth Bearing) 중앙 배치</li>
      </ul>
    </div>
    <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#92400e;">하이포이드 (Hypoid)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>축 오프셋(E)</strong>: 피니언 비틀림각(≈45~50°) &gt; 링기어(≈25~35°)</li>
        <li><strong>장점</strong>: 피니언 직경·강도 대폭 증대, 초저소음, 축 통과 배치 가능</li>
        <li><strong>주의</strong>: 잇줄 미끄럼 크므로 <strong>GL-5 극압(EP)</strong> 오일 및 정밀 래핑/연삭 필수</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#166534;">웜 기어 (Worm)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>감속비</strong>: i = z2 / z1 (1단 10~100:1)</li>
        <li><strong>리드각</strong>: tan γ = z1·m_x / d1</li>
        <li><strong>자립성</strong>: γ &lt; 마찰각 ρ (≈4~5°) 시 역전 방지 (진동 시 브레이크 병행)</li>
        <li><strong>소재 조합</strong>: 경화강 웜 + 인청동(CuSn12) 웜휠 (발열·소착 방지)</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-planetary-trains',
    groupName: '3. 주요 기어 형식별 설계 특징 (헬리컬 · 베벨 · 웜 · 유성)',
    title: '유성 기어열(Planetary Gear Train) 감속비 및 설계 3대 조건',
    content:
      '1. 유성 기어열 구성 및 장점\n' +
      '• 4대 요소: 선 기어(Sun, z_s), 유성 기어(Planet, z_p, N개), 캐리어(Carrier, C), 링 기어(Ring/Annulus, z_r).\n' +
      '• 장점: N개의 유성 기어가 토크를 동시 분담 → 동급 평행축 대비 부피·중량 1/3~1/2 수준, 입출력 동축 배치, 반경 하중 상호 상쇄.\n\n' +
      '2. 윌리스 방정식 (Willis Equation) 및 대표 운전 모드\n' +
      '• 기본식: (n_s - n_c) / (n_r - n_c) = - z_r / z_s  (α = z_r / z_s 로 정의 시)\n' +
      '• ① 링 고정(n_r=0), 선 입력 → 캐리어 출력 (가장 보편적 감속): 감속비 i = 1 + (z_r / z_s) (보통 3~10:1, 동방향)\n' +
      '• ② 선 고정(n_s=0), 링 입력 → 캐리어 출력: i = 1 + (z_s / z_r) (1.1~1.5:1 저감속)\n' +
      '• ③ 캐리어 고정(n_c=0), 선 입력 → 링 출력 (스타형): i = - (z_r / z_s) (역방향)\n\n' +
      '3. 유성 기어 설계 3대 필수 기하 조건 (N = 유성 기어 개수)\n' +
      '• ① 동심 조건 (Coaxiality): z_s + 2 · z_p = z_r (표준 중심거리 기준; 전위 적용 시 a_sp = a_pr)\n' +
      '• ② 조립 조건 (Assembly — 등간격 배치): (z_s + z_r) / N = 정수 (정수가 아니면 유성기어 조립 불가; 위상차 설계 시 별도 계산)\n' +
      '• ③ 인접 조건 (Adjacency — 유성 간 충돌 방지): d_ap < 2 · a_sp · sin(180° / N) (보통 z_p + 2 < (z_s + z_p) · sin(180° / N)).\n\n' +
      '4. 하중 분배 (Load Sharing, K_γ)\n' +
      '• 캐리어 핀 위치 오차로 특정 유성기어에 하중이 편중될 수 있으므로, 선 기어 또는 링 기어를 플로팅(Floating) 지지하여 3개 유성기어의 하중을 균등화(K_γ ≈ 1.0~1.1)합니다.',
    htmlPages: [
      makeSlidePage(
        'basic-planetary-trains-p1',
        '유성 기어열 감속비표 및 설계 3대 기하 조건',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">유성 기어열 (Planetary Gear Train) 감속비 및 설계 3대 필수 조건</h2>
  <div style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:14px;font-size:11.5px;line-height:1.55;">
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr style="background:#1e293b;color:#ffffff;">
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">고정</th>
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">입력</th>
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">출력</th>
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">감속비 (i)</th>
          <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;">특징</th>
        </tr>
      </thead>
      <tbody>
        <tr style="background:#eff6ff;">
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>링 (R)</strong></td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">선 (S)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">캐리어 (C)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>1 + z_r/z_s</strong></td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;">표준 감속 (3~10:1, 동방향)</td>
        </tr>
        <tr>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">선 (S)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">링 (R)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">캐리어 (C)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 + z_s/z_r</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;">소감속 (1.1~1.5:1, 동방향)</td>
        </tr>
        <tr style="background:#f8fafc;">
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">캐리어 (C)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">선 (S)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">링 (R)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">- z_r / z_s</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;">스타형 감속 (역방향 회전)</td>
        </tr>
        <tr>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">링 (R)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">캐리어 (C)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">선 (S)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1 / (1 + z_r/z_s)</td>
          <td style="padding:5px 7px;border:1px solid #cbd5e1;">증속 (풍력 발전기 증속기)</td>
        </tr>
      </tbody>
    </table>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#166534;">유성 기어 3대 필수 설계 조건 (유성 N개)</h3>
      <ol style="margin:0;padding-left:16px;">
        <li><strong>동심 조건</strong>: z_s + 2·z_p = z_r (전위 시 a_sp = a_pr)</li>
        <li><strong>조립 조건</strong>: <strong>(z_s + z_r) / N = 정수</strong> (등각 배치 가능 조건)</li>
        <li><strong>인접 조건</strong>: d_ap &lt; 2·a_sp·sin(180°/N) (유성끼리 간섭 방지)</li>
      </ol>
      <p style="margin:8px 0 0 0;font-size:11px;color:#14532d;"><strong>하중 분배 팁</strong>: 선 기어 플로팅(Floating) 구조 적용 시 3유성 기준 K_γ ≈ 1.05 수준 균등 분배 달성.</p>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 4. 하중 해석 · 강도 계산 및 소재 선정 =====================
  {
    id: 'basic-forces-efficiency',
    groupName: '4. 하중 해석 · 강도 계산 및 소재 선정',
    title: '기어 치면 작용력(접선·반경·축 하중)과 전달 손실 · 효율 해석',
    content:
      '1. 원통 기어(평기어 · 헬리컬 기어) 3분력 공식\n' +
      '• 접선 하중 (Tangential Force, 동력 전달 유효 하중): F_t = 2000 · T [N·m] / d [mm]\n' +
      '• 반경 하중 (Radial Force, 두 축을 밀어내는 분리력): F_r = F_t · tan α_t  (평기어: F_t · tan α, 헬리컬: F_t · tan α_n / cos β)\n' +
      '• 축방향 하중 (Axial / Thrust Force, 헬리컬 전용): F_a = F_t · tan β  (평기어 = 0)\n' +
      '• 법선 하중 (치면 수직 합력): F_n = F_t / (cos α_n · cos β)\n\n' +
      '2. 스트레이트 베벨 기어 3분력 (평균 피치원 지름 d_m 기준)\n' +
      '• F_t = 2000 · T / d_m\n' +
      '• 반경 하중: F_r = F_t · tan α · cos δ\n' +
      '• 축방향 하중: F_a = F_t · tan α · sin δ (항상 원추 꼭짓점에서 바깥쪽으로 밀어냄)\n\n' +
      '3. 기어박스 동력 손실의 4대 원인과 효율 개선\n' +
      '• 부하 의존 손실: ① 기어 맞물림 미끄럼 손실 (P_VZ) ② 베어링 부하 마찰 손실 (P_VL)\n' +
      '• 무부하 손실 (고속 EV에서 지배적): ③ 윤활유 교반/스퀴즈 손실 (P_VZ0 — 오일 레벨 과다 시 급증) ④ 오일 씰·베어링 점성 손실\n' +
      '• 효율 향상 대책: 소모듈·고정밀 저조도 치면(호닝/슈퍼피니싱), 저점도 합성유(PAO/EV 전용유), 최적 오일 유면 및 분사 윤활.',
    htmlPages: [
      makeSlidePage(
        'basic-forces-efficiency-p1',
        '기어 형식별 3분력 공식 및 손실 분석',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 작용력 (3분력: F_t · F_r · F_a) 및 동력 손실 분석</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:10px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">기어 형식</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">접선 하중 (F_t)</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">반경 하중 (F_r)</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">축방향 하중 (F_a)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>평기어 (Spur)</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">2000·T / d</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">F_t · tan α</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>0</strong> (추력 없음)</td>
      </tr>
      <tr style="background:#eff6ff;">
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>헬리컬 (Helical)</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">2000·T / d</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">F_t · tan α_n / cos β</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>F_t · tan β</strong> (구동·비틀림 방향 주의)</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>스트레이트 베벨</strong></td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">2000·T / d_m</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">F_t · tan α · cos δ</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;">F_t · tan α · sin δ</td>
      </tr>
    </tbody>
  </table>
  <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;font-size:11.5px;line-height:1.58;">
    <strong>기어박스 효율 및 손실 관리 (ISO/TR 14179)</strong>: 총 손실 = <strong>맞물림 손실(부하 비례)</strong> + <strong>교반 손실(주속³ 비례)</strong> + 베어링·씰 손실. 고속 감속기(v &gt; 15 m/s)에서는 오일 침지 깊이를 줄이거나 강제 분사 윤활로 전환해야 교반 발열을 급감시킬 수 있습니다.
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-strength-iso6336',
    groupName: '4. 하중 해석 · 강도 계산 및 소재 선정',
    title: '기어 강도 설계 기초 — 굽힘(σ_F) · 면압(σ_H) 및 대표 기어 소재',
    content:
      '1. 기어 강도 평가의 2대 축 (ISO 6336 / AGMA 2101)\n' +
      '• ① 치뿌리 굽힘 강도 (Root Bending Stress, σ_F ≤ σ_FP): 이가 외팔보처럼 휘어 치뿌리 인장측 필렛에서 피로 파손되는 것을 방지.\n' +
      '  - 핵심 변수: 모듈(m)이 클수록 굽힘응력 급감(σ_F ∝ 1 / (b · m)), 치뿌리 필렛 반경 확대·양전위·쇼트피닝이 매우 효과적.\n' +
      '• ② 치면 접촉(면압) 강도 (Contact Stress, σ_H ≤ σ_HP): 두 곡면의 헤르츠 접촉 압력에 의한 피팅(Pitting) 피로 방지.\n' +
      '  - 핵심 변수: 중심거리(a)와 치폭(b)이 지배적(σ_H ∝ √(F_t / (b · d1))), 모듈 변경보다 표면 경도(58~62 HRC)·표면조도·윤활유 점도가 핵심.\n\n' +
      '2. 4대 핵심 하중 계수 (K-Factors)\n' +
      '• K_A (사용 계수): 원동기·피동기 충격 하중 반영 (모터 균일 1.0 ~ 중충격 1.75+)\n' +
      '• K_v (동하중 계수): 회전 속도(주속)와 기어 정밀도(ISO 등급)에 따른 내부 동적 증폭\n' +
      '• K_Hβ / K_Fβ (치폭 방향 하중분포 계수): 축 처짐·하우징 변형에 의한 편하중 (치선 수정으로 최소화)\n' +
      '• K_Hα / K_Fα (치면 방향 하중분포 계수): 피치·치형 오차에 의한 다치 쌍 하중 불균등\n\n' +
      '3. 권장 안전율 및 대표 기어 소재\n' +
      '• 일반 안전율 기준: 면압 안전율 S_H ≥ 1.1~1.3, 굽힘 안전율 S_F ≥ 1.4~1.8 (파손 치명도가 크므로 S_F를 S_H보다 높게 설정).\n' +
      '• 대표 소재: 침탄강(SCM420H, SNCM420H, 18CrNiMo7-6 — 58~62 HRC, 최고 강도), 조질강(S45C, SCM440 — 28~35 HRC, 고주파/저원가), 질화강(SACM645, 31CrMoV9 — 무연삭 저변형), 주철/청동/엔지니어링 플라스틱(POM, PA66, PEEK).',
    htmlPages: [
      makeSlidePage(
        'basic-strength-iso6336-p1',
        'ISO 6336 굽힘·면압 강도 및 대표 소재 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 강도 설계 기초 (ISO 6336 / AGMA 2101) 및 소재 선정</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:11.5px;line-height:1.55;margin-bottom:10px;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#1d4ed8;">치뿌리 굽힘 강도 (σ_F · ISO 6336-3)</h3>
      <p style="margin:0 0 5px 0;"><strong>σ_F = (F_t / (b·m_n)) · Y_F·Y_S·Y_β·Y_B·Y_DT · K_A·K_v·K_Fβ·K_Fα</strong></p>
      <ul style="margin:0;padding-left:15px;">
        <li>치명적 치절손 방지 → 안전율 <strong>S_F ≥ 1.4~1.8</strong> 권장</li>
        <li>개선 레버: <strong>모듈(m) 증대</strong>, 치뿌리 필렛 R 확대, 양(+)전위, 쇼트피닝</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#166534;">치면 면압 강도 (σ_H · ISO 6336-2)</h3>
      <p style="margin:0 0 5px 0;"><strong>σ_H = Z_H·Z_E·Z_ε·Z_β · √((F_t/(b·d1))·((u+1)/u)·K_A·K_v·K_Hβ·K_Hα)</strong></p>
      <ul style="margin:0;padding-left:15px;">
        <li>피팅(Pitting) 피로 방지 → 안전율 <strong>S_H ≥ 1.1~1.3</strong> 권장</li>
        <li>개선 레버: <strong>중심거리·치폭 확대</strong>, 침탄 경화(60 HRC), 치선 수정(K_Hβ↓)</li>
      </ul>
    </div>
  </div>
  <table style="width:100%;border-collapse:collapse;font-size:11px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;">소재군</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;">대표 강종</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">표면 경도</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">허용 면압 σ_Hlim</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;">적용 특성</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background:#eff6ff;"><td style="padding:4px 7px;border:1px solid #cbd5e1;"><strong>침탄 합금강</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">SCM420H · SNCM420H · 18CrNiMo7-6</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">58~62 HRC</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">1,500~1,650 MPa</td><td style="padding:4px 7px;border:1px solid #cbd5e1;">고출력·EV·자동차·항공 표준 (강인한 심부)</td></tr>
      <tr><td style="padding:4px 7px;border:1px solid #cbd5e1;"><strong>질화강</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">SACM645 · 31CrMoV9</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">60~65 HRC</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">1,250~1,450 MPa</td><td style="padding:4px 7px;border:1px solid #cbd5e1;">초저변형 무연삭 정밀 내치·고속축</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:4px 7px;border:1px solid #cbd5e1;"><strong>고주파 / 조질강</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">S45C · SCM440</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">28~56 HRC</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">600~1,300 MPa</td><td style="padding:4px 7px;border:1px solid #cbd5e1;">일반 산업기계·저원가·대형 기어</td></tr>
      <tr><td style="padding:4px 7px;border:1px solid #cbd5e1;"><strong>수지 / 청동</strong></td><td style="padding:4px 7px;border:1px solid #cbd5e1;">POM · PA66 · PEEK / CuSn12</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">-</td><td style="padding:4px 7px;border:1px solid #cbd5e1;text-align:center;">경부하 / 웜휠</td><td style="padding:4px 7px;border:1px solid #cbd5e1;">무급유 경량·저소음 / 청동은 웜휠 표준</td></tr>
    </tbody>
  </table>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 5. 치면 수정(마이크로 지오메트리) · 정밀도 및 NVH =====================
  {
    id: 'basic-microgeometry',
    groupName: '5. 치면 수정(마이크로 지오메트리) · 정밀도 및 NVH 기초',
    title: '치면 수정(Microgeometry) 기초 — 치형 · 치선 수정과 Ease-off',
    content:
      '1. 이론 치형(순수 인볼루트)만으로는 부족한 이유\n' +
      '• 실제 운전 시 부하를 받으면 ① 이의 탄성 굽힘 변형(수~수십 μm) ② 축·베어링·하우징 처짐에 의한 축 어긋남(Misalignment) ③ 열변형이 발생합니다.\n' +
      '• 수정 없는 이론 치형은 진입 시 이끝 충돌(Impact)과 치폭 단부 편하중(Edge Loading)을 일으켜 피팅 파손 및 고주파 와인 소음(Whine)을 유발합니다.\n\n' +
      '2. 치형 방향 수정 (Profile Modification)\n' +
      '• 팁 릴리프 (Tip Relief, C_αa) & 루트 릴리프 (Root Relief, C_αf): 맞물림 진입/이탈 시 탄성 변형량만큼 치끝/치뿌리를 미세 연삭(보통 5~25 μm)하여 충격·전달오차(TE) 급감.\n' +
      '• 치형 크라우닝 (Profile Crowning, C_α): 치형 중앙을 볼록하게 수정.\n' +
      '• 압력각 기울기 수정 (Profile Slope, C_Hα): 치형 경사 보정.\n\n' +
      '3. 치선 방향 수정 (Lead / Helix Modification)\n' +
      '• 치선 크라우닝 (Lead Crowning, C_β): 치폭 중앙을 볼록하게 가공(보통 5~20 μm) → 축 기울어짐이 있어도 치폭 단부 응력 집중 방지.\n' +
      '• 잇줄 경사 수정 (Helix Slope, C_Hβ): 특정 정격 토크에서의 축 처짐 각도만큼 반대 방향으로 미리 기울여 전폭 균일 접촉 구현.\n' +
      '• 단부 릴리프 (End Relief): 치폭 양 끝단만 국부 완화.\n\n' +
      '4. Ease-off 토포그래피 (3D 치면 편차 지도)\n' +
      '• 피니언과 기어의 수정량을 합산해 2차원 치면(치형×치폭) 상의 미소 간극 분포로 표현한 지도로, 부하 접촉 해석(LTCA)을 통해 정격 하중에서 이상적 타원 치당(Contact Pattern)과 최소 전달오차(PPTE)를 최적화합니다.',
    htmlPages: [
      makeSlidePage(
        'basic-microgeometry-p1',
        '치면 수정(Microgeometry) 종류 및 설계 효과',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">치면 수정 (Microgeometry) — 치형 · 치선 수정 및 Ease-off 기초</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.58;margin-bottom:10px;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">치형 방향 수정 (Profile · α)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>팁 / 루트 릴리프 (C_αa, C_αf)</strong>: 부하 시 탄성 처짐량(5~25 μm)만큼 이끝/이뿌리 제거 → 진입 충격·전달오차(TE) 제거</li>
        <li><strong>치형 크라우닝 (C_α)</strong>: 치형 중앙부 접촉 유도, 압력각 오차 흡수</li>
        <li><strong>치형 기울기 (C_Hα)</strong>: 열처리 압력각 변화 및 하중 변형 보정</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#166534;">치선 방향 수정 (Lead / Helix · β)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>치선 크라우닝 (C_β)</strong>: 치폭 중앙 볼록화(5~20 μm) → 축 어긋남 시 <strong>단부 편하중(Edge Loading) 원천 차단</strong></li>
        <li><strong>잇줄 경사 수정 (C_Hβ)</strong>: 정격 토크 하중 시 축·하우징 처짐을 역방향 사전 보정 → K_Hβ ≈ 1.05 달성</li>
        <li><strong>단부 릴리프 (End Relief)</strong>: 치폭 양 끝단 응력 집중 완화</li>
      </ul>
    </div>
  </div>
  <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:10px 12px;font-size:11.5px;line-height:1.55;">
    <strong>설계 실무 핵심 (LTCA &amp; Ease-off)</strong>: 과도한 크라우닝은 유효 치폭을 줄여 오히려 면압(σ_H)을 높입니다. 반드시 <strong>부하 치면 접촉 해석(LTCA)</strong>으로 무부하·중간부하(NVH 지배 구간)·최대토크 3가지 조건에서 접촉 패턴과 Peak-to-Peak 전달오차(PPTE)를 동시에 최적화해야 합니다.
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-accuracy-nvh',
    groupName: '5. 치면 수정(마이크로 지오메트리) · 정밀도 및 NVH 기초',
    title: '기어 정밀도 등급(ISO 1328-1)과 소음·진동(NVH) 저감 기초',
    content:
      '1. ISO 1328-1 기어 정밀도 4대 평가 항목 (숫자가 작을수록 고정밀: 1~11급)\n' +
      '• 치형 오차 (Profile): 총합 F_α = 기울기 f_Hα (압력각 오차) + 형상 f_fα (요철·굴곡)\n' +
      '• 치선 오차 (Helix / Lead): 총합 F_β = 기울기 f_Hβ (비틀림각·편하중 직결) + 형상 f_fβ\n' +
      '• 피치 오차 (Pitch): 단일 피치 f_p (인접 이 간격, 고주파 소음), 누적 피치 F_p (1회전 총오차, 저주파 회전 차수 변동)\n' +
      '• 흔들림 (Runout, F_r): 피치원의 편심 정도 (기어 소음의 사이드밴드 유발)\n' +
      '• 용도별 등급 가이드: ISO 3~4급(항공·마스터), ISO 4~5급(EV 고속 감속기·고정밀 서보), ISO 6~7급(일반 산업 감속기·자동차 변속기), ISO 8~9급(저속·농기계).\n\n' +
      '2. 기어 소음·진동(NVH)의 메커니즘\n' +
      '• 핵심 가진원 — 전달 오차 (Transmission Error, TE): 이상적 회전각 대비 실제 출력축의 미세한 회전각 지연/선행 오차(μm). 기어 와인 소음(Gear Whine)의 1차 원인.\n' +
      '• 치물림 주파수 (GMF / TPF): f_mesh = (z · n) / 60 [Hz] (1차, 2차, 3차 고조파 및 ±축회전주파수 사이드밴드로 나타남).\n' +
      '• 고스트 노이즈 (Ghost Noise): 호빙/연삭 테이블 웜휠 피치 오차 등 공작기계 고유 오차가 치면에 전사되어 비정수 차수에서 발생하는 소음.\n\n' +
      '3. EV·고속 기어 NVH 저감 5대 전략\n' +
      '• 총 물림률 극대화(소모듈·고치형·ε_β 정수화) · 마이크로 지오메트리 최적화(PPTE ≤ 0.5~1.0 μm) · 호닝/연삭 정밀도 ISO 4~5급 확보 · 기어 블랭크/하우징 고유진동수 공진 회피 · 치면 거칠기(Ra ≤ 0.2 μm) 및 파상도(Waviness) 억제.',
    htmlPages: [
      makeSlidePage(
        'basic-accuracy-nvh-p1',
        'ISO 1328-1 정밀도 항목 및 기어 NVH 원리',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 정밀도 (ISO 1328-1) 및 소음·진동 (NVH) 핵심 원리</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:11.8px;line-height:1.58;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">ISO 1328-1 4대 정밀도 항목</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>치형 (F_α)</strong>: 기울기 f_Hα + 형상 f_fα → 전달오차·충격 지배</li>
        <li><strong>치선 (F_β)</strong>: 기울기 f_Hβ + 형상 f_fβ → 편하중·피팅 수명 지배</li>
        <li><strong>피치 (f_p / F_p)</strong>: 단일 피치(고주파) · 누적 피치(저주파 진동)</li>
        <li><strong>흔들림 (F_r)</strong>: 편심량 → GMF 주변 사이드밴드(맥놀이) 유발</li>
      </ul>
      <p style="margin:8px 0 0 0;font-size:11px;color:#475569;"><strong>등급 기준</strong>: EV 고속 <strong>ISO 4~5급</strong> · 산업/변속기 <strong>6~7급</strong> · 저속 <strong>8~9급</strong></p>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">기어 소음(NVH) 메커니즘 및 대책</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>치물림 주파수 (GMF)</strong>: f_mesh = (z · n) / 60 [Hz]</li>
        <li><strong>핵심 가진원</strong>: 전달오차(TE) 변동 → <strong>기어 와인(Whine) 소음</strong></li>
        <li><strong>고스트 노이즈</strong>: 가공기 테이블 주기 오차의 치면 전사</li>
        <li><strong>NVH 저감 4원칙</strong>: ① ε_β 정수화 ② PPTE 최적화(치면 수정) ③ 파워 호닝(사선 조직·파상도 제거) ④ 하우징 공진 회피</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 6. 윤활(트라이볼로지) 및 기어 손상 모드 진단 =====================
  {
    id: 'basic-lubrication',
    groupName: '6. 윤활(트라이볼로지) 및 기어 손상 모드 진단',
    title: '기어 윤활(트라이볼로지) 기초 — EHL 유막 · 점도 선정 · 급유 방식',
    content:
      '1. 기어 치면의 3대 윤활 영역과 EHL\n' +
      '• 탄성유체윤활 (EHL — Elastohydrodynamic Lubrication): 높은 헤르츠 접촉 압력(1~2 GPa) 아래에서 윤활유 점도가 기하급수적으로 상승하고 금속 치면이 미세 탄성 변형하여 0.1~1.0 μm 두께의 유막을 형성하는 현상.\n' +
      '• 비유막두께 (Specific Film Thickness, λ = h_min / √(R_q1² + R_q2²)):\n' +
      '  - λ < 1.0 (경계 윤활): 금속 돌기 직접 접촉 → 마모·스커핑·마이크로피팅 위험 높음 (EP/AW 첨가제 필수)\n' +
      '  - 1.0 ≤ λ < 3.0 (혼합 윤활): 대부분 산업 기어의 실제 운전 영역\n' +
      '  - λ ≥ 3.0 (완전 EHL 유체 윤활): 표면 완전 분리, 마모 극소화.\n\n' +
      '2. 윤활유 점도(ISO VG) 및 기유·첨가제 선정 (AGMA 9005-F16)\n' +
      '• 원칙: 저속·고하중일수록 고점도(ISO VG 220~680), 고속·저하중일수록 저점도(ISO VG 32~100, EV 전용 ATF/초저점도유).\n' +
      '• 기유: 광유(경제적) vs 합성유 PAO(저온 유동성·고온 산화안정성·효율 우수) vs PAG(웜기어 마찰계수 최소화, 광유와 혼합 금지).\n' +
      '• 첨가제: R&O(방청·산화방지), AW(내마모), EP(극압 — 황·인계, 충격·하이포이드 필수; 단, 청동 웜휠 부식 주의).\n\n' +
      '3. 피치원 주속(v)별 급유 방식 선정\n' +
      '• 그리스 윤활: v < 2 m/s (소형·밀폐·저속)\n' +
      '• 유욕(Splash) 윤활: v ≤ 12~15 m/s (기어 침지 깊이 1~3·m, 과침지 시 교반 발열 급증)\n' +
      '• 강제 분사(Jet / Spray) 윤활: v > 15 m/s (고속·EV·터빈 — 맞물림 진입부 또는 이탈부 냉각 분사).',
    htmlPages: [
      makeSlidePage(
        'basic-lubrication-p1',
        '기어 윤활(EHL) 원리 및 주속별 급유 방식',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 윤활 (EHL 트라이볼로지) · 점도 선정 및 급유 방식</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:11.8px;line-height:1.58;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">비유막두께 (λ)와 윤활 영역</h3>
      <p style="margin:0 0 6px 0;"><strong>λ = h_min / √(R_q1² + R_q2²)</strong></p>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>λ &lt; 1 (경계)</strong>: 금속 돌기 충돌 → 마모·스커핑·마이크로피팅 위험 (EP 첨가제 필수)</li>
        <li><strong>1 ≤ λ &lt; 3 (혼합)</strong>: 일반 기어 주 운전 영역 (표면조도 Ra 개선이 λ 상승에 직결)</li>
        <li><strong>λ ≥ 3 (완전 EHL)</strong>: 유막 완전 분리 → 최고 피로 수명</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#166534;">주속(v)별 급유 방식 &amp; 오일 선정</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>그리스</strong>: v &lt; 2 m/s (소형·간헐·저속 구동)</li>
        <li><strong>비말 (Splash)</strong>: v ≤ 12~15 m/s (침지 1~3·m 유지)</li>
        <li><strong>강제 분사 (Jet)</strong>: v &gt; 15 m/s (고속·EV·고발열 냉각)</li>
        <li><strong>점도 원칙</strong>: 저속·고하중 → 고점도(VG 220~460) / 고속 → 저점도(VG 32~100, PAO 합성유)</li>
        <li><strong>주의</strong>: 황계 활성 EP유는 청동 웜휠 부식 유발 가능</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'basic-failure-modes',
    groupName: '6. 윤활(트라이볼로지) 및 기어 손상 모드 진단',
    title: '기어 6대 손상 모드(Failure Modes) 진단 및 설계 대책 (ISO 10825-1)',
    content:
      '1. 기어 손상 분류 표준 (ISO 10825-1:2022 / ANSI/AGMA 1010-F14 R2025)\n' +
      '기어 파손은 원인을 정확히 판별해야 재발을 막을 수 있습니다. 대표 6대 손상 모드는 다음과 같습니다.\n\n' +
      '• ① 치뿌리 굽힘 피로 파손 (Tooth Bending Fatigue Fracture): 치뿌리 인장측 필렛에서 균열 시작 → 비치마크(Beach Mark) 진전 후 절손. [대책: 모듈 증대, 필렛 R 확대, 쇼트피닝, IGO/연삭소손 제거, K_Fβ 축소]\n' +
      '• ② 매크로 피팅 (Macropitting): 피치선 부근 치면에서 반복 헤르츠 응력으로 피로 크레이터(구멍) 박리. [대책: 표면경도 60 HRC, 치선 수정(편하중 제거), 중심거리·치폭 확대, 유막 λ 상향]\n' +
      '• ③ 마이크로 피팅 (Micropitting / Gray Staining): 경계·혼합 윤활(낮은 λ)에서 표면 돌기 국부 피로로 회색 무광 손상 발생 → 치형 프로파일 붕괴·소음 급증. [대책: 슈퍼피니싱/호닝(Ra ≤ 0.2 μm), 고점도/내마이크로피팅유, 부하 분산]\n' +
      '• ④ 스커핑 / 스코링 (Scuffing / Scoring): 고속·고하중·고온에서 유막 파단으로 치면이 순간 용착 후 찢어지는 줄무늬 손상(주로 치끝·치뿌리 고미끄럼 영역). [대책: EP 첨가제, 유온 냉각, 팁 릴리프, 비끄러짐률 균등화, 소모듈화]\n' +
      '• ⑤ 마모 (Abrasive / Adhesive Wear): 이물질 혼입(연마 마모) 또는 저속 유막 부족(응착 마모). [대책: 오일 필터링(청정도 관리), 표면 경화, 점도 상향]\n' +
      '• ⑥ 치면 하부 균열 (TFF — Tooth Flank Fracture / TIFF): 침탄 경화층과 심부 경계면 내부 전단응력으로 치면 내부에서 시작해 치 전체를 관통 파손 (대형·고하중 기어). [대책: 유효경화깊이(ECD) 증대, 심부 경도 상향(32~42 HRC), 청정강(비금속 개재물 저감)].',
    htmlPages: [
      makeSlidePage(
        'basic-failure-modes-p1',
        '기어 6대 손상 모드 진단 및 공학적 대책표',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 8px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 6대 손상 모드 (Failure Modes) 원인 진단 및 대책 (ISO 10825-1:2022)</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11px;line-height:1.45;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;width:18%;">손상 모드</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;width:20%;">발생 위치 · 외관</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;width:27%;">주요 발생 원인</th>
        <th style="padding:5px 7px;border:1px solid #cbd5e1;text-align:left;width:35%;">핵심 설계 · 제조 대책</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background:#fff1f2;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>굽힘 피로 파손</strong><br/>(Bending Fatigue)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">치뿌리 필렛 시작 · 파단면 비치마크</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">반복 굽힘응력 초과 · 노치/연삭소손 · 편하중</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">모듈 증대 · 필렛 R 확대 · <strong>쇼트피닝</strong> · 치선 수정(K_Fβ↓) · 연삭 소손 방지</td>
      </tr>
      <tr>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>매크로 피팅</strong><br/>(Macropitting)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">피치선 부근 치면 · 조개모양 크레이터</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">반복 헤르츠 접촉응력(σ_H) 과다 · 단부 편하중</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">침탄 경도 확보(60 HRC) · 치선 크라우닝 · 중심거리/치폭 증대 · 점도 상향</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>마이크로 피팅</strong><br/>(Gray Staining)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">치면 전반 · 회색 무광 얼룩</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">낮은 비유막두께(λ&lt;1) · 거친 표면 돌기 피로</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>호닝/슈퍼피니싱(Ra ≤ 0.2 μm)</strong> · 내마이크로피팅 합성유 · 유온 저감</td>
      </tr>
      <tr>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>스커핑 / 스코링</strong><br/>(Scuffing)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">치끝·치뿌리 · 치형 방향 찢김 줄무늬</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">고주속·고미끄럼 발열로 유막 파단·국부 용착</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>EP 첨가제</strong> · 강제 냉각 분사 · 팁 릴리프 · 전위 조정(미끄럼 균등화) · 소모듈</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>마모</strong><br/>(Wear)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">치면 전체 · 긁힘 또는 치형 소실</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">오일 오염(이물질) · 저속 경계윤활</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">정밀 필터링(청정도 ISO 4406) · 오일 교환 · 고점도유 · 표면경화</td>
      </tr>
      <tr style="background:#fefce8;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>치면 하부 균열</strong><br/>(TFF / TIFF)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">치면 중간 내부 시작 → 치 관통 파괴</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">경화층-심부 경계 전단응력 초과 · 비금속 개재물</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>유효경화깊이(ECD) 증대</strong> · 심부 경도(35~42 HRC) 상향 · 진공탈가스 청정강</td>
      </tr>
    </tbody>
  </table>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
];

function isUntouchedLegacyBasicItem(item: NoteItem): boolean {
  const legacyTitle = LEGACY_BASIC_TITLES[item.id];
  if (!legacyTitle) return false;
  const hasCustomImage = Boolean(item.imageUrl || item.imageId);
  const hasCustomSlides = Array.isArray(item.htmlPages) && item.htmlPages.length > 0;
  const hasCustomGroup = Boolean((item.groupName || '').trim() && item.groupName !== '기본 그룹');
  return !hasCustomImage && !hasCustomSlides && !hasCustomGroup && item.title.trim() === legacyTitle;
}

/**
 * Safely merges the comprehensive Gear Fundamentals training catalog into an existing basicItems list:
 * - Preserves 100% of custom user items and any edited legacy items untouched
 * - Replaces untouched original 3 boilerplate items seamlessly to avoid redundant overlap
 * - Appends all missing built-in basic training guides without duplicates
 */
export function syncBuiltInBasicItems(currentItems: NoteItem[]): {
  items: NoteItem[];
  addedCount: number;
  hasChanges: boolean;
} {
  const preserved: NoteItem[] = [];
  let removedUntouchedLegacy = 0;

  currentItems.forEach((item) => {
    if (isUntouchedLegacyBasicItem(item)) {
      removedUntouchedLegacy += 1;
      return;
    }
    preserved.push(item);
  });

  const existingIds = new Set(preserved.map((it) => it.id));
  const missing = DEFAULT_BASIC_ITEMS.filter((def) => !existingIds.has(def.id));

  if (missing.length === 0 && removedUntouchedLegacy === 0) {
    return {
      items: currentItems,
      addedCount: 0,
      hasChanges: false,
    };
  }

  return {
    items: [...preserved, ...missing],
    addedCount: missing.length,
    hasChanges: true,
  };
}
