export type MainMenuKey = 'BASIC' | 'MFG' | 'SIM' | 'REF' | 'SET';

export type NavGroupKey = 'WORK' | 'DOCS' | 'EXPORT' | 'SETTINGS';

export type MfgSubTab = 'drawing' | 'production';

export type SimSubTab = 'summary' | 'parts' | 'design' | 'tool' | 'heat' | 'comp';

export type RefSubTab = 'class' | 'standard';

export type SetSubTab =
  | 'screen-export'
  | 'export'
  | 'data'
  | 'github'
  | 'master'
  | 'display'
  | 'password'
  | 'account'
  // Legacy fine-grained keys (mapped under master / display)
  | 'projects'
  | 'modules'
  | 'parts'
  | 'lines'
  | 'shapes'
  | 'color'
  | 'ci'
  | 'slides';

export type GearDiameterLineKey =
  | 'pcd'
  | 'bcd'
  | 'rootDia'
  | 'tif'
  | 'sap'
  | 'outerDia'
  | 'tipDia'
  | 'overPin'
  | 'spanWk'
  | 'simulationBase'
  | 'simulation';

export type GearFeatureFocusKey =
  | Exclude<GearDiameterLineKey, 'simulation' | 'simulationBase'>
  | 'ca'
  | 'cb'
  | 'profileCrown'
  | 'leadCrown';

export type DiameterLinePattern = 'solid' | 'dashed' | 'dotted' | 'dashdot';

export interface DiameterLineStyle {
  color: string;
  width: number;
  pattern: DiameterLinePattern;
  visible: boolean;
}

export type DiameterLineStyleMap = Record<GearDiameterLineKey, DiameterLineStyle>;

export interface GitHubUserSummary {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

export interface GitHubStatusResponse {
  oauthConfigured: boolean;
  serverTokenConfigured: boolean;
  connected: boolean;
  mode: 'oauth' | 'env' | null;
  user: GitHubUserSummary | null;
  authError?: string | null;
  oauthHint?: string | null;
  appUrl: string;
  callbackUrl: string;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
  updatedAt: string;
}

export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  htmlUrl: string;
}

export interface GitHubTargetConfig {
  owner: string;
  repo: string;
  branch: string;
  path: string;
}

export interface GitHubPagesStatusResponse {
  enabled: boolean;
  url: string;
  status: string | null;
  branch: string | null;
  path: string | null;
  isPrivateRepo?: boolean;
}

export interface GitHubPagesDeployResult {
  ok: boolean;
  pagesUrl: string;
  branch: string;
  commitSha: string | null;
  commitUrl: string | null;
  filesCount: number;
  pagesEnabled: boolean;
  pagesNotice?: string | null;
}

export type GearType = '인볼루트' | '스플라인(EX)' | '스플라인(IN)' | '베벨기어';

export type ExportFormat = 'PDF' | 'PPT' | 'EXCEL' | 'HTML_REPORT' | 'HTML_APP';

export type NoteSlideSize = '16:9' | '4:3';

export interface NoteSlidePage {
  id: string;
  title?: string;
  html: string;
}

export interface NoteItem {
  id: string;
  groupName?: string;
  title: string;
  imageId?: string;
  imageUrl?: string;
  content: string;
  htmlPages?: NoteSlidePage[];
  slideSize?: NoteSlideSize;
  updatedAt: string;
}

export interface GearFineTuneSpecs {
  gearDepth?: number;      // h (mm)
  addendum?: number;       // ha (mm)
  dedendum?: number;       // hf (mm)
  outerDia?: number;       // 수정경 / OD (mm)
  rootDia?: number;        // 치저경 df (mm)
  tipDia?: number;         // TIP Dia da (mm)
  tif?: number;            // True Involute Form diameter (mm)
  sap?: number;            // SAP / Form dia (Start of Active Profile / Form Diameter, mm)
  ca?: number;             // 치형 수정량 Ca (mm)
  cb?: number;             // 치선 수정량 Cb (mm)
  profileCrown?: number;   // 프로파일 크라운 Cα (mm)
  leadCrown?: number;      // 리드 크라운 Cβ (mm)
  overPin?: number;        // 오버핀 / 핀간 측정값 M (mm)
  spanWk?: number;         // 걸치기 이두께 Wk (mm)
  toothThickness?: number; // 기준원 이두께 s (내치 스플라인은 이홈폭 e 저장, mm)
  circularSpaceThickness?: number; // 기준원 이홈폭 Circular Space Thickness e = p - s (mm)
  measurePinDia?: number;  // 측정 기준핀 직경 dp (mm)
}

export interface GearToleranceRange {
  min?: string; // 최소값 / 하한 공차
  max?: string; // 최대값 / 상한 공차
}

export type GearFineTuneTolerances = Partial<Record<keyof GearFineTuneSpecs, GearToleranceRange>>;

export interface BevelGearSpecs {
  summaryNo?: string;               // SUMMARY N (e.g. "SEE NOTE 18")
  handOfSpiral?: 'RH' | 'LH';       // HAND OF SPIRAL (우비틀림 RH / 좌비틀림 LH)
  faceWidthTol?: string;            // FACE WIDTH tolerance (e.g. "±0.100")
  pitchAngleDeg?: number;           // PITCH ANGLE βx / δ override (deg)
  rootAngleDeg?: number;            // ROOT ANGLE γx / δf override (deg)
  faceAngleDeg?: number;            // FACE ANGLE OF BLANK αx / δa override (deg)
  outerConeDistance?: number;       // OUTER CONE DISTANCE Px / Re override (mm)
  outsideDiameter?: number;         // OUTSIDE DIAMETER Nx / da override (mm)
  backlashMin?: number;             // CONTRIBUTION TO NORMAL BACKLASH min (mm)
  backlashMax?: number;             // CONTRIBUTION TO NORMAL BACKLASH max (mm)
  normalChordalThickness?: number;  // NORMAL CHORDAL THICKNESS AT MEAN FACE smn (mm)
  cutterRadius?: number;            // CUTTER AND GRINDING WHEEL RADIUS rc
  cutterRadiusUnit?: 'inch' | 'mm';
  minWheelEdgeRadius?: number;      // MINIMUM GRINDING WHEEL EDGE RADIUS
  minWheelEdgeRadiusUnit?: 'inch' | 'mm';
  // Tolerances on both flanks with ref to datums
  datumRef?: string;                // DATUMS (e.g. "A - B AND C")
  maxAdjacentSpacingError?: number; // MAX SPACING ERROR BETWEEN ADJACENT TEETH (mm)
  maxOperatingSpacingError?: number;// MAX OPERATING SPACING ERROR (mm)
  toothFlanksFormTol?: string;      // TOOTH FLANKS FORM TOLERANCE (e.g. "SEE TABLE AND NOTE 18")
  maxProfileErrorAdjacent?: number; // MAX PROFILE ERROR BETWEEN ADJACENT POINTS (mm)
}

export interface GearDesignSpecs {
  module: number;        // m (mm)
  teeth: number;         // z
  pressureAngle: number; // alpha (deg)
  helixAngle: number;    // beta (deg, 0 for spur; mean spiral angle βm for bevel)
  profileShift: number;  // x
  faceWidth: number;     // b (mm)
  addendumCoef: number;  // ha* (default 1.0, spline 0.5 or 0.8)
  dedendumCoef: number;  // hf* (default 1.25, spline 0.7 or 0.9)
  backlash: number;      // jt (mm)
  boreDiameter: number;  // inner shaft / outer housing diameter (mm)
  // Bevel specific
  mateTeeth: number;     // z2 for bevel pair
  shaftAngle: number;    // Sigma (deg, usually 90)
  bevelSpecs?: BevelGearSpecs;
  // Spline / Root Fillet specific
  splineRootType: 'Fillet Root' | 'Flat Root';
  filletRootRadius?: number; // 이뿌리 필렛 반경 rf (mm)
  // Fine-tuning nominal overrides & tolerances (기어 세부 조정)
  fineTune?: GearFineTuneSpecs;
  fineTuneTolerances?: GearFineTuneTolerances;
}

export interface HeatTreatmentEntry {
  id: string;
  batchNo?: string;
  changeNote?: string;
  pinGroup?: string;
  groupName?: string;
  pinNo?: string;
  customPinNo?: boolean;
  pinX?: number;
  pinY?: number;
  pinTargetX?: number;
  pinTargetY?: number;
  pinAlert?: boolean;
  label: string;
  unit: 'mm' | 'μm';
  requiredSpec?: string;
  beforeHT: number | '';
  afterHT: number | '';
  afterMachining: number | '';
  imageId?: string;
  imageUrl?: string;
}

export interface CompensationEntry {
  id: string;
  label: string;
  mode: 'pin_to_thickness' | 'thickness_to_mop' | 'mop_to_pin';
  pinDiaMm: number;
  toothThicknessMm: number;
  mopMm: number;
  note: string;
  updatedAt: string;
}

export type RotationDirection = '' | 'CW' | 'CCW' | '양방향';

export interface PartIOConnection {
  target?: string;      // 연결 부품/축 (예: "구동 모터 축", "2단 종동 기어")
  rpm?: string;         // 회전수 (예: "3,000 RPM")
  torque?: string;      // 토크 (예: "250 Nm")
  power?: string;       // 출력 (예: "78.5 kW")
  direction?: RotationDirection;
  note?: string;        // 비고 (예: "스플라인 결합", "감속비 3.2:1")
}

export type PartIORole = 'INPUT' | 'OUTPUT';

export interface PartIOInfo {
  role?: PartIORole;
  input?: PartIOConnection;
  output?: PartIOConnection;
}

export interface GearElement {
  id: string;
  label: string;        // 부품 내 개별 기어 이름 (예: "기어 1", "입력 스플라인", "1단 헬리컬")
  gearType: GearType;
  specs: GearDesignSpecs;
}

export type ToolProcessType = 'GENERATING' | 'FORM' | 'BEVEL_FORM';

export type HobCutType = 'finishing' | 'roughing';
export type GeneratingToolKind = 'HOB' | 'SHP' | 'SKYVING';
export type ShaperCutterType = 'disc' | 'shank' | 'bell';

export interface ToolLinkedGearSnapshot {
  partId: string;
  partNumber?: string;
  gearName: string;
  elementId: string;
  elementLabel: string;
  gearType: GearType;
  module: number;
  teeth: number;
  pressureAngle: number;
  helixAngle: number;
  profileShift: number;
  faceWidth: number;
  pitchDia: number;
  outerDia: number;
  rootDia: number;
  baseDia: number;
  tifDia: number;
  toothThickness: number;
  measurePinDia: number;
}

export interface HobToolSpecs {
  generatingKind?: GeneratingToolKind; // 창성 공구 종류: 'HOB' | 'SHP' | 'SKYVING'
  cutType: HobCutType;             // 완성('finishing') | 황삭('roughing')
  stockPerFlank: number;           // 황삭 시 편측 정삭량 STOCK (mm)
  module: number;                  // 호브 모듈 mn (mm)
  pressureAngle: number;           // 호브 압력각 αn (deg)
  outerDia: number;                // 호브 외경 Da (mm)
  boreDia: number;                 // 호브 내경 / 아버경 db (mm)
  hobLength: number;               // 호브 전장 L / 셰이퍼 폭 (mm)
  starts: number;                  // 호브 줄수 z0
  gashes: number;                  // 호브 홈수 (플룻 수)
  hand: 'RH' | 'LH';               // 비틀림 방향
  leadAngle: number;               // 리드각 γ0 (deg)
  hobAddendum: number;             // 호브 치끝 높이 ha0 (기어 치저 생성, mm)
  hobDedendum: number;             // 호브 치뿌리 높이 hf0 (mm)
  tipRadius: number;               // 호브 치끝 R ρa0 (mm)
  hobToothThickness: number;       // 호브 기준 치두께 s0 (mm)
  protuberance: number;            // 프로튜버런스 돌출량 (황삭 선택, mm)
  protuberanceHeight: number;      // 프로튜버런스 높이 (mm)
  radialShift: number;             // 추가 반경방향 절입 보정 ΔE (mm, +는 얕게, -는 깊게)
  autoSyncThickness?: boolean;     // STOCK 변경 시 호브 치두께 자동 연동 여부
  // Gear Shaper (SHP) 전용 사양 (DIN 1825 디스크형 / DIN 1828 생크형 / DIN 1826 벨형)
  shaperCutterType?: ShaperCutterType; // 커터 형식: 'disc'(디스크형) | 'shank'(생크형) | 'bell'(벨형)
  shaperTeeth?: number;                // 셰이퍼 커터 잇수 z0
  shaperTopAngle?: number;             // 상면 경사각 / 경사여유각 (deg, 기본 5.0°)
  shaperSideClearance?: number;        // 측면 여유각 (deg, 기본 2.0°)
  shaperReliefStroke?: number;         // 복귀 행정 반경 후퇴량 (mm, 기본 0.5)
  passes?: number;                     // 등면적 분할 절입 패스 수 (가공검토)
}

export type FormProcessKind = 'MILLING' | 'GRINDING' | 'BROACH';

export interface FormToolSpecs {
  processKind: FormProcessKind;    // 성형 밀링 | 성형 연삭 | 브로치
  cutType: HobCutType;             // 완성('finishing') | 황삭('roughing')
  stockPerFlank: number;           // 황삭 시 편측 정삭량 STOCK (mm)
  module: number;                  // 공구 모듈 m (mm)
  pressureAngle: number;           // 공구 압력각 α (deg)
  cutterOuterDia: number;          // 공구 외경 D (mm)
  boreDia: number;                 // 내경 / 아버경 d_b (mm)
  cutterWidth: number;             // 공구 폭 W (mm)
  flutes: number;                  // 날수 / 플룻 수 Z_c
  profileDepth: number;            // 성형 치형 깊이 h_c (mm)
  tipWidth: number;                // 선단폭 s_tip (mm)
  tipRadius: number;               // 선단 R r_tip (mm)
  radialInfeed: number;            // 절입 보정 ΔE (mm, +얕게 / -깊게)
  passes: number;                  // 분할 절입 패스 수
  autoSyncProfile?: boolean;       // STOCK / 기어 제원 변경 시 선단폭 자동 연동
}

export type BevelCutterMethod = 'FACE_MILLING' | 'FACE_HOBBING' | 'FORMATE';
export type BevelMemberType = 'PINION' | 'GEAR';
export type BevelPinionFlankMode = 'OB' | 'IB';

export interface BevelToolSpecs {
  memberType?: BevelMemberType;          // 피니언('PINION') | 기어('GEAR')
  pinionFlankMode?: BevelPinionFlankMode;// 피니언 Face Mill 시 OB(볼록면) | IB(오목면) 단면 가공
  cutterMethod: BevelCutterMethod;       // 페이스 밀링 | 페이스 호빙 | 포메이트
  cutType: HobCutType;                   // 완성('finishing') | 황삭('roughing')
  stockPerFlank: number;                 // 황삭 시 편측 정삭량 STOCK (mm)
  cutterRadius: number;                  // 기준 커터 반경 rc (mm)
  obCutterRadius?: number;               // 피니언 OB 전용 커터 반경 rc_OB (mm)
  ibCutterRadius?: number;               // 피니언 IB 전용 커터 반경 rc_IB (mm)
  bladeGroups: number;                   // 블레이드 그룹 수 Nb
  innerBladeAngle: number;               // 내측 블레이드 압력각 αi / IB (deg)
  outerBladeAngle: number;               // 외측 블레이드 압력각 αo / OB (deg)
  pointWidth: number;                    // 블레이드 선단폭 Pw (mm)
  edgeRadius: number;                    // 블레이드 코너 R re (mm)
  cuttingDepth: number;                  // 절삭 전치높이 hw (mm)
  spiralAngle: number;                   // 평균 스파이럴각 βm (deg)
  handOfSpiral: 'RH' | 'LH';             // 스파이럴 방향
  pitchConeAngle: number;                // 피치원추각 δ (deg)
  rootConeAngle: number;                 // 치저원추각 δf (deg)
  outerConeDistance: number;             // 외측 원추거리 Re (mm)
  faceWidth: number;                     // 치폭 b (mm)
  radialOffset: number;                  // 기준 절입 보정 ΔE (mm)
  obRadialOffset?: number;               // 피니언 OB 절입 보정 ΔE_OB (mm)
  ibRadialOffset?: number;               // 피니언 IB 절입 보정 ΔE_IB (mm)
  autoSyncBlade?: boolean;               // STOCK 변경 시 선단폭 자동 연동
}

export interface ToolDesignEntry {
  id: string;
  toolType: ToolProcessType;
  toolName: string;
  toolCode?: string;
  elementId: string;
  linkedGear: ToolLinkedGearSnapshot;
  appliedParts?: ToolLinkedGearSnapshot[];
  hobSpecs?: HobToolSpecs;
  formSpecs?: FormToolSpecs;
  bevelSpecs?: BevelToolSpecs;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GearPart {
  id: string;
  project: string;
  moduleName: string;
  partNumber?: string;
  gearName: string;
  gearType: GearType;
  specs: GearDesignSpecs;
  subGears?: GearElement[];
  ioInfo?: PartIOInfo;
  excludedFromReview?: boolean;
  isSample?: boolean;
  toolNote: string;
  toolDesigns?: ToolDesignEntry[];
  productImageId?: string;
  productImageUrl?: string;
  heatImageId?: string;
  heatImageUrl?: string;
  heatDeltaToleranceMm?: number;
  heatDeltaToleranceUm?: number;
  heatEntries: HeatTreatmentEntry[];
  compEntries: CompensationEntry[];
  createdAt: string;
}

export interface RefItem {
  id: string;
  code: string;
  title: string;
  category: string;
  content: string;
  updatedAt: string;
}

export interface ShapeAsset {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  sourceMenu: string;
  createdAt: string;
}

export interface NamedOption {
  id: string;
  name: string;
  description?: string;
}

export type SlideBackgroundPattern = 'none' | 'grid' | 'dots' | 'blueprint';

export interface SlideThemeSettings {
  backgroundColor: string;
  backgroundPattern: SlideBackgroundPattern;
  backgroundImageDataUrl?: string;
  backgroundImageOpacity?: number;
  headerBgColor: string;
  headerTextColor: string;
  showHeaderBar: boolean;
  showAccentBar: boolean;
  showFooter: boolean;
  footerText?: string;
  defaultSlideSize?: NoteSlideSize;
}

export type PinBadgeShape = 'circle' | 'rounded' | 'square' | 'diamond';
export type PinBadgeSize = 'sm' | 'md' | 'lg';
export type PinLeaderStyle = 'solid' | 'dashed';

export interface PinStyleSettings {
  badgeShape: PinBadgeShape;
  badgeSize: PinBadgeSize;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  leaderColor: string;
  alertColor: string;
  leaderStyle: PinLeaderStyle;
  leaderWidth: number;
  showLeaderDot: boolean;
  showLeaderHalo: boolean;
}

export interface AppSettings {
  accentColor: string;
  darkMode: boolean;
  ciLogoDataUrl: string;
  ciName: string;
  showCiInHeader: boolean;
  bannerDataUrl?: string;
  showBanner?: boolean;
  password: string;
  requirePasswordOnEdit: boolean;
  diameterLineStyles?: DiameterLineStyleMap;
  slideSettings?: SlideThemeSettings;
  pinStyleSettings?: PinStyleSettings;
}

export interface AppData {
  basicItems: NoteItem[];
  mfgItems: NoteItem[];
  gears: GearPart[];
  refItems: RefItem[];
  projects: NamedOption[];
  modules: NamedOption[];
  shapes: ShapeAsset[];
  settings: AppSettings;
}

export interface MasterSearchResult {
  id: string;
  menu: MainMenuKey;
  subTab?: SimSubTab | SetSubTab;
  itemId: string;
  title: string;
  subtitle: string;
  snippet: string;
}
