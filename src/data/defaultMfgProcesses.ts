import { MfgSubTab, NoteItem } from '../types/gear';

export const MFG_CATALOG_VERSION = '2026-12-02';
export const MFG_DRAWING_GROUP_PREFIX = '도면검토 | ';
const NOW = MFG_CATALOG_VERSION;

export function isMfgDrawingItem(item: Pick<NoteItem, 'groupName'>): boolean {
  return (item.groupName || '').trim().startsWith(MFG_DRAWING_GROUP_PREFIX);
}

export function getMfgItemSubTab(item: Pick<NoteItem, 'groupName'>): MfgSubTab {
  return isMfgDrawingItem(item) ? 'drawing' : 'production';
}

export function stripMfgDrawingPrefix(groupName?: string): string {
  const trimmed = (groupName || '').trim();
  if (trimmed.startsWith(MFG_DRAWING_GROUP_PREFIX)) {
    return trimmed.slice(MFG_DRAWING_GROUP_PREFIX.length).trim() || '기본 그룹';
  }
  return trimmed || '기본 그룹';
}

export function encodeMfgGroupName(subTab: MfgSubTab, displayGroupName?: string): string {
  const clean = stripMfgDrawingPrefix(displayGroupName).slice(0, 88);
  return subTab === 'drawing' ? `${MFG_DRAWING_GROUP_PREFIX}${clean}` : clean;
}

const LEGACY_MFG_TITLES: Record<string, string> = {
  'mfg-1': '황삭/정삭 가공 공법 선정 (Hobbing, Shaping & Broaching)',
  'mfg-2': '침탄 열처리 변형 및 연삭 여유 관리',
  'mfg-3': '오버핀(MOP) 및 걸치기 이두께(Wk) 공정 검사 기준',
};

function makeSlidePage(id: string, title: string, html: string) {
  return { id, title, html };
}

export const DEFAULT_MFG_ITEMS: NoteItem[] = [
  // ===================== 1. 기어 제조법 총괄 비교 =====================
  {
    id: 'mfg-overview-matrix',
    groupName: '1. 기어 제조법 총괄 비교',
    title: '기어 제조 공법 종합 비교표 (정밀도 · 생산성 · 적용 기어 총정리)',
    content:
      '1. 기어 제조 공법별 핵심 성능 비교\n' +
      '• 호빙(Hobbing): ISO 6~8급, Ra 1.6~3.2 μm, 외치 평/헬리컬/스플라인 표준 대량 황삭·정삭\n' +
      '• 셰이핑(Shaping): ISO 7~8급, Ra 1.6~3.2 μm, 내치·2단 단차·클러스터 기어 (왕복 공행정으로 생산성 보통)\n' +
      '• 파워 스카이빙(Power Skiving): ISO 6~7급, Ra 0.8~1.6 μm, 내·외치 고속 연속 창성 (셰이핑 대비 3~8배 고속)\n' +
      '• 브로칭(Broaching): ISO 6~7급, Ra 0.8~1.6 μm, 내치 스플라인 1패스 초고속 대량 양산 (초기 공구비 높음)\n' +
      '• 5축 CNC / 폼 밀링: ISO 7~8급, 대형 모듈·시제품·소량 다품종·보수품 (전용 공구 불필요)\n' +
      '• 베벨 치절(Face Milling / Face Hobbing): ISO 5~7급, 스트레이트·스파이럴·하이포이드 전용\n' +
      '• 치면 연삭(Generating / Profile Grinding): ISO 2~5급, Ra 0.2~0.6 μm, 58~62 HRC 열처리 후 경질 정삭 표준\n' +
      '• 기어 호닝(Power Honing): ISO 5~6급, Ra 0.1~0.2 μm, 사선 조직으로 EV 고주파 와인 소음 획기적 저감\n' +
      '• 기어 셰이빙(Shaving): ISO 6~7급, Ra 0.4~0.8 μm, 열처리 전 연질 정삭 (저비용 양산)\n' +
      '• 냉간 전조(Cold Rolling): ISO 7~8급, Ra 0.2~0.4 μm, 무절삭 금속유선 강화, 스플라인·소형 웜 초고속 양산\n' +
      '• 정밀 단조(Precision Forging): ISO 7~9급, 차동장치 베벨 기어 표준, 칩 손실 최소화\n' +
      '• 분말야금(PM) / 사출성형: ISO 7~9급, 초저원가 대량 양산 (가전·소형 액추에이터·오일펌프)\n\n' +
      '2. 대표 산업군별 표준 공정 루트\n' +
      '• EV 감속기 (고속·저소음): 단조/선삭 → 건식 호빙(프로튜버런스) → 진공 침탄(LPC) → 창성 연삭 + 파워 호닝 → EOL NVH 검사\n' +
      '• 일반 산업용 감속기: 선삭 → 호빙/셰이핑 → 가스 침탄/고주파 → 프로파일 연삭 → CMM 검사\n' +
      '• 자동차 차동 베벨: 정밀 열간/냉간 단조 → 보어/배면 연삭 (또는 스파이럴 베벨 Face Hobbing → 침탄 → 래핑/연삭)',
    htmlPages: [
      makeSlidePage(
        'mfg-overview-p1',
        '기어 제조 공법 종합 비교 매트릭스',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 8px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 제조 공법 종합 비교표 (Soft Cutting · Hard Finishing · Forming)</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:8px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;">구분 / 공법</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;">달성 정밀도</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;">표면조도 Ra</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;">주요 적용 기어</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;">양산성</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;">핵심 특징 및 제약</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background:#ffffff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>호빙 (Hobbing)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 6~8</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1.6~3.2 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">외치 스퍼·헬리컬·스플라인</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★★</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">외치 양산 표준, 건식 고속화, 숄더 간섭 불가</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>셰이핑 (Shaping)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 7~8</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1.6~3.2 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">내치·2단 클러스터·단차 기어</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★☆☆</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">좁은 런아웃 공간 가공 가능, 왕복 공행정 한계</td>
      </tr>
      <tr style="background:#ffffff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>파워 스카이빙</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 6~7</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.8~1.6 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">내치 링·스플라인·단차·경질</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★★</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">셰이핑 대비 3~8배 고속, 고정밀 동기설비 필요</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>브로칭 (Broaching)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 6~7</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.8~1.6 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">내측 스플라인·내치 대량품</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★★</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">1패스 초고속·균일 치수, 전용 공구비 매우 높음</td>
      </tr>
      <tr style="background:#ffffff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>5축 CNC / 폼밀링</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 7~8</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">1.6~3.2 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">대형 모듈·시제품·헤링본</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★☆☆☆</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">전용 공구 불필요·유연성 최고, 사이클 타임 김</td>
      </tr>
      <tr style="background:#eff6ff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>치면 연삭 (Grinding)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>ISO 2~5</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.2~0.6 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">58~62 HRC 경질 기어 전반</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★☆</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">열처리 변형 완전 제거, 연삭 소손(Burn) 관리 필수</td>
      </tr>
      <tr style="background:#eff6ff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>기어 호닝 (Honing)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>ISO 5~6</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.1~0.2 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">EV·자동차 저소음 경질 정삭</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★☆</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">사선 조직으로 기어 와인 소음 극소, 연삭소손 無</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>셰이빙 (Shaving)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 6~7</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.4~0.8 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">열처리 전 연질 양산 기어</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★★</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">저원가·고속 연질 정삭, 열처리 후 변형 미보정</td>
      </tr>
      <tr style="background:#ffffff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>냉간 전조 (Rolling)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 7~8</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.2~0.4 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">스플라인 축·소형 웜·피니언</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★★</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">무절삭·금속유선 강화(피로강도↑), 소형·대량 특화</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>단조 / PM / 사출</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">ISO 7~10</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.4~3.2 μm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">차동 베벨·펌프·가전·액추에이터</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">★★★★★</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">소재 회수율 극대화·초저원가, 초기 금형비 높음</td>
      </tr>
    </tbody>
  </table>
</div>`
      ),
      makeSlidePage(
        'mfg-overview-p2',
        '적용 분야별 표준 제조 공정 루트',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 12px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">주요 적용 분야별 표준 공정 루트 (Process Routing)</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:12px;line-height:1.55;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">1. EV 감속기 (고속 15,000+ rpm · 극저소음)</h3>
      <p style="margin:0 0 6px 0;"><strong>단조/선삭 → 건식 호빙(프로튜버런스) → 저압 진공 침탄(LPC) → 창성 연삭(또는 파워 호닝) → 100% EOL NVH 검사</strong></p>
      <ul style="margin:0;padding-left:16px;">
        <li>목표 정밀도: ISO 4~5급, Ra ≤ 0.2~0.3 μm</li>
        <li>마이크로 치형 수정(Tip/Root Relief, Twist 보정) 필수</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">2. 유성 감속기 내치 링기어 (로봇 · 서보 · EV)</h3>
      <p style="margin:0 0 6px 0;"><strong>링 단조/선삭 → 파워 스카이빙(또는 브로칭/셰이핑) → 플라즈마 질화(저변형) → 하드 스카이빙 / 내치 연삭</strong></p>
      <ul style="margin:0;padding-left:16px;">
        <li>질화 또는 프레스 퀜칭으로 링 진원도 변형 최소화</li>
        <li>파워 스카이빙 전환 시 기존 셰이핑 대비 사이클 70% 단축</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">3. 자동차 액슬 · 스파이럴 베벨 / 하이포이드</h3>
      <p style="margin:0 0 6px 0;"><strong>단조/선삭 → Face Hobbing(양산) 또는 Face Milling(고정밀) → 가스/프레스 침탄 → CNC 치면 연삭 또는 쌍 래핑</strong></p>
      <ul style="margin:0;padding-left:16px;">
        <li>차동 사이드/피니언 스트레이트 베벨은 정밀 단조(Net-shape) 표준</li>
        <li>Ease-off 토포그래피 측정으로 접촉 패턴 중앙 제어</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#15803d;">4. 산업용 대형 감속기 · 풍력 · 선박</h3>
      <p style="margin:0 0 6px 0;"><strong>단조/황삭 선삭 → 호빙 또는 5축 폼 밀링 → 심침탄(ECD 1.5~3.0 mm) → 성형 프로파일 연삭 → UT/MT·나이탈 에칭</strong></p>
      <ul style="margin:0;padding-left:16px;">
        <li>ISO/TS 6336-4 치면 하부 파손(TFF) 방지를 위한 충분한 ECD 확보</li>
        <li>연삭 후 ISO 14104 나이탈 에칭으로 연삭 소손 전수 확인</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 2. 치절 가공 — 원통 기어 =====================
  {
    id: 'mfg-hobbing',
    groupName: '2. 치절 가공 — 원통 기어',
    title: '호빙 가공 (Gear Hobbing) — 원리 · 고속 건식 · 프로튜버런스 · 불량 대책',
    content:
      '1. 가공 원리 및 특징\n' +
      '• 나사형 절삭공구(호브, Hob)와 공작물을 잇수비(z_0 / z)로 연속 동기 회전시키며 인볼루트 치형을 창성(Continuous Generating)\n' +
      '• 외접 평기어, 헬리컬 기어, 외측 스플라인, 웜 휠, 스프로킷 양산의 세계 표준 공법\n' +
      '• 달성 정밀도: ISO 6~8급 (AA급 호브 + 정밀 장비 정삭 시 ISO 6급 가능, 열처리 전 프리호빙은 ISO 7~8급)\n\n' +
      '2. 핵심 공법 및 공구 선정\n' +
      '• 고속 건식 호빙 (Dry Hobbing): 초경(Solid Carbide) 또는 분말고속도강(PM-HSS) + AlCrN/TiAlN 코팅, 절삭유 미사용으로 열충격 감소 및 친환경·생산성 2~3배 향상\n' +
      '• 줄수 선정: 1줄(Single Start)은 최고 치형 정밀도(창성 다각형 오차 최소), 2~3줄(Multi-Start)은 황삭/프리호빙 생산성 극대화 (z와 z_0 서로소 권장)\n' +
      '• 프로튜버런스 호브(Protuberance Hob): 열처리 후 연삭 시 치뿌리 단차(Grinding Notch) 방지, 돌출량 = 편측 연삭여유 + 0.02~0.04 mm\n' +
      '• 호브 시프팅(Shifting): 절삭날 마모를 전장에 균일 분산하여 공구 수명 극대화\n\n' +
      '3. 제약 사항 및 주요 불량 대책\n' +
      '• 제약: 내치 기어 가공 불가, 인접 플랜지/2단 숄더 간섭 시 호브 진입 공간(오버트래블) 부족\n' +
      '• 치형 물결/다각형 오차(f_fα) → 호브 보스 런아웃 ≤ 0.003~0.005 mm 관리, 이송량·호브 홈수 최적화\n' +
      '• 압력각 기울기(f_Hα) → 호브 재연마 시 레이크각·리드 오차 및 셋팅 각도 점검.',
    htmlPages: [
      makeSlidePage(
        'mfg-hobbing-p1',
        '호빙 가공(Gear Hobbing) 원리 및 핵심 공정 변수',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">호빙 가공 (Gear Hobbing) — 외치 기어 양산 표준 공법</h2>
  <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:14px;font-size:12px;line-height:1.55;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">핵심 가공 원리 및 장점</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>연속 창성 (Continuous Generating)</strong>: 호브(줄수 z₀)와 기어(잇수 z)를 정밀 동기 회전시키며 축방향 이송</li>
        <li><strong>적용 대상</strong>: 외치 스퍼/헬리컬 기어, 외측 스플라인, 웜 휠, 타이밍 풀리</li>
        <li><strong>달성 정밀도</strong>: 정삭 ISO 6~7급 / 열처리 전 프리호빙 ISO 7~8급 (Ra 1.6~3.2 μm)</li>
        <li><strong>고속 건식 호빙 (Dry Hobbing)</strong>: PM-HSS/초경 + AlCrN 코팅으로 절삭속도 150~350 m/min 달성, 폐유·열충격 절감</li>
      </ul>
      <h3 style="margin:10px 0 6px 0;font-size:13.5px;color:#b91c1c;">가공 한계 (주의사항)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li>내치 기어 및 내측 스플라인 가공 불가</li>
        <li>2단 클러스터 기어·인접 숄더 간격이 좁으면 호브 외경 간섭 발생</li>
      </ul>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
        <h3 style="margin:0 0 6px 0;font-size:13px;color:#1d4ed8;">공구·조건 최적화 포인트</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <tr><td style="padding:3px 5px;border-bottom:1px solid #dbeafe;"><strong>줄수 (Starts)</strong></td><td style="padding:3px 5px;border-bottom:1px solid #dbeafe;">1줄(정삭 고정밀) / 2~3줄(황삭·프리호빙 고속)</td></tr>
          <tr><td style="padding:3px 5px;border-bottom:1px solid #dbeafe;"><strong>프로튜버런스</strong></td><td style="padding:3px 5px;border-bottom:1px solid #dbeafe;">연삭 전 치뿌리 언더컷 형성 (여유+0.02~0.04 mm)</td></tr>
          <tr><td style="padding:3px 5px;border-bottom:1px solid #dbeafe;"><strong>절삭 방향</strong></td><td style="padding:3px 5px;border-bottom:1px solid #dbeafe;">하향(Climb) 절삭이 표면조도·버(Burr) 억제 유리</td></tr>
          <tr><td style="padding:3px 5px;"><strong>호브 런아웃</strong></td><td style="padding:3px 5px;">양단 보스 ≤ 0.003~0.005 mm (치형 f_fα 직결)</td></tr>
        </table>
      </div>
      <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:11px;">
        <h3 style="margin:0 0 4px 0;font-size:13px;color:#92400e;">주요 불량 원인 및 대책</h3>
        <ul style="margin:0;padding-left:16px;font-size:11.5px;">
          <li><strong>치형 다각형(Envelope) 오차</strong> → 호브 홈수 증대, 1줄 전환, 축이송 감소</li>
          <li><strong>치형 기울기(f_Hα) 불량</strong> → 호브 재연마 레이크 오차·장착 편심 점검</li>
          <li><strong>출구측 큰 버(Burr)</strong> → 백업 링 지그 지지, 시프팅 주기 단축</li>
        </ul>
      </div>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-shaping',
    groupName: '2. 치절 가공 — 원통 기어',
    title: '기어 셰이핑 가공 (Gear Shaping) — 내치 · 단차 · 클러스터 기어',
    content:
      '1. 가공 원리 및 적용 영역\n' +
      '• 기어 형상의 피니언 커터(Pinion Cutter)가 상하 왕복 절삭 운동을 하면서 공작물과 동기 회전하여 치형을 창성\n' +
      '• 호브가 진입할 수 없는 내치 기어(Internal Gear), 내측 스플라인, 2단 클러스터 기어(좁은 릴리프 홈 3~5 mm), 섹터 기어, 랙 기어 가공의 전통 핵심 공법\n' +
      '• 헬리컬 기어 가공 시 전용 헬리컬 가이드(Helical Guide) 또는 CNC 전자 헬리컬 제어 축 필요\n\n' +
      '2. 장점과 한계\n' +
      '• 장점: 호빙 불가능한 내치·단차·막힌 구멍(Blind Bore) 근처 가공 가능, 다품종 소량·중량에 안정적, 달성 정밀도 ISO 7~8급\n' +
      '• 한계: 상승 복귀 행정(Return Stroke) 동안 절삭이 일어나지 않는 비절삭 시간 발생 → 생산성이 호빙·파워 스카이빙 대비 낮음\n\n' +
      '3. 현장 공정 관리 핵심\n' +
      '• 복귀 행정 시 커터가 치면을 긁지 않도록 후퇴(Relieving / Back-off) 캠·기구 정밀도 관리\n' +
      '• 피니언 커터는 전면(Rake Face) 재연마를 거듭할수록 외경이 줄어 전위계수가 감소하므로, 중심거리 보정 및 치뿌리 간섭(Trochoid Interference) 사전 검토 필수.',
    htmlPages: [
      makeSlidePage(
        'mfg-shaping-p1',
        '기어 셰이핑(Gear Shaping) 원리 및 현장 관리 포인트',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 셰이핑 (Gear Shaping) — 내치 · 2단 단차 · 섹터 기어</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.6;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">가공 메커니즘 &amp; 강점</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>왕복 창성 절삭</strong>: 피니언 커터의 상하 스트로크 + 공작물 동기 회전</li>
        <li><strong>필수 적용 형상</strong>: 내치 기어, 내측 스플라인, 숄더 간격 3~5 mm의 2단 클러스터 기어, 섹터 기어</li>
        <li><strong>정밀도 / 조도</strong>: ISO 7~8급, Ra 1.6~3.2 μm</li>
        <li><strong>유연성</strong>: 동일 모듈·압력각이면 1개 커터로 다양한 잇수의 내·외치 기어 가공 가능</li>
      </ul>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">한계 및 핵심 관리 포인트</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>생산성 제약</strong>: 복귀 행정(공행정)으로 인해 연속 절삭인 호빙·스카이빙 대비 사이클 타임이 3~6배 김</li>
        <li><strong>릴리프(Back-off) 관리</strong>: 복귀 행정 시 커터 후퇴량 부족하면 치면 스크래치·조기 치핑 발생</li>
        <li><strong>재연마 전위 변화</strong>: 커터 수명 후반(신품→폐기)으로 갈수록 커터 전위 감소 → 치뿌리 필렛 형상·간섭(Trimming) 사전 검증 필수</li>
        <li><strong>헬리컬 셰이핑</strong>: 스퍼 대비 헬리컬 전용 가이드 또는 CNC 전자동기 스핀들 필요</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-skiving',
    groupName: '2. 치절 가공 — 원통 기어',
    title: '파워 스카이빙 (Power Skiving) — 고속 내·외치 연속 창성 혁신 공법',
    content:
      '1. 가공 원리 (Crossed-Axis Continuous Generating)\n' +
      '• 피니언형 스카이빙 커터와 공작물 축을 교차각(Crossed-Axis Angle Σ = 15°~25°)으로 기울여 고속 동기 회전시키면서 축방향 이송\n' +
      '• 축교차각에서 발생하는 상대 미끄럼 속도(Sliding Velocity) 자체가 절삭 속도가 되어 왕복 행정 없이 연속 절삭 구현\n\n' +
      '2. 압도적 장점 (EV · 유성감속기 내치 링기어 대세 공법)\n' +
      '• 셰이핑 대비 3~8배 이상 초고속 생산성 (내치 기어·단차 기어 혁신)\n' +
      '• 브로칭 대비 초기 공구비 1/5~1/10 수준, 헬리컬 내치·막힌 단차·소량/중량 양산 모두 유연 대응\n' +
      '• 복합가공기(Turn-Mill) 1대 척킹으로 선삭 + 스카이빙 + 모따기 원스톱 완료 → 동심도·흔들림(F_r) 극대화\n' +
      '• 달성 정밀도: ISO 6~7급 (정밀 조건 시 ISO 5~6급), 열처리 후 경질 스카이빙(Hard Skiving)으로 내치 연삭 대체 가능\n\n' +
      '3. 도입 시 필수 기술 조건\n' +
      '• 초고강성 기계 구조 + 초정밀 전자동기 스핀들(위상 오차 < 0.001° 수준) 필수\n' +
      '• 작은 교차각(<10°)에서는 절삭속도 부족·마찰 증가, 과도한 교차각(>28°)에서는 커터 간섭·칩 배출 불량 발생 → 18°~22° 표준 설계\n' +
      '• 다패스(Multi-Pass, 3~8패스) 절입 전략으로 절삭 부하 분산 및 초경/PM-HSS 코팅 커터 수명 확보.',
    htmlPages: [
      makeSlidePage(
        'mfg-skiving-p1',
        '파워 스카이빙(Power Skiving) 원리 및 타 공법 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">파워 스카이빙 (Power Skiving) — 내치·단차 기어 고속 창성 공법</h2>
  <div style="display:grid;grid-template-columns:1.05fr 1fr;gap:14px;font-size:12px;line-height:1.55;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">가공 원리 및 핵심 강점</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>축교차각 Σ = 15°~25°</strong>에서 커터와 공작물을 초고속 동기 회전 → 미끄럼 성분이 연속 절삭 수행</li>
        <li><strong>생산성 혁신</strong>: 셰이핑 대비 <strong>3~8배 고속</strong>, 호빙에 근접한 사이클 타임</li>
        <li><strong>원스톱 복합가공</strong>: Turn-Mill 1회 척킹으로 선삭+기어+챔퍼 완료 → 런아웃(F_r) 대폭 개선</li>
        <li><strong>경질 스카이빙 (Hard Skiving)</strong>: 58~62 HRC 열처리 후 내치 링기어 정삭 가능 (내치 연삭 대체)</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">내치 기어 3대 공법 비교</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:8px;">
        <thead>
          <tr style="background:#1e293b;color:#fff;">
            <th style="padding:4px 6px;border:1px solid #cbd5e1;">항목</th>
            <th style="padding:4px 6px;border:1px solid #cbd5e1;">셰이핑</th>
            <th style="padding:4px 6px;border:1px solid #cbd5e1;">파워 스카이빙</th>
            <th style="padding:4px 6px;border:1px solid #cbd5e1;">브로칭</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style="padding:4px 6px;border:1px solid #cbd5e1;"><strong>생산성</strong></td><td style="padding:4px 6px;border:1px solid #cbd5e1;">느림 (1×)</td><td style="padding:4px 6px;border:1px solid #cbd5e1;"><strong>고속 (3~8×)</strong></td><td style="padding:4px 6px;border:1px solid #cbd5e1;">초고속</td></tr>
          <tr><td style="padding:4px 6px;border:1px solid #cbd5e1;"><strong>공구비</strong></td><td style="padding:4px 6px;border:1px solid #cbd5e1;">낮음</td><td style="padding:4px 6px;border:1px solid #cbd5e1;">중간</td><td style="padding:4px 6px;border:1px solid #cbd5e1;">매우 높음</td></tr>
          <tr><td style="padding:4px 6px;border:1px solid #cbd5e1;"><strong>막힌 단차</strong></td><td style="padding:4px 6px;border:1px solid #cbd5e1;">가능</td><td style="padding:4px 6px;border:1px solid #cbd5e1;">가능(여유필요)</td><td style="padding:4px 6px;border:1px solid #cbd5e1;">불가(관통만)</td></tr>
          <tr><td style="padding:4px 6px;border:1px solid #cbd5e1;"><strong>헬리컬</strong></td><td style="padding:4px 6px;border:1px solid #cbd5e1;">가이드 필요</td><td style="padding:4px 6px;border:1px solid #cbd5e1;"><strong>자유 대응</strong></td><td style="padding:4px 6px;border:1px solid #cbd5e1;">특수 고가</td></tr>
        </tbody>
      </table>
      <p style="margin:0;font-size:11px;color:#475569;"><strong>주의</strong>: 공구 재연마 시 복잡한 3D 여유각/치형 보정이 필요하며, 칩 배출(고압 에어/오일)과 다패스(4~8회) 절입 분할이 핵심.</p>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-broaching-milling',
    groupName: '2. 치절 가공 — 원통 기어',
    title: '브로칭 (Broaching) · 폼 밀링 · 5축 범용 CNC 기어 가공',
    content:
      '1. 브로칭 (Internal Broaching & Pot Broaching)\n' +
      '• 다수의 절삭날이 순차적으로 단차(Rise per Tooth)를 이루는 브로치 공구를 1회 통과시켜 치형을 단번에 완성\n' +
      '• 내측 스플라인·내치 기어(Internal) 및 외치 기어(Pot Broaching) 초대량 양산에 최강 (10~25초/개)\n' +
      '• 달성 정밀도: ISO 6~7급, Ra 0.8~1.6 μm, 치수 재현성 매우 우수\n' +
      '• 제약: 관통 구멍(Through Hole)만 가능, 제품 치형별 전용 브로치 제작비가 매우 고가(수천만 원대)\n\n' +
      '2. 성형 밀링 (Form Milling / Disc Cutter & Endmill)\n' +
      '• 치홈(Tooth Space) 형상과 동일한 디스크 커터 또는 엔드밀로 1치홈씩 가공 후 인덱싱(단속 분할)\n' +
      '• 대형 모듈(m ≥ 10~40 mm), 랙 기어, 셰브론/헤링본 기어, 보수품 가공에 유리\n' +
      '• 주의: 1회전 누적 피치 오차(F_p)가 인덱싱 테이블 정밀도와 열팽창에 좌우됨\n\n' +
      '3. 5축 범용 CNC 기어 밀링 (InvoMilling / 5-Axis Freeform Milling)\n' +
      '• 표준 인덱서블 인서트 커터나 볼/플랫 엔드밀을 이용해 5축 보간으로 스퍼·헬리컬·더블헬리컬·베벨 기어 가공\n' +
      '• 전용 호브/커터 납기(6~12주) 없이 즉시 시제품·소량 다품종 대응 가능, 달성 정밀도 ISO 6~8급.',
    htmlPages: [
      makeSlidePage(
        'mfg-broaching-milling-p1',
        '브로칭 · 폼 밀링 · 5축 범용 CNC 가공 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">브로칭 (Broaching) vs 폼 밀링 · 5축 범용 CNC 기어 가공</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.58;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">1. 브로칭 (Internal / Pot Broaching)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>원리</strong>: 황삭→준정삭→정삭→버니싱 날이 배열된 공구를 1스트로크 인발/압입</li>
        <li><strong>장점</strong>: 초고속 사이클(10~25초), ISO 6~7급, Ra 0.8~1.6 μm, 로트 편차 극소</li>
        <li><strong>적용</strong>: 자동차 변속기 허브/슬리브 내측 스플라인, 외치 포트 브로칭 대량품</li>
        <li><strong>제약</strong>: <strong>관통 형상만 가능</strong>, 치형 변경 시 공구 전체 신규 제작(초기 투자비 매우 높음)</li>
      </ul>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">2. 폼 밀링 &amp; 5축 CNC (InvoMilling)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>폼 밀링 (Disc / Endmill)</strong>: 대형 모듈(m 10~40), 랙, 헤링본 기어, 치뿌리 특수 형상 가공</li>
        <li><strong>5축 범용 CNC (InvoMilling)</strong>: 범용 인서트/볼엔드밀 + 전용 CAM으로 스퍼·헬리컬·베벨 즉시 가공</li>
        <li><strong>장점</strong>: 전용 호브/커터 대기 시간 Zero → <strong>시제품·소량 다품종·긴급 보수품</strong> 최적</li>
        <li><strong>제약</strong>: 단속 분할 특성상 대량 양산 단가가 높고, 열변형에 의한 누적피치(F_p) 관리 필요</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 3. 치절 가공 — 베벨·하이포이드·웜 =====================
  {
    id: 'mfg-bevel-cutting',
    groupName: '3. 치절 가공 — 베벨 · 하이포이드 · 웜',
    title: '베벨 · 하이포이드 기어 치절 (Face Milling · Face Hobbing · Coniflex)',
    content:
      '1. 스파이럴 베벨 & 하이포이드 양대 공법\n' +
      '• 단속 인덱싱 페이스 밀링 (Face Milling — Gleason 5-Cut / Duplex / Completing)\n' +
      '  - 원호(Circular Arc) 치선, 1치홈씩 가공 후 인덱싱\n' +
      '  - 테이퍼 치높이(Tapered Tooth Depth), 열처리 후 CNC 치면 연삭(Bevel Grinding) 연계에 최적화\n' +
      '  - 항공·고정밀 산업용·대형 모듈·초저소음 프리미엄 액슬에 적용 (ISO 17485 Class 4~6)\n' +
      '• 연속 인덱싱 페이스 호빙 (Face Hobbing — Klingelnberg Cyclo-Palloid / Gleason Phoenix)\n' +
      '  - 에피사이클로이드(Epicycloid) 치선, 커터헤드와 공작물이 연속 회전하며 전 치홈 동시 창성\n' +
      '  - 등치높이(Uniform Tooth Depth), 페이스 밀링 대비 생산성 2~3배↑, 주로 침탄 후 래핑(Lapping) 마감\n' +
      '  - 자동차 대량 양산 액슬·디퍼렌셜·농기계/건설기계 표준 (ISO 17485 Class 6~7)\n\n' +
      '2. 스트레이트 베벨 기어 제조법\n' +
      '• Coniflex(디스크 커터 창성, 크라우닝 부여), Revacycle(대량 브로칭형 원형 커터), 5축 CNC 밀링, 정밀 단조(차동 기어 표준)\n\n' +
      '3. 베벨 기어 핵심 품질 관리\n' +
      '• 치면 토포그래피(Ease-off) CMM 측정 + 크라우닝 제어로 무부하 Toe(소단) → 정격부하 중앙(Center) 접촉 패턴 유도.',
    htmlPages: [
      makeSlidePage(
        'mfg-bevel-cutting-p1',
        '베벨 · 하이포이드 기어 Face Milling vs Face Hobbing 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">베벨 · 하이포이드 기어 치절 공법 비교 (ISO 23509-1:2025 연계)</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:10px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:18%;">비교 항목</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:41%;">페이스 밀링 (Face Milling · 단속)</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:41%;">페이스 호빙 (Face Hobbing · 연속)</th>
      </tr>
    </thead>
    <tbody>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>치선 곡선 / 치높이</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">원호 (Circular Arc) · 테이퍼 치높이</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">에피사이클로이드 · 등치높이 (Uniform Depth)</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>가공 방식</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">1치홈 가공 후 분할 인덱싱 (5-Cut / Completing)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">커터와 공작물 연속 동기 회전 (인덱싱 시간 無)</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>생산성</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">보통~높음 (고정밀·중대형)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>매우 높음 (밀링 대비 2~3배 고속, 건식 표준)</strong></td></tr>
      <tr style="background:#f8fafc;"><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>열처리 후 마감</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>CNC 컵 휠 연삭(Grinding) 연계 최적</strong> (ISO 4~5급)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">래핑(Lapping) 마감 표준 (쌍 매칭, ISO 6~7급)</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>대표 적용</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">항공, 고속철도, 정밀 감속기, 대형 스파이럴 베벨</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">자동차 양산 액슬/하이포이드, 상용차, 건설장비</td></tr>
    </tbody>
  </table>
  <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 12px;font-size:11.5px;line-height:1.55;">
    <strong>스트레이트 베벨 기어 제조법</strong>: Coniflex(양쪽 디스크 커터 크라우닝 창성) · Revacycle(원형 브로치 고속) · <strong>정밀 단조(자동차 차동장치 표준)</strong> · 5축 CNC 밀링(시제품). 모든 베벨 기어는 <strong>Ease-off(치면 편차 지도)</strong> 측정과 부하 시 중앙 접촉 패턴 검증이 핵심.
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-worm-cutting',
    groupName: '3. 치절 가공 — 베벨 · 하이포이드 · 웜',
    title: '웜 및 웜 휠 제조법 (Whirling · Thread Grinding · Tangential Hobbing)',
    content:
      '1. 웜(Worm — 강재/침탄) 가공 공법\n' +
      '• 고속 나사 월링 (Thread Whirling): 내접 다날 초경 월링 링이 웜 축 주위를 편심 고속 회전하며 1패스 건식 황/정삭 (선삭 대비 5~10배 고속, 표면조도 우수)\n' +
      '• 웜 밀링 (Thread Milling) & 선삭 (Turning): 중·대형 모듈 및 소량 가공\n' +
      '• 냉간 전조 (Rolling): 소형(m ≤ 2.0) 가전·자동차 시트/와이퍼용 웜 대량 양산\n' +
      '• 웜 나사 연삭 (Thread Grinding): 침탄(58~62 HRC) 후 필수 경질 정삭, Ra ≤ 0.2~0.4 μm 달성 (청동 웜 휠 마모 저감 직결!)\n' +
      '• 웜 치형 타입(ISO 1122-2): ZA(축단면 직선), ZN(법선단면 직선), ZI(인볼루트 헬리코이드 — 연삭·호환성 최고), ZK(원추형 연삭휠 창성)\n\n' +
      '2. 웜 휠(Worm Wheel — 청동/합금) 가공 공법\n' +
      '• 라디알 피드 호빙 (Radial Feed Hobbing): 호브를 반경방향으로만 절입, 양산성 높음 (저리드각 γ ≤ 8° 적합)\n' +
      '• 탄젠셜 피드 호빙 (Tangential Feed Hobbing): 테이퍼 호브를 축접선 방향으로 이송 → 다줄·고리드각 웜 휠에서 매끄러운 치면 창성\n' +
      '• 플라이 커터 (Fly Cutting): 단인 바이트로 탄젠셜 창성 — 소량·시제품·특수 웜 휠에서 고가 호브 없이 대응\n' +
      '• 소재 구조: 원심주조 인청동(CuSn12-C) 또는 알루미늄 청동 림을 주철/강 허브에 열박음·볼트 결합하여 원가·강도 최적화.',
    htmlPages: [
      makeSlidePage(
        'mfg-worm-cutting-p1',
        '웜(Worm) 및 웜 휠(Worm Wheel) 제조 공법',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">웜(Worm) &amp; 웜 휠(Worm Wheel) 제조 공법 (ISO 14521:2026 연계)</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12px;line-height:1.58;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#0f172a;">1. 웜(Worm) 가공 · 경질 정삭</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>나사 월링 (Thread Whirling)</strong>: 초경 다날 링 고속 건식 절삭, 선삭 대비 5~10배 고속, 칩 분단·조도 우수</li>
        <li><strong>냉간 전조 (Rolling)</strong>: 자동차 EPS·시트·윈도우용 소형 웜 초고속 양산</li>
        <li><strong>나사 연삭 (Thread Grinding)</strong>: 침탄 58~62 HRC 후 <strong>Ra ≤ 0.2~0.4 μm</strong> 필수 마감 (상대 청동 웜 휠 마모 수명 결정)</li>
        <li><strong>치형 규격</strong>: ZA / ZN / <strong>ZI(인볼루트 — 정밀·연삭 유리)</strong> / ZK(원추 휠)</li>
      </ul>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
      <h3 style="margin:0 0 6px 0;font-size:13.5px;color:#1d4ed8;">2. 웜 휠(Worm Wheel) 치절 공법</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>라디알 호빙 (Radial Feed)</strong>: 호브 반경 절입, 고속 양산 (리드각 γ ≤ 8° 권장)</li>
        <li><strong>탄젠셜 호빙 (Tangential Feed)</strong>: 테이퍼 호브 접선 이송 → <strong>고리드각·다줄 웜 휠</strong>의 고정밀 매끄러운 치면 창성</li>
        <li><strong>플라이 커터 (Fly Cutter)</strong>: 단일 바이트 탄젠셜 창성 → 고가 전용 호브 없이 소량·시제품 제작</li>
        <li><strong>접촉 패턴 관리</strong>: 웜 휠 출구측(Leaving Side)에 초기 접촉을 약간 편향시켜 오일 웨지 유막 형성 및 부하 시 중앙 분산 유도</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 4. 정삭 및 경질 마감 가공 =====================
  {
    id: 'mfg-grinding',
    groupName: '4. 정삭 및 경질 마감 가공',
    title: '치면 연삭 (Gear Grinding) — 창성 연삭 vs 성형 프로파일 연삭',
    content:
      '1. 열처리 후 경질 정삭(58~62 HRC)의 표준 — 양대 연삭 공법\n' +
      '• 연속 창성 연삭 (Generating / Threaded-Wheel Grinding)\n' +
      '  - 나사형 웜 연삭 휠(Multi-start Vitrified / CBN)이 기어와 연속 동기 회전하며 창성 연삭\n' +
      '  - 장점: 프로파일 연삭 대비 3~5배 초고속 사이클, 자동차 변속기·EV 감속기 양산 표준 (ISO 4~5급)\n' +
      '  - 주의: 헬리컬 기어 리드 크라우닝 시 자연 발생하는 치면 비틀림(Twist)을 트위스트 프리 드레싱으로 보정 필수\n' +
      '• 성형 프로파일 연삭 (Profile / Form Grinding)\n' +
      '  - 기어 치홈 형상으로 CNC 드레싱된 1매 휠이 치홈을 하나씩 왕복 연삭 (단속 인덱싱)\n' +
      '  - 장점: 대형 모듈(m 4~40), 내치 기어, 초고정밀 마스터(ISO 2~4급), 임의의 자유 치형/치선 수정 및 트위스트 완전 제어 가능\n' +
      '  - 단점: 잇수가 많을수록 사이클 타임 증가\n\n' +
      '2. 연삭 여유 및 연삭 소손(Grinding Burn) 관리\n' +
      '• 편측 연삭 여유: m 1.5~3.0 기준 0.06 ~ 0.12 mm/flank (열처리 변형량 고려, 과다 여유는 소손·ECD 감소 유발)\n' +
      '• 연삭 소손 예방: 고압 절삭유 노즐 정확 조준, 다공질 세라믹(SG) 또는 전착 CBN 휠 선정, 드레싱 주기 준수\n' +
      '• 품질 검증: ISO 14104 나이탈 에칭(Class E 재경화 소손 엄금) 및 바크하우젠 노이즈 비파괴 검사.',
    htmlPages: [
      makeSlidePage(
        'mfg-grinding-p1',
        '연속 창성 연삭 vs 성형 프로파일 연삭 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">치면 연삭 (Gear Grinding) — 창성 연삭 vs 성형 프로파일 연삭</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:10px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:18%;">비교 항목</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:41%;">연속 창성 연삭 (Generating Grinding)</th>
        <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:41%;">성형 프로파일 연삭 (Profile / Form Grinding)</th>
      </tr>
    </thead>
    <tbody>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>연삭 방식</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">나사형 웜 휠 연속 동기 창성 (Reishauer 등)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">치홈 성형 디스크 휠 단속 인덱싱 왕복</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>달성 정밀도</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">ISO 4~5급 (Ra 0.25~0.5 μm)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>ISO 2~4급</strong> (Ra 0.2~0.4 μm, 초정밀)</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>생산성 / 적용</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>매우 빠름 (3~5×)</strong> · EV/자동차 중소형 양산 표준</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">중대형 모듈(m≥4), <strong>내치 기어</strong>, 소량 다품종</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>치형/치선 수정</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">고속 가능 (헬리컬 크라우닝 시 Twist 보정 필요)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">임의의 비대칭 수정·Twist Free 자유 제어</td></tr>
      <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;"><strong>인접 숄더 제약</strong></td><td style="padding:5px 8px;border:1px solid #cbd5e1;">대경 웜 휠 간섭 주의 (소경 CBN 휠 대안)</td><td style="padding:5px 8px;border:1px solid #cbd5e1;">소경 휠 선택으로 단차·내치 유연 대응</td></tr>
    </tbody>
  </table>
  <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px;font-size:11.5px;line-height:1.55;">
    <strong style="color:#b91c1c;">연삭 여유 및 연삭 소손(Grinding Burn) 핵심 관리</strong>: 편측 여유 0.06~0.12 mm/flank 적정 유지(과다 시 소손·경화깊이 손실) · 드레싱 직후/말기 ISO 14104 나이탈 에칭 및 바크하우젠 노이즈 점검 · 치뿌리 단차(Grinding Notch) 방지를 위해 전가공 프로튜버런스 필수.
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-honing-shaving',
    groupName: '4. 정삭 및 경질 마감 가공',
    title: '기어 호닝(Power Honing) · 셰이빙(Shaving) · 래핑(Lapping) · 폴리싱',
    content:
      '1. 기어 파워 호닝 (Internal/External Gear Power Honing)\n' +
      '• 원리: 내치형 연마 링(Honing Ring)과 경화 기어(58~62 HRC)를 축교차각(15°~25°)으로 맞물려 저절삭속도(1~10 m/s) 정밀 마감\n' +
      '• EV 감속기 NVH 최강자: 연삭의 축방향 직선 줄무늬(주기적 소음 원인) 대신 <strong>사선 교차(Cross-Hatch) 미세 표면조직</strong>(Ra 0.1~0.2 μm)을 형성해 고주파 기어 와인(Whine) 소음을 3~6 dB 이상 저감\n' +
      '• 저온 절삭으로 연삭 소손(Grinding Burn)이 없고 치면에 유익한 압축 잔류응력 부여 (여유 0.02~0.04 mm/flank, ISO 5~6급)\n\n' +
      '2. 기어 셰이빙 (Gear Shaving — 열처리 전 연질 정삭)\n' +
      '• 다수의 미세 홈이 파인 셰이빙 커터와 연질 기어를 축교차각으로 맞물려 0.02~0.05 mm 미세 절삭 (플런지/대각/평행 방식)\n' +
      '• 초저원가·고속 양산(ISO 6~7급, Ra 0.4~0.8 μm), 단 열처리 변형은 제거 불가하므로 저변형 열처리(질화/관리 침탄)와 조합\n\n' +
      '3. 래핑 (Gear Lapping) & 등방성 슈퍼피니싱 (ISF / Polishing)\n' +
      '• 래핑: 스파이럴 베벨·하이포이드 쌍을 연마재 슬러리로 맞물려 회전 마감 → 접촉 패턴·소음 개선 (단, 매칭 쌍 교환 불가)\n' +
      '• 슈퍼피니싱(Chemically Accelerated Finishing): Ra ≤ 0.05~0.10 μm 경면화 → 마이크로피팅(ISO 6336-22) 및 마찰 손실 대폭 저감.',
    htmlPages: [
      makeSlidePage(
        'mfg-honing-shaving-p1',
        '파워 호닝 · 셰이빙 · 래핑 · 슈퍼피니싱 특징 비교',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">정삭 마감 공법 비교 — 파워 호닝 · 셰이빙 · 래핑 · 슈퍼피니싱</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:11.8px;line-height:1.55;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#1d4ed8;">1. 기어 파워 호닝 (Power Honing · 경질)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>EV 저소음 핵심</strong>: 사선(Cross-Hatch) 표면조직 → 고주파 기어 와인 소음 획기적 저감</li>
        <li><strong>표면 품질</strong>: Ra 0.1~0.2 μm, ISO 5~6급, <strong>연삭 소손 Zero</strong> + 압축 잔류응력</li>
        <li><strong>가공 여유</strong>: 편측 0.02~0.04 mm (열처리 변형이 크면 호닝 전 황연삭 병행)</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#0f172a;">2. 기어 셰이빙 (Gear Shaving · 연질)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>열처리 전 고속 정삭</strong>: 플런지(초고속)/대각/평행 방식, ISO 6~7급</li>
        <li><strong>장점</strong>: 연삭 대비 설비·공구 단가 매우 저렴 (일반 변속기 대량 양산)</li>
        <li><strong>한계</strong>: 열처리 변형 미보정 → 침탄 변형 예측 역보정(Pre-shave) 필수</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#0f172a;">3. 기어 래핑 (Gear Lapping · 경질 쌍)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>적용</strong>: Face Hobbing 스파이럴 베벨·하이포이드 기어 표준 마감</li>
        <li><strong>특징</strong>: SiC 연마 슬러리로 피니언-링기어 쌍을 길들여 접촉 패턴·NVH 개선</li>
        <li><strong>주의</strong>: 반드시 1:1 매칭 세트로 조립 (단품 교체 불가), 피치 오차 교정력은 제한적</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#15803d;">4. 등방성 슈퍼피니싱 (ISF / Polishing)</h3>
      <ul style="margin:0;padding-left:16px;">
        <li><strong>표면 경면화</strong>: Ra ≤ 0.05~0.10 μm (마이크로피팅·스커핑 수명 대폭 향상)</li>
        <li><strong>효과</strong>: 저점도 EV 오일·고하중 항공/레이싱 기어에서 유막두께비 λ 극대화</li>
        <li><strong>특징</strong>: 치형 기하 변경 없이 미세 거칠기 봉우리만 선택 제거</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 5. 소성·분말·성형·비전통 제조법 =====================
  {
    id: 'mfg-forming-rolling',
    groupName: '5. 소성 · 분말 · 성형 · 비전통 제조법',
    title: '냉간 전조(Cold Rolling) · 정밀 단조(Forging) · 파인 블랭킹(Fine Blanking)',
    content:
      '1. 냉간 전조 가공 (Cold Rolling / Spline & Gear Rolling)\n' +
      '• 경화된 랙(Rack) 또는 원형(Circular) 전조 다이 사이에 소재를 강압 회전시켜 소성 유동으로 치형 성형 (무절삭·칩리스)\n' +
      '• 핵심 장점: 가공 경화 + 치뿌리 금속 유선(Grain Flow) 연속 유지 → 절삭 기어 대비 굽힘 피로강도 20~30% 향상, Ra 0.2~0.4 μm, 사이클 3~10초 초고속\n' +
      '• 주요 적용: 자동차 드라이브 샤프트/변속기 외측 스플라인, 소형 웜(m ≤ 2.0), 소형 헬리컬 피니언 (단, 전조 전 블랭크 외경 공차 ±0.01~0.02 mm 엄격 관리 필수)\n\n' +
      '2. 정밀 단조 (Precision / Net-Shape & Near-Net Forging)\n' +
      '• 열간/온간/냉간 밀폐 금형 단조로 기어 치형을 직접 성형 (자동차 차동장치 베벨 기어의 세계 표준 공법)\n' +
      '• 장점: 소재 회수율 85~95%(칩 손실 극소), 단류선(Fiber Flow) 강화로 내충격성 우수, 치절 생략(Net-Shape) 또는 마감 연삭만 수행\n' +
      '• 제약: 초기 정밀 금형비·프레스 설비 투자비 높음, 금형 마모 관리 및 헬리컬 대각도 탈형 난이도 존재\n\n' +
      '3. 파인 블랭킹 (Fine Blanking)\n' +
      '• V-링(Vee-Ring) 압착 + 카운터 펀치 배압으로 판재(두께 1~15 mm)를 찢어짐 없이 100% 매끄러운 전단면으로 정밀 타발\n' +
      '• 적용: 자동차 시트 리클라이너 섹터 기어, DCT/AT 클러치 플레이트, 오일펌프 로터, 소형 평기어 대량 생산.',
    htmlPages: [
      makeSlidePage(
        'mfg-forming-rolling-p1',
        '냉간 전조 · 정밀 단조 · 파인 블랭킹 특징 정리',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">소성 가공 기어 제조법 — 냉간 전조 · 정밀 단조 · 파인 블랭킹</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;font-size:11.5px;line-height:1.58;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#1d4ed8;">1. 냉간 전조 (Cold Rolling)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>무절삭 소성 유동</strong>: 랙/원형 다이 가압 성형 (3~10초/개)</li>
        <li><strong>강도 우위</strong>: 금속 유선 연속 + 가공경화 → 피로강도 <strong>20~30%↑</strong></li>
        <li><strong>조도/정밀도</strong>: Ra 0.2~0.4 μm, ISO 7~8급</li>
        <li><strong>적용</strong>: 자동차 스플라인 축, 소형 웜, 소형 피니언</li>
        <li><strong>주의</strong>: 전조 전 블랭크 외경 ±0.01~0.02 mm 엄격 관리</li>
      </ul>
    </div>
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#0f172a;">2. 정밀 단조 (Precision Forging)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>Net / Near-Net</strong>: 밀폐 금형 열간·온간·냉간 성형</li>
        <li><strong>강점</strong>: 소재 회수율 85~95%, 충격강도 우수(단류선)</li>
        <li><strong>정밀도</strong>: ISO 7~9급 (보어/배면 연삭 후 즉시 조립)</li>
        <li><strong>적용</strong>: <strong>자동차 차동장치(Diff) 스트레이트 베벨 기어 표준</strong>, 도그 클러치</li>
        <li><strong>주의</strong>: 금형 수명·열팽창 보정 및 초기 금형비 고가</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#15803d;">3. 파인 블랭킹 (Fine Blanking)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>3중 압력 타발</strong>: V-링 + 카운터 펀치로 파단면 Zero (100% 전단면)</li>
        <li><strong>두께 범위</strong>: 판재 1~15 mm, 평면도·직각도 우수</li>
        <li><strong>적용</strong>: 시트 리클라이너 기어, 섹터 기어, 파킹 기어, 펌프 로터</li>
        <li><strong>강점</strong>: 초고속·초저원가 대량 양산 (단, 평기어만 가능)</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-pm-molding-edm',
    groupName: '5. 소성 · 분말 · 성형 · 비전통 제조법',
    title: '분말야금(PM) · 플라스틱 사출 · 와이어 EDM · 금속 3D 프린팅(AM)',
    content:
      '1. 분말야금 소결 기어 (Powder Metallurgy / Sintered Gears)\n' +
      '• 금속 분말 성형(Compaction) → 고온 소결(Sintering) → 사이징(Sizing) / 표면 전조 고밀도화(Surface Densification)\n' +
      '• 장점: 재료 손실 < 5%, 일체형 복합 형상(기어+허브+캠), 내부 기공에 의한 진동 감쇠(저소음) 및 함유(자기윤활), 대량 원가 절감\n' +
      '• 최신 트렌드: 치면 표층 0.5~1.0 mm만 이론밀도 98%+로 고밀도화(Surface Densified PM) 후 침탄하여 자동차 변속기·EV 보조기어 적용 확대\n\n' +
      '2. 플라스틱 사출 성형 기어 (Injection Molded Plastic Gears)\n' +
      '• 대표 수지: POM(아세탈 — 저마찰·치수안정), PA66/PA46(고내열·고강도, 흡습 주의), PEEK/PPS(고온·고부하), 유리/탄소섬유 강화(GF/CF)\n' +
      '• 장점: 초경량·저소음·무급유·초저단가 (가전, 전동공구, 차량용 EPS 웜휠·공조/시트 액추에이터)\n' +
      '• 핵심 설계/제조: 금형 수축률 역보정, 멀티 포인트 게이트 대칭 배치(진원도·웰드라인 강도 관리), ISO 8~10급 (정밀 금형 시 7급)\n\n' +
      '3. 비전통 가공 — 와이어 방전(Wire-EDM) & 금속 3D 프린팅(LPBF / AM)\n' +
      '• Wire-EDM: 열처리 완료된 초경·고경도강(60+ HRC)을 절삭력 없이 ±0.003 mm 초정밀 절단 (시제품·특수 치형·내치 스플라인 금형)\n' +
      '• 금속 AM (LPBF): 내부 중공 격자(Lattice) 경량화 기어, 일체형 냉각/윤활 유로 내장 기어 제작 가능 (현재는 성형 후 열처리 + 치면 연삭 필수).',
    htmlPages: [
      makeSlidePage(
        'mfg-pm-molding-edm-p1',
        '분말야금(PM) · 사출성형 · Wire-EDM · 금속 3D 프린팅',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">분말야금(PM) · 플라스틱 사출 · Wire-EDM · 금속 적층제조(AM)</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:11.6px;line-height:1.55;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#0f172a;">1. 분말야금 (Powder Metallurgy · PM)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>공정</strong>: 분말 압축성형 → 소결 → 사이징 → (고부하 시 표면 고밀도화 + 침탄)</li>
        <li><strong>장점</strong>: 재료 회수율 95%+, 기공 감쇠로 저소음, 복합 일체형(캠/스플라인) 동시 성형</li>
        <li><strong>한계</strong>: 일반 PM은 밀도(7.0~7.4 g/cm³) 한계로 중·저부하 중심 → <strong>표면 고밀도화(98%+)</strong>로 고부하 확장</li>
      </ul>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#1d4ed8;">2. 플라스틱 사출 성형 (Injection Molding)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>소재</strong>: POM(치수안정), PA66/PA46(강도·내열), PEEK(고온), GF/CF 강화재</li>
        <li><strong>장점</strong>: 초경량·저소음·무급유·초저단가 (EPS 웜휠·액추에이터·가전 표준)</li>
        <li><strong>핵심 관리</strong>: 비등방성 수축 역보정 금형, 대칭 게이트(진원도 확보), 온도/흡습 치수 변화 반영</li>
      </ul>
    </div>
    <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#92400e;">3. 와이어 방전가공 (Wire-EDM)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>특징</strong>: 경화 완료강(60+ HRC)·초경 소재를 절삭력 Zero로 정밀 가공 (ISO 5~6급)</li>
        <li><strong>적용</strong>: 소량 시제품, 특수 비인볼루트 치형, 정밀 단조/파인블랭킹 금형</li>
        <li><strong>주의</strong>: 리캐스트층(백층) 최소화를 위해 다단 Skim Cut 필수, 평기어 중심(테이퍼 제한)</li>
      </ul>
    </div>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 5px 0;font-size:13px;color:#15803d;">4. 금속 3D 프린팅 (LPBF / 적층제조)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>혁신 가치</strong>: 내부 중공 격자(Lattice) 경량화, 일체형 오일 냉각 유로 설계 가능</li>
        <li><strong>적용</strong>: 항공·모터스포츠 초경량 기어, 단종 설비 긴급 리버스엔지니어링</li>
        <li><strong>필수 후공정</strong>: HIP(열간등방압) 치밀화 + 열처리 + 치면 연삭(조도/피로강도 확보)</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },

  // ===================== 6. 열처리 · 표면강화 및 공정 검사 =====================
  {
    id: 'mfg-heat-treatment',
    groupName: '6. 열처리 · 표면강화 및 공정 검사',
    title: '기어 열처리 · 표면경화 공법 비교 및 변형 제어 (침탄 · LPC · 질화 · 고주파)',
    content:
      '1. 4대 기어 열처리 공법 핵심 비교\n' +
      '• 가스 침탄 소입 (Gas Carburizing + Oil Quench): 58~62 HRC, ECD 0.4~2.5 mm, 최고 피로강도·경제적 양산. 단, 입계산화(IGO) 및 열변형 발생\n' +
      '• 진공 저압 침탄 (LPC — Low Pressure Carburizing + 고압 N2/He 가스 냉각): 산소 차단으로 IGO 0 μm(청정 표면), 침탄 변형 30~50% 저감, EV 감속기·고정밀 기어 대세\n' +
      '• 프레스 퀜칭 (Press Quenching): 대형 링기어·스파이럴 베벨 링기어를 전용 다이로 구속 냉각하여 진원도·평면도 변형 극소화\n' +
      '• 가스/플라즈마 질화 (Nitriding): 500~530°C 저온 처리(상변태 없음) → 열처리 변형 극소(무연삭 적용 가능), 60~65 HRC 얕은 경화층(0.2~0.6 mm), 내치 링기어·고정밀 축 최적\n' +
      '• 고주파 소입 (Induction Hardening): 50~58 HRC, 부분 선택 경화·저변형·고속 인라인 처리. 치홈까지 감싸는 컨투어(Contour) 또는 단일치(Tooth-by-Tooth) 소입 시 굽힘강도 대폭 향상\n\n' +
      '2. 후처리 강화 및 변형 제어 실무\n' +
      '• 쇼트피닝 (Shot Peening): 치뿌리 압축 잔류응력 부여 → 굽힘 피로강도 15~25% 향상 (이중 피닝 시 표면조도 개선)\n' +
      '• 심냉처리 (Sub-zero): 잔류 오스테나이트 ≤ 20% 안정화 (AGMA 923-C22 Grade 2/3 충족)\n' +
      '• 전가공 보정: 로트별 열처리 전·후 ΔHT(MOP, 내경, 흔들림, f_Hα, f_Hβ) 데이터를 누적하여 호빙/셰이빙 전가공 목표치 역보정.',
    htmlPages: [
      makeSlidePage(
        'mfg-heat-treatment-p1',
        '기어 열처리 · 표면경화 공법 비교표',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 열처리 · 표면경화 공법 비교 및 변형 제어 (AGMA 2004 / 923 연계)</h2>
  <table style="width:100%;border-collapse:collapse;font-size:11.2px;margin-bottom:10px;">
    <thead>
      <tr style="background:#1e293b;color:#ffffff;">
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;">열처리 공법</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;">표면 경도</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;">유효경화깊이</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:center;">변형 정도</th>
        <th style="padding:6px 7px;border:1px solid #cbd5e1;text-align:left;">핵심 장단점 및 대표 적용</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>가스 침탄 (유냉)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">58~62 HRC</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.4~2.5 mm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">큼 (후연삭)</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">최고 피로강도·저비용 표준, 입계산화(IGO)·비틀림 풀림 주의</td>
      </tr>
      <tr style="background:#eff6ff;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>진공 저압 침탄 (LPC)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">58~62 HRC</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.4~2.0 mm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>중소 (30~50%↓)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">고압 가스 냉각 · <strong>IGO Zero</strong> · 균일 침탄 → EV 감속기 대세</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>가스/플라즈마 질화</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">60~65 HRC</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.2~0.6 mm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;"><strong>극소 (무연삭)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">500~530°C 저온 처리 · 내치 링기어/정밀축 최적 (고충격 한계)</td>
      </tr>
      <tr>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>고주파 소입 (컨투어)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">50~58 HRC</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">0.8~4.0 mm</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">작음~중간</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">국부 선택 경화·인라인 고속화 · 대형기어/스플라인 축</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:5px 7px;border:1px solid #cbd5e1;"><strong>조질 (Through-Hard)</strong></td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">28~38 HRC</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">전체 단면</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;text-align:center;">가공 전 완료</td>
        <td style="padding:5px 7px;border:1px solid #cbd5e1;">열처리 후 절삭 가능(연삭 불필요) · 저원가 일반 산업용</td>
      </tr>
    </tbody>
  </table>
  <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px 12px;font-size:11.5px;line-height:1.55;">
    <strong>변형 제어 및 후강화 핵심</strong>: <strong>프레스 퀜칭</strong>(링/베벨 진원도 구속) · <strong>쇼트피닝</strong>(치뿌리 굽힘 피로강도 +15~25%) · <strong>심냉처리</strong>(잔류 오스테나이트 저감) · 모델링 탭 [열처리 변화량] ΔHT 누적 데이터로 전가공 치두께·비틀림각 사전 역보정.
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
  {
    id: 'mfg-metrology-qc',
    groupName: '6. 열처리 · 표면강화 및 공정 검사',
    title: '기어 공정 검사 및 품질 관리 체계 (MOP/Wk · CMM · 양면물림 · EOL NVH)',
    content:
      '1. 공정 단계별 핵심 검사 항목\n' +
      '• 황삭/전가공 직후 (현장 인프로세스):\n' +
      '  - 걸치기 이두께(Span W_k): 외경 공차 무관, 헬리컬 기어 신속 관리\n' +
      '  - 오버핀(MOP / M_Re) & 비트윈핀(MBP / M_Ri): 좁은 치폭·소잇수 피니언·내치 스플라인 필수 (외치 기어 d_p≈1.728m, 외치 스플라인 1.92m, 내치 스플라인 1.44m)\n' +
      '• 열처리 직후:\n' +
      '  - 표면/심부 경도, 유효경화깊이(ECD @ 550 HV), 미세조직(잔류오스테나이트·탄화물·IGO — AGMA 923-C22)\n' +
      '  - 열처리 변형량(ΔHT): 내경 수축/타원도, MOP 변화, 치선 풀림(f_Hβ), 흔들림(F_r) 로트 모니터링\n' +
      '• 경질 정삭 후 (최종 출하 검사):\n' +
      '  - 전용 기어 측정기(GMM) / CMM: ISO 1328-1 치형(F_α, f_Hα, f_fα), 치선(F_β, f_Hβ, f_fβ), 피치(f_p, F_p), 흔들림(F_r)\n' +
      '  - 양면 물림 시험 (Double-Flank Roll Test — ISO 1328-2:2020): 양산 100% 전수 타흔(Nick)·버(Burr)·편심 검출\n' +
      '  - 연삭 소손 검사: ISO 14104 나이탈 에칭(파괴/샘플) + 바크하우젠 노이즈(비파괴 전수)\n' +
      '  - 단면 물림(Single-Flank) 전달오차(TE) 및 EOL 음향/진동(ISO 8579-1 / ISO 20816-9) 검사.',
    htmlPages: [
      makeSlidePage(
        'mfg-metrology-qc-p1',
        '기어 공정별 품질 검사 및 측정 관리 체계',
        `<div style="font-family:sans-serif;color:#0f172a;">
  <h2 style="margin:0 0 10px 0;font-size:18px;font-weight:800;color:#1e3a8a;border-bottom:2px solid #2563eb;padding-bottom:6px;">기어 제조 단계별 공정 검사 체계 (In-Process → Heat Treatment → Final QC)</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;font-size:11.5px;line-height:1.58;">
    <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#0f172a;">STEP 1. 치절 직후 (Soft)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>걸치기 (W_k)</strong>: 외경 오차 무관, 호빙 직후 현장 즉시 측정</li>
        <li><strong>오버핀/비트윈핀 (MOP/MBP)</strong>: 내치·소잇수·좁은 치폭 필수 (d_p: 1.728m / 1.92m / 1.44m)</li>
        <li><strong>초물 CMM</strong>: f_Hα·f_Hβ·프로튜버런스 형상 및 연삭 여유 확인</li>
      </ul>
    </div>
    <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#92400e;">STEP 2. 열처리 직후 (HT)</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>금속조직·경도</strong>: 표면 58~62 HRC, 심부 30~42 HRC, ECD(550 HV), AGMA 923 청정·IGO 확인</li>
        <li><strong>변형 측정 (ΔHT)</strong>: 내경 타원·수축, MOP 증감, 헬리컬 비틀림 풀림</li>
        <li><strong>비파괴(MT/UT)</strong>: 열처리 균열 및 소재 내부 결함 검출</li>
      </ul>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:11px;">
      <h3 style="margin:0 0 6px 0;font-size:13px;color:#1d4ed8;">STEP 3. 정삭 후 최종 QC</h3>
      <ul style="margin:0;padding-left:15px;">
        <li><strong>GMM / CMM</strong>: ISO 1328-1 치형·치선·피치·흔들림 및 Ease-off</li>
        <li><strong>양면 물림 (100%)</strong>: ISO 1328-2 F_i''/f_i'' 타흔·버 전수 선별</li>
        <li><strong>연삭 소손</strong>: ISO 14104 나이탈 에칭 / 바크하우젠 노이즈</li>
        <li><strong>NVH / TE</strong>: 단면물림 전달오차(TE) 및 EOL 소음·진동 검사</li>
      </ul>
    </div>
  </div>
</div>`
      ),
    ],
    updatedAt: NOW,
  },
];

function isUntouchedLegacyMfgItem(item: NoteItem): boolean {
  const legacyTitle = LEGACY_MFG_TITLES[item.id];
  if (!legacyTitle) return false;
  const hasCustomImage = Boolean(item.imageUrl || item.imageId);
  const hasCustomSlides = Array.isArray(item.htmlPages) && item.htmlPages.length > 0;
  const hasCustomGroup = Boolean((item.groupName || '').trim() && item.groupName !== '기본 그룹');
  return !hasCustomImage && !hasCustomSlides && !hasCustomGroup && item.title.trim() === legacyTitle;
}

/**
 * Safely merges the comprehensive Gear Manufacturing Methods catalog into an existing mfgItems list:
 * - Preserves 100% of custom user items and any edited legacy items untouched
 * - Replaces untouched original 3 boilerplate items seamlessly to prevent redundant overlap
 * - Appends all missing built-in manufacturing process guides without duplicates
 */
export function syncBuiltInMfgItems(currentItems: NoteItem[]): {
  items: NoteItem[];
  addedCount: number;
  hasChanges: boolean;
} {
  const preserved: NoteItem[] = [];
  let removedUntouchedLegacy = 0;

  currentItems.forEach((item) => {
    if (isUntouchedLegacyMfgItem(item)) {
      removedUntouchedLegacy += 1;
      return;
    }
    preserved.push(item);
  });

  const existingIds = new Set(preserved.map((it) => it.id));
  const missing = DEFAULT_MFG_ITEMS.filter((def) => !existingIds.has(def.id));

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
