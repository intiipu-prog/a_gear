import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Eye,
  Plus,
  RotateCcw,
  Sliders,
  X,
  XCircle,
} from 'lucide-react';
import {
  BevelToolSpecs,
  FormToolSpecs,
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  HobToolSpecs,
  ToolDesignEntry,
} from '../types/gear';
import { calculateGearMetrics } from '../utils/gearMath';
import { createDefaultGearSpecs, getPartGearElements } from '../utils/gearPartHelpers';
import {
  BevelSimulationResult,
  FormSimulationResult,
  simulateBevelCutting,
  simulateFormCutting,
} from '../utils/formBevelSimulation';
import {
  HobSimulationResult,
  Point2D,
  simulateHobGeneration,
} from '../utils/hobSimulation';
import { CalcNumberInput } from './CalcNumberInput';

interface ToolApplyOtherGearModalProps {
  isOpen: boolean;
  tool: ToolDesignEntry;
  hobSpecs?: HobToolSpecs | null;
  formSpecs?: FormToolSpecs | null;
  bevelSpecs?: BevelToolSpecs | null;
  gears: GearPart[];
  currentPartId: string;
  currentElementId: string;
  onRegisterAppliedPart?: (part: GearPart, element: GearElement) => void;
  onClose: () => void;
}

interface TargetGearCandidate {
  key: string;
  part: GearPart;
  element: GearElement;
  label: string;
  isPrimaryLinked: boolean;
}

type InputSourceMode = 'registered' | 'custom';
type ProfileZoomMode = 'space' | 'root' | 'full';

const GEAR_TYPE_OPTIONS: GearType[] = ['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어'];

function formatSigned3(val: number): string {
  if (!Number.isFinite(val)) return '-';
  const clean = Math.abs(val) < 1e-6 ? 0 : val;
  return `${clean > 0 ? '+' : ''}${clean.toFixed(3)}`;
}

function toSvgPath(points: Point2D[], close = false): string {
  if (!points || points.length === 0) return '';
  const cmds = points.map(
    (p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`
  );
  return close ? `${cmds.join(' ')} Z` : cmds.join(' ');
}

function rackToGear(pt: Point2D, rp: number, phi: number): Point2D {
  const u = pt.x + rp * phi;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  return {
    x: u * c - pt.y * s,
    y: u * s + pt.y * c,
  };
}

function cloneSpecs(s: GearDesignSpecs): GearDesignSpecs {
  return {
    ...s,
    bevelSpecs: s.bevelSpecs ? { ...s.bevelSpecs } : undefined,
  };
}

export const ToolApplyOtherGearModal: React.FC<ToolApplyOtherGearModalProps> = ({
  isOpen,
  tool,
  hobSpecs,
  formSpecs,
  bevelSpecs,
  gears,
  currentPartId,
  currentElementId,
  onRegisterAppliedPart,
  onClose,
}) => {
  const candidates = useMemo<TargetGearCandidate[]>(() => {
    const list: TargetGearCandidate[] = [];
    gears.forEach((part, partIdx) => {
      const elements = getPartGearElements(part);
      elements.forEach((el, idx) => {
        const isPrimaryLinked = part.id === currentPartId && el.id === currentElementId;
        const partTag = part.partNumber ? `[${part.partNumber}] ` : '';
        const elTag = elements.length > 1 ? ` · #${idx + 1} ${el.label}` : '';
        list.push({
          key: `${part.id}::${el.id}`,
          part,
          element: el,
          label: `${partIdx + 1}. ${partTag}${part.gearName}${elTag} (${el.gearType}, m=${el.specs.module}, z=${el.specs.teeth})`,
          isPrimaryLinked,
        });
      });
    });
    return list;
  }, [gears, currentPartId, currentElementId]);

  const pickDefaultCandidate = useMemo<TargetGearCandidate | null>(() => {
    if (candidates.length === 0) return null;
    const toolModule =
      tool.toolType === 'GENERATING'
        ? hobSpecs?.module
        : tool.toolType === 'FORM'
        ? formSpecs?.module
        : tool.linkedGear.module;

    const others = candidates.filter((c) => !c.isPrimaryLinked);
    if (others.length > 0) {
      // Prefer another gear with matching type & module
      const bestMatch = others.find((c) => {
        const typeMatch =
          tool.toolType === 'BEVEL_FORM'
            ? c.element.gearType === '베벨기어'
            : c.element.gearType !== '베벨기어';
        const modMatch =
          toolModule !== undefined &&
          Math.abs((c.element.specs.module || 0) - toolModule) < 0.01;
        return typeMatch && modMatch;
      });
      if (bestMatch) return bestMatch;

      const typeOnlyMatch = others.find((c) =>
        tool.toolType === 'BEVEL_FORM'
          ? c.element.gearType === '베벨기어'
          : c.element.gearType !== '베벨기어'
      );
      return typeOnlyMatch || others[0];
    }
    return candidates[0];
  }, [candidates, tool.toolType, tool.linkedGear.module, hobSpecs?.module, formSpecs?.module]);

  const [sourceMode, setSourceMode] = useState<InputSourceMode>('registered');
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [targetGearType, setTargetGearType] = useState<GearType>('인볼루트');
  const [targetSpecs, setTargetSpecs] = useState<GearDesignSpecs>(() =>
    createDefaultGearSpecs('인볼루트')
  );
  const [customGearName, setCustomGearName] = useState<string>('임시 검토 기어');
  const [radialShiftOverride, setRadialShiftOverride] = useState<number>(0);
  const [zoomMode, setZoomMode] = useState<ProfileZoomMode>('space');
  const [showToolOverlay, setShowToolOverlay] = useState<boolean>(true);
  const [hobRollRatio, setHobRollRatio] = useState<number>(0); // -1 .. +1
  const [registeredNotice, setRegisteredNotice] = useState<string>('');

  // Initialize state whenever modal opens or tool switches
  useEffect(() => {
    if (!isOpen) return;
    const initShift =
      tool.toolType === 'GENERATING'
        ? hobSpecs?.radialShift ?? 0
        : tool.toolType === 'FORM'
        ? formSpecs?.radialInfeed ?? 0
        : bevelSpecs?.radialOffset ?? 0;
    setRadialShiftOverride(Number.isFinite(initShift) ? initShift : 0);
    setZoomMode('space');
    setShowToolOverlay(true);
    setHobRollRatio(0);
    setRegisteredNotice('');

    if (pickDefaultCandidate) {
      setSourceMode('registered');
      setSelectedKey(pickDefaultCandidate.key);
      setTargetGearType(pickDefaultCandidate.element.gearType);
      setTargetSpecs(cloneSpecs(pickDefaultCandidate.element.specs));
    } else {
      setSourceMode('custom');
      const fallbackType: GearType =
        tool.toolType === 'BEVEL_FORM' ? '베벨기어' : '인볼루트';
      const base = createDefaultGearSpecs(fallbackType);
      const toolM =
        tool.toolType === 'GENERATING'
          ? hobSpecs?.module ?? tool.linkedGear.module
          : tool.toolType === 'FORM'
          ? formSpecs?.module ?? tool.linkedGear.module
          : tool.linkedGear.module;
      const toolAlpha =
        tool.toolType === 'GENERATING'
          ? hobSpecs?.pressureAngle ?? tool.linkedGear.pressureAngle
          : tool.toolType === 'FORM'
          ? formSpecs?.pressureAngle ?? tool.linkedGear.pressureAngle
          : tool.linkedGear.pressureAngle;
      setTargetGearType(fallbackType);
      setTargetSpecs({
        ...base,
        module: toolM || base.module,
        pressureAngle: toolAlpha || base.pressureAngle,
      });
    }
  }, [isOpen, tool.id, pickDefaultCandidate, hobSpecs, formSpecs, bevelSpecs, tool.toolType, tool.linkedGear.module, tool.linkedGear.pressureAngle]);

  // Escape & body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.key === selectedKey) || null,
    [candidates, selectedKey]
  );

  const handleSelectRegistered = (key: string) => {
    setSelectedKey(key);
    setRegisteredNotice('');
    const found = candidates.find((c) => c.key === key);
    if (found) {
      setTargetGearType(found.element.gearType);
      setTargetSpecs(cloneSpecs(found.element.specs));
    }
  };

  const handleSwitchSourceMode = (mode: InputSourceMode) => {
    setSourceMode(mode);
    setRegisteredNotice('');
    if (mode === 'registered' && selectedCandidate) {
      setTargetGearType(selectedCandidate.element.gearType);
      setTargetSpecs(cloneSpecs(selectedCandidate.element.specs));
    }
  };

  const handleResetTargetSpecs = () => {
    if (sourceMode === 'registered' && selectedCandidate) {
      setTargetGearType(selectedCandidate.element.gearType);
      setTargetSpecs(cloneSpecs(selectedCandidate.element.specs));
    } else {
      const def = createDefaultGearSpecs(targetGearType);
      const toolM =
        tool.toolType === 'GENERATING'
          ? hobSpecs?.module ?? tool.linkedGear.module
          : tool.toolType === 'FORM'
          ? formSpecs?.module ?? tool.linkedGear.module
          : tool.linkedGear.module;
      const toolA =
        tool.toolType === 'GENERATING'
          ? hobSpecs?.pressureAngle ?? tool.linkedGear.pressureAngle
          : tool.toolType === 'FORM'
          ? formSpecs?.pressureAngle ?? tool.linkedGear.pressureAngle
          : tool.linkedGear.pressureAngle;
      setTargetSpecs({ ...def, module: toolM || def.module, pressureAngle: toolA || def.pressureAngle });
    }
  };

  const patchTargetSpecs = (patch: Partial<GearDesignSpecs>) => {
    setTargetSpecs((prev) => ({ ...prev, ...patch }));
  };

  // True target gear metrics calculated directly from the target gear specs
  const targetMetrics = useMemo(
    () => calculateGearMetrics(targetGearType, targetSpecs),
    [targetGearType, targetSpecs]
  );

  // Effective tool specs with test radialShiftOverride applied
  const effectiveHob = useMemo<HobToolSpecs | null>(() => {
    if (tool.toolType !== 'GENERATING' || !hobSpecs) return null;
    return {
      ...hobSpecs,
      radialShift: radialShiftOverride,
    };
  }, [tool.toolType, hobSpecs, radialShiftOverride]);

  const effectiveForm = useMemo<FormToolSpecs | null>(() => {
    if (tool.toolType !== 'FORM' || !formSpecs) return null;
    return {
      ...formSpecs,
      radialInfeed: radialShiftOverride,
    };
  }, [tool.toolType, formSpecs, radialShiftOverride]);

  const effectiveBevel = useMemo<BevelToolSpecs | null>(() => {
    if (tool.toolType !== 'BEVEL_FORM' || !bevelSpecs) return null;
    return {
      ...bevelSpecs,
      radialOffset: radialShiftOverride,
      obRadialOffset: radialShiftOverride,
      ibRadialOffset: radialShiftOverride,
    };
  }, [tool.toolType, bevelSpecs, radialShiftOverride]);

  // Run machining simulation with this exact tool on the target gear
  const hobSim = useMemo<HobSimulationResult | null>(() => {
    if (!effectiveHob) return null;
    return simulateHobGeneration(effectiveHob, targetGearType, targetSpecs);
  }, [effectiveHob, targetGearType, targetSpecs]);

  const formSim = useMemo<FormSimulationResult | null>(() => {
    if (!effectiveForm) return null;
    return simulateFormCutting(effectiveForm, targetGearType, targetSpecs);
  }, [effectiveForm, targetGearType, targetSpecs]);

  const bevelSim = useMemo<BevelSimulationResult | null>(() => {
    if (!effectiveBevel) return null;
    return simulateBevelCutting(effectiveBevel, targetGearType, targetSpecs);
  }, [effectiveBevel, targetGearType, targetSpecs]);

  // Quick-solve radial shift buttons
  const handleSolveShiftForTargetOpd = () => {
    const isInternal = targetGearType === '스플라인(IN)';
    if (tool.toolType === 'GENERATING' && hobSpecs) {
      const mHob = Math.max(0.1, hobSpecs.module);
      const alphaRad = (Math.max(10, Math.min(45, hobSpecs.pressureAngle)) * Math.PI) / 180;
      const tanA = Math.max(0.05, Math.tan(alphaRad));
      const s0 = Math.max(0.2 * mHob, hobSpecs.hobToothThickness || (Math.PI * mHob) / 2);
      const xShift = Number(targetSpecs.profileShift) || 0;
      // External: s_n = pi*m - s0 + 2*(x*m + dE)*tanA; Internal: e_n = s0 - 2*(x*m + dE)*tanA
      const solved = isInternal
        ? (s0 - targetMetrics.toothThickness) / (2 * tanA) - xShift * mHob
        : (targetMetrics.toothThickness - (Math.PI * mHob - s0)) / (2 * tanA) - xShift * mHob;
      if (Number.isFinite(solved)) {
        setRadialShiftOverride(Math.max(-5, Math.min(5, Math.round(solved * 1000) / 1000)));
      }
    } else if (tool.toolType === 'FORM' && formSpecs) {
      const alphaRad = (Math.max(10, Math.min(45, formSpecs.pressureAngle)) * Math.PI) / 180;
      const tanA = Math.max(0.05, Math.tan(alphaRad));
      const effStock = formSpecs.cutType === 'roughing' ? Math.max(0, formSpecs.stockPerFlank) : 0;
      const solved = -effStock / tanA;
      setRadialShiftOverride(Math.max(-5, Math.min(5, Math.round(solved * 1000) / 1000)));
    } else if (tool.toolType === 'BEVEL_FORM' && bevelSpecs) {
      const targetDepth = (targetMetrics.addendum || targetSpecs.module) + (targetMetrics.dedendum || 1.25 * targetSpecs.module);
      const solved = (bevelSpecs.cuttingDepth || targetDepth) - targetDepth;
      setRadialShiftOverride(Math.max(-5, Math.min(5, Math.round(solved * 1000) / 1000)));
    }
  };

  const handleSolveShiftForTargetRoot = () => {
    const isInternal = targetGearType === '스플라인(IN)';
    if (tool.toolType === 'GENERATING' && hobSpecs) {
      const mHob = Math.max(0.1, hobSpecs.module);
      const betaDeg = Math.max(0, Math.min(45, Math.abs(Number(targetSpecs.helixAngle) || 0)));
      const cosBeta = Math.max(0.2, Math.cos((betaDeg * Math.PI) / 180));
      const z = Math.max(6, Math.round(Number(targetSpecs.teeth) || 20));
      const rpHob = ((mHob / cosBeta) * z) / 2;
      const xShift = Number(targetSpecs.profileShift) || 0;
      const ha0 = Math.max(0.2 * mHob, hobSpecs.hobAddendum || 1.25 * mHob);
      const targetRootR = targetMetrics.rootDiameter / 2;
      // External: rRoot = rp + x*m - ha0 + dE; Internal: rRoot = rp + x*m + ha0 - dE
      const solved = isInternal
        ? rpHob + xShift * mHob + ha0 - targetRootR
        : targetRootR - (rpHob + xShift * mHob - ha0);
      if (Number.isFinite(solved)) {
        setRadialShiftOverride(Math.max(-5, Math.min(5, Math.round(solved * 1000) / 1000)));
      }
    } else if (tool.toolType === 'FORM') {
      setRadialShiftOverride(0);
    } else if (tool.toolType === 'BEVEL_FORM' && bevelSpecs) {
      const targetDepth = (targetMetrics.addendum || targetSpecs.module) + (targetMetrics.dedendum || 1.25 * targetSpecs.module);
      const solved = (bevelSpecs.cuttingDepth || targetDepth) - targetDepth;
      setRadialShiftOverride(Math.max(-5, Math.min(5, Math.round(solved * 1000) / 1000)));
    }
  };

  // Engineering Suitability Verdict
  const evaluation = useMemo<{
    status: 'ok' | 'warn' | 'error';
    headline: string;
    checks: Array<{ level: 'ok' | 'warn' | 'error'; text: string }>;
  }>(() => {
    const checks: Array<{ level: 'ok' | 'warn' | 'error'; text: string }> = [];

    if (tool.toolType === 'GENERATING' && effectiveHob && hobSim) {
      const genKind = effectiveHob.generatingKind || 'HOB';
      if (targetGearType === '베벨기어') {
        checks.push({ level: 'error', text: `베벨기어는 ${genKind}(GENERATING) 공구로 가공할 수 없습니다.` });
      } else if (targetGearType === '스플라인(IN)' && genKind === 'HOB') {
        checks.push({ level: 'warn', text: '내치 스플라인(IN)은 외치 호브(HOB)가 아닌 SHP 또는 SKYVING 공구로 전환하여 가공 검토하세요.' });
      } else if (targetGearType === '스플라인(IN)') {
        checks.push({ level: 'ok', text: `${genKind} 창성 공구로 내치 스플라인(IN) 가공 가능` });
      }

      const modDiff = Math.abs(effectiveHob.module - targetSpecs.module);
      if (modDiff > 0.001) {
        checks.push({
          level: 'error',
          text: `모듈 불일치: 공구 m=${effectiveHob.module.toFixed(4)} ≠ 대상 기어 m=${targetSpecs.module.toFixed(4)} (차이 ${modDiff.toFixed(4)}mm)`,
        });
      } else {
        checks.push({
          level: 'ok',
          text: `모듈 일치 (m=${effectiveHob.module.toFixed(4)})`,
        });
      }

      const alphaDiff = Math.abs(effectiveHob.pressureAngle - targetSpecs.pressureAngle);
      if (alphaDiff > 0.05) {
        checks.push({
          level: 'error',
          text: `압력각 불일치: 공구 α=${effectiveHob.pressureAngle.toFixed(2)}° ≠ 대상 기어 α=${targetSpecs.pressureAngle.toFixed(2)}°`,
        });
      } else {
        checks.push({
          level: 'ok',
          text: `압력각 일치 (α=${effectiveHob.pressureAngle.toFixed(2)}°)`,
        });
      }

      if (hobSim.hasUndercut) {
        checks.push({
          level: 'warn',
          text: `언더컷(Undercut) 발생 주의: 약 ${hobSim.undercutAmount.toFixed(3)}mm 침식 (잇수/전위 또는 절입 재검토)`,
        });
      }

      const deltaRoot = hobSim.genRootDia - targetMetrics.rootDiameter;
      if (Math.abs(deltaRoot) > 0.15) {
        checks.push({
          level: 'warn',
          text: `치저경(df) 편차 ${formatSigned3(deltaRoot)}mm (${deltaRoot < 0 ? '과절삭/치저 깊음' : '절입 부족/치저 얕음'})`,
        });
      } else {
        checks.push({
          level: 'ok',
          text: `치저경(df) 편차 양호 (${formatSigned3(deltaRoot)}mm)`,
        });
      }

      const deltaOpd = hobSim.genOverPin - targetMetrics.overPinMeasurement;
      if (effectiveHob.cutType === 'finishing' && Math.abs(deltaOpd) > 0.05) {
        checks.push({
          level: 'warn',
          text: `완성 기준 OPD 편차 ${formatSigned3(deltaOpd)}mm → 절입 보정(ΔE)으로 조정 가능`,
        });
      } else if (effectiveHob.cutType === 'roughing') {
        const stock = hobSim.actualStockPerFlank;
        if (stock < -0.002) {
          checks.push({
            level: 'error',
            text: `황삭 과절삭 발생: 편측 여유 ${formatSigned3(stock)}mm (마감 여유 부족)`,
          });
        } else {
          checks.push({
            level: 'ok',
            text: `황삭 편측 가공여유 ${stock.toFixed(3)}mm 확보`,
          });
        }
      }

      if (hobSim.tipToothThickness < effectiveHob.module * 0.25) {
        checks.push({
          level: 'warn',
          text: `이끝 치두께(sa=${hobSim.tipToothThickness.toFixed(3)}mm)가 얇아 이끝 뾰족 현상 주의`,
        });
      }

      const requiredDepth = Math.abs(targetMetrics.tipDiameter - hobSim.genRootDia) / 2;
      if (effectiveHob.hobAddendum + effectiveHob.hobDedendum < requiredDepth + 0.15 * effectiveHob.module) {
        checks.push({
          level: 'warn',
          text: `공구 전치높이(${(effectiveHob.hobAddendum + effectiveHob.hobDedendum).toFixed(2)}mm)가 기어 이끝 간섭 여유 대비 부족할 수 있음`,
        });
      }
    } else if (tool.toolType === 'FORM' && effectiveForm && formSim) {
      if (targetGearType === '베벨기어') {
        checks.push({ level: 'error', text: '베벨기어는 원통형 FORM 공구와 호환되지 않습니다.' });
      }
      const modDiff = Math.abs(effectiveForm.module - targetSpecs.module);
      if (modDiff > 0.002) {
        checks.push({
          level: 'error',
          text: `모듈 불일치: 공구 m=${effectiveForm.module.toFixed(3)} ≠ 대상 기어 m=${targetSpecs.module.toFixed(3)}`,
        });
      } else {
        checks.push({ level: 'ok', text: `모듈 일치 (m=${effectiveForm.module.toFixed(3)})` });
      }

      const alphaDiff = Math.abs(effectiveForm.pressureAngle - targetSpecs.pressureAngle);
      if (alphaDiff > 0.05) {
        checks.push({
          level: 'error',
          text: `압력각 불일치: 공구 α=${effectiveForm.pressureAngle.toFixed(2)}° ≠ 대상 α=${targetSpecs.pressureAngle.toFixed(2)}°`,
        });
      } else {
        checks.push({ level: 'ok', text: `압력각 일치 (α=${effectiveForm.pressureAngle.toFixed(2)}°)` });
      }

      // Form cutter profile depends on teeth count!
      const teethDiff = Math.abs(tool.linkedGear.teeth - targetSpecs.teeth);
      if (teethDiff > 0) {
        checks.push({
          level: 'warn',
          text: `성형 공구 잇수 차이: 원설계 z=${tool.linkedGear.teeth} → 대상 z=${targetSpecs.teeth} (인볼루트 곡률 오차 확인 필요)`,
        });
      }

      if (effectiveForm.profileDepth < formSim.genWholeDepth) {
        checks.push({
          level: 'error',
          text: `공구 성형 깊이(${effectiveForm.profileDepth.toFixed(2)}mm) < 필요 전치높이(${formSim.genWholeDepth.toFixed(2)}mm)`,
        });
      }

      const deltaRoot = formSim.genRootDia - targetMetrics.rootDiameter;
      if (Math.abs(deltaRoot) > 0.15) {
        checks.push({ level: 'warn', text: `치저경(df) 편차 ${formatSigned3(deltaRoot)}mm` });
      }
    } else if (tool.toolType === 'BEVEL_FORM' && effectiveBevel && bevelSim) {
      if (targetGearType !== '베벨기어') {
        checks.push({ level: 'error', text: 'BEVEL 커터는 베벨기어 전용 공구입니다.' });
      }
      const bladeAngleDiff = Math.abs(
        bevelSim.activeBladeAngleDeg - targetSpecs.pressureAngle
      );
      if (bladeAngleDiff > 1.5) {
        checks.push({
          level: 'warn',
          text: `블레이드 각도(${bevelSim.activeBladeAngleDeg.toFixed(1)}°)와 대상 압력각(${targetSpecs.pressureAngle.toFixed(1)}°) 차이 ${bladeAngleDiff.toFixed(1)}°`,
        });
      } else {
        checks.push({
          level: 'ok',
          text: `블레이드 압력각 적합 (${bevelSim.activeBladeAngleDeg.toFixed(1)}° vs ${targetSpecs.pressureAngle.toFixed(1)}°)`,
        });
      }

      if (Math.abs(bevelSim.deltaWholeDepth) > 0.2) {
        checks.push({
          level: 'warn',
          text: `전치높이 편차 ${formatSigned3(bevelSim.deltaWholeDepth)}mm → 절입 보정으로 조정 필요`,
        });
      } else {
        checks.push({
          level: 'ok',
          text: `전치높이 편차 양호 (${formatSigned3(bevelSim.deltaWholeDepth)}mm)`,
        });
      }

      const toolRc = bevelSim.cutterRadiusMm;
      const targetMeanCone = bevelSim.meanConeDistance;
      if (toolRc < targetMeanCone * 0.55 || toolRc > targetMeanCone * 1.85) {
        checks.push({
          level: 'warn',
          text: `커터 반경(rc=${toolRc.toFixed(1)}mm)이 대상 평균 원추거리(Rm=${targetMeanCone.toFixed(1)}mm) 권장 범위(0.55~1.85×Rm) 외`,
        });
      }
    }

    const hasError = checks.some((c) => c.level === 'error');
    const hasWarn = checks.some((c) => c.level === 'warn');
    if (hasError) {
      return { status: 'error', headline: '적용 불가 · 주요 재원 불일치', checks };
    }
    if (hasWarn) {
      return { status: 'warn', headline: '조건부 적용 가능 · 절입/치형 확인 필요', checks };
    }
    return { status: 'ok', headline: '적용 가능 · 해당 공구로 가공 적합', checks };
  }, [
    tool.toolType,
    tool.linkedGear.teeth,
    effectiveHob,
    effectiveForm,
    effectiveBevel,
    hobSim,
    formSim,
    bevelSim,
    targetGearType,
    targetSpecs,
    targetMetrics,
  ]);

  // SVG Geometry data unified across GENERATING / FORM / BEVEL
  const svgScene = useMemo(() => {
    if (tool.toolType === 'GENERATING' && hobSim) {
      const phi = hobRollRatio * hobSim.contactRollAngleRad;
      const rotatedHobRack = hobSim.hobRackOutline.map((pt) =>
        rackToGear(pt, hobSim.pitchRadius, phi)
      );
      const rTip = hobSim.tipRadius;
      const rRoot = Math.min(hobSim.genRootRadius, hobSim.targetRootRadius);
      const rSpan = Math.max(2, rTip - rRoot);
      const halfTooth = Math.max(hobSim.transversePitch * 1.35, rSpan * 1.45);

      let minX = -halfTooth;
      let maxX = halfTooth;
      let minY = -(rTip + rSpan * 0.65);
      let maxY = -(rRoot - rSpan * 0.55);

      if (zoomMode === 'root') {
        const w = Math.max(hobSim.transversePitch * 0.68, rSpan * 0.62);
        minX = -w;
        maxX = w;
        minY = -(hobSim.genTifRadius + rSpan * 0.45);
        maxY = -(rRoot - rSpan * 0.32);
      } else if (zoomMode === 'full') {
        const w = Math.max(hobSim.transversePitch * 2.1, rSpan * 2.2);
        minX = -w;
        maxX = w;
        minY = -(rTip + rSpan * 1.15);
        maxY = -(rRoot - rSpan * 0.9);
      }

      return {
        viewBox: `${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`,
        strokeScale: (maxX - minX) / 420,
        generatedPath: toSvgPath(hobSim.generatedSectorPath),
        targetPath: toSvgPath(hobSim.targetSectorPath),
        stockPaths: hobSim.stockPolygons.map((poly) => toSvgPath(poly, true)),
        toolPath: toSvgPath(rotatedHobRack, true),
        pitchR: hobSim.pitchRadius,
        baseR: hobSim.baseRadius,
        genRootR: hobSim.genRootRadius,
        targetRootR: hobSim.targetRootRadius,
        tifR: hobSim.genTifRadius,
        tifPoint: hobSim.tifPointRight,
        rootPoint: hobSim.rootBottomPoint,
        isOvercut: hobSim.genToothThicknessNormal < targetMetrics.toothThickness - 0.005,
      };
    }

    if (tool.toolType === 'FORM' && formSim) {
      const rTip = formSim.tipRadius;
      const rRoot = Math.min(formSim.genRootRadius, formSim.targetRootRadius);
      const rSpan = Math.max(2, rTip - rRoot);
      const halfW = Math.max(formSim.transversePitch * 1.15, rSpan * 1.35);

      let minX = -halfW;
      let maxX = halfW;
      let minY = -(rTip + rSpan * 0.75);
      let maxY = -(rRoot - rSpan * 0.5);

      if (zoomMode === 'root') {
        const w = Math.max(formSim.transversePitch * 0.65, rSpan * 0.62);
        minX = -w;
        maxX = w;
        minY = -(formSim.genTifRadius + rSpan * 0.45);
        maxY = -(rRoot - rSpan * 0.32);
      } else if (zoomMode === 'full') {
        const w = Math.max(formSim.transversePitch * 1.8, rSpan * 2.0);
        minX = -w;
        maxX = w;
        minY = -(rTip + rSpan * 1.25);
        maxY = -(rRoot - rSpan * 0.85);
      }

      return {
        viewBox: `${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`,
        strokeScale: (maxX - minX) / 420,
        generatedPath: toSvgPath(formSim.generatedSectorPath),
        targetPath: toSvgPath(formSim.targetSectorPath),
        stockPaths: formSim.stockPolygons.map((poly) => toSvgPath(poly, true)),
        toolPath: toSvgPath(formSim.cutterOutlineAtFullDepth, true),
        pitchR: formSim.pitchRadius,
        baseR: formSim.baseRadius,
        genRootR: formSim.genRootRadius,
        targetRootR: formSim.targetRootRadius,
        tifR: formSim.genTifRadius,
        tifPoint: formSim.tifPointRight,
        rootPoint: formSim.rootBottomPoint,
        isOvercut: formSim.actualStockPerFlank < -0.005,
      };
    }

    if (tool.toolType === 'BEVEL_FORM' && bevelSim) {
      const rTip = bevelSim.meanTipRadius;
      const rRoot = Math.min(bevelSim.genMeanRootRadius, bevelSim.targetMeanRootRadius);
      const rSpan = Math.max(2, rTip - rRoot);
      const halfW = Math.max(bevelSim.meanModule * 3.2, rSpan * 1.5);

      let minX = -halfW;
      let maxX = halfW;
      let minY = -(rTip + rSpan * 0.85);
      let maxY = -(rRoot - rSpan * 0.55);

      if (zoomMode === 'root') {
        const w = Math.max(bevelSim.meanModule * 1.8, rSpan * 0.72);
        minX = -w;
        maxX = w;
        minY = -(bevelSim.meanPitchRadius + rSpan * 0.25);
        maxY = -(rRoot - rSpan * 0.35);
      } else if (zoomMode === 'full') {
        const w = Math.max(bevelSim.meanModule * 4.5, rSpan * 2.2);
        minX = -w;
        maxX = w;
        minY = -(rTip + rSpan * 1.35);
        maxY = -(rRoot - rSpan * 0.9);
      }

      return {
        viewBox: `${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`,
        strokeScale: (maxX - minX) / 420,
        generatedPath: toSvgPath(bevelSim.generatedSectorPath),
        targetPath: toSvgPath(bevelSim.targetSectorPath),
        stockPaths: bevelSim.stockPolygons.map((poly) => toSvgPath(poly, true)),
        toolPath: toSvgPath(bevelSim.combinedBladeOutline, true),
        pitchR: bevelSim.meanPitchRadius,
        baseR: bevelSim.meanBaseRadius,
        genRootR: bevelSim.genMeanRootRadius,
        targetRootR: bevelSim.targetMeanRootRadius,
        tifR: null as number | null,
        tifPoint: null as Point2D | null,
        rootPoint: bevelSim.rootBottomPoint,
        isOvercut: bevelSim.actualStockPerFlank < -0.005,
      };
    }

    return null;
  }, [tool.toolType, hobSim, formSim, bevelSim, hobRollRatio, zoomMode, targetMetrics.toothThickness]);

  if (!isOpen) return null;

  const activeTargetDisplayName =
    sourceMode === 'registered' && selectedCandidate
      ? `${selectedCandidate.part.gearName}${
          selectedCandidate.part.partNumber ? ` (${selectedCandidate.part.partNumber})` : ''
        }`
      : customGearName.trim() || '임시 검토 기어';

  // Hob swivel angle calculation (for GENERATING)
  const hobSwivelInfo =
    tool.toolType === 'GENERATING' && effectiveHob
      ? {
          sameHand: Math.abs((targetSpecs.helixAngle || 0) - effectiveHob.leadAngle),
          oppHand: (targetSpecs.helixAngle || 0) + effectiveHob.leadAngle,
        }
      : null;

  const handleRegisterCurrent = () => {
    if (!onRegisterAppliedPart || sourceMode !== 'registered' || !selectedCandidate) return;
    onRegisterAppliedPart(selectedCandidate.part, selectedCandidate.element);
    setRegisteredNotice(`"${selectedCandidate.part.gearName}" 부품이 이 공구의 적용 부품에 등록되었습니다.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="다른 기어 적용 시뮬레이션"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  다른 기어 적용 가공 결과 검토
                </h2>
                <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {tool.toolName}
                  {tool.toolCode ? ` · ${tool.toolCode}` : ''}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                현재 선택된 공구 재원을 유지한 상태로 다른 기어를 가공했을 때의 치저경·OPD·치두께·언더컷·치형 결과를 예측합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Fixed Tool Summary Strip */}
        <div className="px-4 py-1.5 bg-slate-100/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] shrink-0">
          <span className="font-bold text-slate-700 dark:text-slate-200">적용 공구 기준:</span>
          {tool.toolType === 'GENERATING' && effectiveHob && (
            <>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                호브 m={effectiveHob.module.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                α={effectiveHob.pressureAngle.toFixed(2)}°
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                ha0={effectiveHob.hobAddendum.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                ρa0={effectiveHob.tipRadius.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                s0={effectiveHob.hobToothThickness.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                γ0={effectiveHob.leadAngle.toFixed(2)}° ({effectiveHob.hand} {effectiveHob.starts}줄)
              </span>
              <span className="font-semibold text-blue-700 dark:text-blue-300">
                {effectiveHob.cutType === 'roughing'
                  ? `황삭 (STOCK ${effectiveHob.stockPerFlank.toFixed(3)})`
                  : '완성'}
              </span>
            </>
          )}
          {tool.toolType === 'FORM' && effectiveForm && (
            <>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {effectiveForm.processKind} · m={effectiveForm.module.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                α={effectiveForm.pressureAngle.toFixed(2)}°
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                성형깊이={effectiveForm.profileDepth.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                선단폭={effectiveForm.tipWidth.toFixed(3)} · R={effectiveForm.tipRadius.toFixed(3)}
              </span>
              <span className="font-semibold text-blue-700 dark:text-blue-300">
                {effectiveForm.cutType === 'roughing'
                  ? `황삭 (STOCK ${effectiveForm.stockPerFlank.toFixed(3)})`
                  : '완성'}
              </span>
            </>
          )}
          {tool.toolType === 'BEVEL_FORM' && effectiveBevel && (
            <>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {effectiveBevel.memberType === 'GEAR' ? '기어' : '피니언'} · {effectiveBevel.cutterMethod}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                rc={effectiveBevel.cutterRadius.toFixed(2)}mm
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                αi/αo={effectiveBevel.innerBladeAngle.toFixed(1)}°/{effectiveBevel.outerBladeAngle.toFixed(1)}°
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                절삭깊이={effectiveBevel.cuttingDepth.toFixed(3)}
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                포인트폭={effectiveBevel.pointWidth.toFixed(3)}
              </span>
            </>
          )}
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* LEFT COLUMN (5 cols): Target Gear Selector + Editable Specs + Radial Shift ΔE */}
          <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
            {/* Source Mode Tabs */}
            <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  1. 가공할 대상 기어 선택
                </span>
                <div className="inline-flex p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleSwitchSourceMode('registered')}
                    disabled={candidates.length === 0}
                    className={`px-2 py-0.5 font-semibold rounded-md transition-colors cursor-pointer ${
                      sourceMode === 'registered'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    등록 기어 선택
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchSourceMode('custom')}
                    className={`px-2 py-0.5 font-semibold rounded-md transition-colors cursor-pointer ${
                      sourceMode === 'custom'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    직접 제원 입력
                  </button>
                </div>
              </div>

              {sourceMode === 'registered' ? (
                <div className="space-y-1.5">
                  <select
                    value={selectedKey}
                    onChange={(e) => handleSelectRegistered(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                  >
                    {candidates.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.isPrimaryLinked ? '★ [현재 연동] ' : ''}
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                    <span>선택 후 아래 제원을 임시로 변경해 테스트할 수 있습니다.</span>
                    <button
                      type="button"
                      onClick={handleResetTargetSpecs}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer shrink-0 ml-2"
                    >
                      <RotateCcw className="w-3 h-3" />
                      원래 제원 복원
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customGearName}
                    onChange={(e) => setCustomGearName(e.target.value)}
                    placeholder="검토 기어명 (예: 신규 피니언 시제품)"
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleResetTargetSpecs}
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    초기화
                  </button>
                </div>
              )}

              {/* Target Gear Specs Grid */}
              <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-1.5">
                <div className="col-span-2 sm:col-span-3 flex items-center gap-1.5">
                  <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    기어 종류
                  </span>
                  <div className="flex flex-wrap gap-1 flex-1">
                    {GEAR_TYPE_OPTIONS.map((gt) => (
                      <button
                        key={gt}
                        type="button"
                        onClick={() => setTargetGearType(gt)}
                        className={`px-2 py-0.5 text-[10.5px] font-semibold rounded border transition-colors cursor-pointer ${
                          targetGearType === gt
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {gt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    모듈 m (mm)
                  </label>
                  <CalcNumberInput
                    min={0.1}
                    max={30}
                    step={0.05}
                    decimals={4}
                    value={targetSpecs.module}
                    onCommit={(v) => patchTargetSpecs({ module: typeof v === 'number' ? v : targetSpecs.module })}
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    잇수 z
                  </label>
                  <CalcNumberInput
                    min={6}
                    max={300}
                    step={1}
                    decimals={0}
                    value={targetSpecs.teeth}
                    onCommit={(v) =>
                      patchTargetSpecs({
                        teeth: typeof v === 'number' ? Math.max(6, Math.round(v)) : targetSpecs.teeth,
                      })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    압력각 α (°)
                  </label>
                  <CalcNumberInput
                    min={10}
                    max={45}
                    step={0.5}
                    value={targetSpecs.pressureAngle}
                    onCommit={(v) =>
                      patchTargetSpecs({
                        pressureAngle: typeof v === 'number' ? v : targetSpecs.pressureAngle,
                      })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    {targetGearType === '베벨기어' ? '스파이럴각 βm (°)' : '비틀림각 β (°)'}
                  </label>
                  <CalcNumberInput
                    min={0}
                    max={50}
                    step={0.5}
                    value={targetSpecs.helixAngle}
                    onCommit={(v) =>
                      patchTargetSpecs({
                        helixAngle: typeof v === 'number' ? v : targetSpecs.helixAngle,
                      })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    전위계수 x
                  </label>
                  <CalcNumberInput
                    min={-1.5}
                    max={2.0}
                    step={0.01}
                    value={targetSpecs.profileShift}
                    onCommit={(v) =>
                      patchTargetSpecs({
                        profileShift: typeof v === 'number' ? v : targetSpecs.profileShift,
                      })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    백래시 jt (mm)
                  </label>
                  <CalcNumberInput
                    min={0}
                    max={2}
                    step={0.01}
                    value={targetSpecs.backlash ?? 0}
                    onCommit={(v) =>
                      patchTargetSpecs({ backlash: typeof v === 'number' ? Math.max(0, v) : 0 })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    치폭 b (mm)
                  </label>
                  <CalcNumberInput
                    min={2}
                    max={500}
                    step={1}
                    value={targetSpecs.faceWidth}
                    onCommit={(v) =>
                      patchTargetSpecs({ faceWidth: typeof v === 'number' ? v : targetSpecs.faceWidth })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    이끝계수 ha*
                  </label>
                  <CalcNumberInput
                    min={0.3}
                    max={1.6}
                    step={0.05}
                    value={targetSpecs.addendumCoef ?? 1.0}
                    onCommit={(v) =>
                      patchTargetSpecs({
                        addendumCoef: typeof v === 'number' ? v : targetSpecs.addendumCoef ?? 1.0,
                      })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    치저계수 hf*
                  </label>
                  <CalcNumberInput
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={targetSpecs.dedendumCoef ?? 1.25}
                    onCommit={(v) =>
                      patchTargetSpecs({
                        dedendumCoef: typeof v === 'number' ? v : targetSpecs.dedendumCoef ?? 1.25,
                      })
                    }
                    className="w-full px-1.5 py-1 text-xs font-mono-num tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Target Gear Calculated Summary */}
              <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 gap-1.5 text-[10px] font-mono-num tabular-nums">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded px-1.5 py-1">
                  <div className="text-[9px] font-sans text-slate-400">PCD</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {targetMetrics.pitchDiameter.toFixed(3)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded px-1.5 py-1">
                  <div className="text-[9px] font-sans text-slate-400">외경 da</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {targetMetrics.tipDiameter.toFixed(3)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded px-1.5 py-1">
                  <div className="text-[9px] font-sans text-slate-400">목표 df</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {targetMetrics.rootDiameter.toFixed(3)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded px-1.5 py-1">
                  <div className="text-[9px] font-sans text-slate-400">목표 OPD</div>
                  <div className="font-bold text-blue-700 dark:text-blue-300">
                    {targetMetrics.overPinMeasurement.toFixed(3)}
                  </div>
                </div>
              </div>
            </div>

            {/* Radial Shift / Infeed Override Control */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    2. 가공 절입 보정 ΔE (mm)
                  </span>
                </div>
                <div className="w-24">
                  <CalcNumberInput
                    min={-5}
                    max={5}
                    step={0.005}
                    value={radialShiftOverride}
                    onCommit={(v) =>
                      setRadialShiftOverride(typeof v === 'number' ? v : 0)
                    }
                    className="w-full px-1.5 py-0.5 text-xs font-mono-num tabular-nums font-bold text-right bg-blue-50/70 dark:bg-blue-950/30 border border-blue-300 dark:border-blue-800 rounded text-blue-800 dark:text-blue-200"
                  />
                </div>
              </div>

              <input
                type="range"
                min={-1.5}
                max={1.5}
                step={0.005}
                value={Math.max(-1.5, Math.min(1.5, radialShiftOverride))}
                onChange={(e) => setRadialShiftOverride(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRadialShiftOverride(0)}
                  className="px-2 py-1 text-[10.5px] font-semibold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  ΔE = 0 초기화
                </button>
                <button
                  type="button"
                  onClick={handleSolveShiftForTargetOpd}
                  className="px-2 py-1 text-[10.5px] font-semibold rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                >
                  {tool.toolType === 'BEVEL_FORM' ? '목표 깊이 맞춤' : '목표 OPD 맞춤 자동계산'}
                </button>
                {tool.toolType !== 'BEVEL_FORM' && (
                  <button
                    type="button"
                    onClick={handleSolveShiftForTargetRoot}
                    className="px-2 py-1 text-[10.5px] font-semibold rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                  >
                    목표 치저경(df) 맞춤
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400">
                +ΔE: 공구를 바깥쪽으로 후퇴(얕은 절입 · 치두께 증가) / −ΔE: 깊은 절입(치두께 감소)
              </p>
            </div>

            {/* Suitability Verdict Card */}
            <div
              className={`rounded-xl border p-2.5 space-y-1.5 ${
                evaluation.status === 'ok'
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900'
                  : evaluation.status === 'warn'
                  ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900'
                  : 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900'
              }`}
            >
              <div className="flex items-center gap-1.5">
                {evaluation.status === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                {evaluation.status === 'warn' && (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                {evaluation.status === 'error' && (
                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                <span
                  className={`text-xs font-bold ${
                    evaluation.status === 'ok'
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : evaluation.status === 'warn'
                      ? 'text-amber-800 dark:text-amber-300'
                      : 'text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {evaluation.headline}
                </span>
              </div>
              <ul className="space-y-0.5 text-[11px] pl-1">
                {evaluation.checks.map((c, idx) => (
                  <li
                    key={idx}
                    className={`flex items-start gap-1.5 ${
                      c.level === 'error'
                        ? 'text-rose-700 dark:text-rose-300 font-medium'
                        : c.level === 'warn'
                        ? 'text-amber-800 dark:text-amber-300'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {c.level === 'error' ? '✕' : c.level === 'warn' ? '▲' : '✓'}
                    </span>
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* RIGHT COLUMN (7 cols): Machining Result Table + 2D Profile Simulation SVG */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-w-0">
            {/* Machining Results Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  해당 공구 가공 시 예상 결과
                </h3>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {activeTargetDisplayName} · ΔE {formatSigned3(radialShiftOverride)}mm
                </span>
              </div>

              {/* GENERATING Results */}
              {tool.toolType === 'GENERATING' && hobSim && effectiveHob && (
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/50 text-[10px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-1.5 px-3 text-left font-semibold">검토 항목</th>
                      <th className="py-1.5 px-3 text-right font-semibold">공구 가공 결과</th>
                      <th className="py-1.5 px-3 text-right font-semibold">대상 기어 목표</th>
                      <th className="py-1.5 px-3 text-right font-semibold">편차 (Δ) / 판정</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                    {(() => {
                      const isInternal = targetGearType === '스플라인(IN)';
                      const dRoot = hobSim.genRootDia - targetMetrics.rootDiameter;
                      const dTif = hobSim.genTifDia - targetMetrics.formDiameter;
                      const dOpd = hobSim.genOverPin - targetMetrics.overPinMeasurement;
                      const primaryThicknessGen = isInternal
                        ? hobSim.genSpaceWidthNormal
                        : hobSim.genToothThicknessNormal;
                      const dSn = primaryThicknessGen - targetMetrics.toothThickness;
                      const dWk = hobSim.genSpanWk - targetMetrics.baseTangentLengthWk;
                      const flankStock = hobSim.actualStockPerFlank;
                      return (
                        <>
                          <tr>
                            <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              {isInternal ? '치저경 / 대경 (df)' : '치저경 (df)'}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">
                              {hobSim.genRootDia.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              {targetMetrics.rootDiameter.toFixed(3)}
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right font-semibold ${
                                Math.abs(dRoot) > 0.15
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {formatSigned3(dRoot)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              TIF 시작경
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right font-bold ${
                                hobSim.hasUndercut
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {hobSim.genTifDia.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              {targetMetrics.formDiameter.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right">
                              {hobSim.hasUndercut ? (
                                <span className="font-sans font-bold text-rose-600 dark:text-rose-400">
                                  언더컷 주의 ({hobSim.undercutAmount.toFixed(3)})
                                </span>
                              ) : (
                                <span className="text-slate-600 dark:text-slate-300">
                                  {formatSigned3(dTif)}
                                </span>
                              )}
                            </td>
                          </tr>
                          <tr className="bg-blue-50/40 dark:bg-blue-950/15">
                            <td className="py-1.5 px-3 font-sans font-semibold text-slate-800 dark:text-slate-200">
                              {isInternal
                                ? `예상 핀간 (M_Ri, dp=${hobSim.measurePinDia.toFixed(3)})`
                                : `예상 OPD (M.O.P, dp=${hobSim.measurePinDia.toFixed(3)})`}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-blue-700 dark:text-blue-300">
                              {hobSim.genOverPin.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              {targetMetrics.overPinMeasurement.toFixed(3)}
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right font-bold ${
                                Math.abs(dOpd) > 0.08
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-blue-700 dark:text-blue-300'
                              }`}
                            >
                              {formatSigned3(dOpd)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              {isInternal ? '법선 치홈폭 (eₙ) / 치두께 (sₙ)' : '법선 치두께 (sₙ) / 치홈폭 (eₙ)'}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">
                              {primaryThicknessGen.toFixed(3)}
                              <span className="text-[10px] font-normal text-slate-400 ml-1">
                                ({isInternal
                                  ? `sₙ ${hobSim.genToothThicknessNormal.toFixed(3)}`
                                  : `eₙ ${hobSim.genSpaceWidthNormal.toFixed(3)}`})
                              </span>
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              {targetMetrics.toothThickness.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-700 dark:text-slate-300 font-semibold">
                              {formatSigned3(dSn)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              걸치기 길이 Wk (k={hobSim.spanTeethK})
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">
                              {hobSim.genSpanWk.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              {targetMetrics.baseTangentLengthWk.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-700 dark:text-slate-300">
                              {formatSigned3(dWk)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              편측 가공여유 (STOCK)
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right font-bold ${
                                flankStock < -0.005
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : flankStock > 0.005
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {formatSigned3(flankStock)} mm
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              {effectiveHob.cutType === 'roughing'
                                ? `+${effectiveHob.stockPerFlank.toFixed(3)}`
                                : '0.000'}
                            </td>
                            <td className="py-1.5 px-3 text-right font-sans text-[10.5px]">
                              {flankStock < -0.005 ? (
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                  과절삭 (치두께 부족)
                                </span>
                              ) : flankStock > 0.005 ? (
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                  가공여유 잔존
                                </span>
                              ) : (
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  목표 치수 일치
                                </span>
                              )}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                              이끝 치두께 (sₐ) / 최소 필렛 R
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">
                              sₐ {hobSim.tipToothThickness.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              R_min {hobSim.minRootFilletRadius.toFixed(3)}
                            </td>
                            <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                              h={hobSim.genWholeDepth.toFixed(3)}
                            </td>
                          </tr>
                          {hobSwivelInfo && (
                            <tr className="bg-slate-50/70 dark:bg-slate-950/40">
                              <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                                호브 헤드 세팅각 (스위블)
                              </td>
                              <td className="py-1.5 px-3 text-right font-bold text-slate-800 dark:text-slate-200">
                                동방향 {hobSwivelInfo.sameHand.toFixed(2)}°
                              </td>
                              <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                                역방향 {hobSwivelInfo.oppHand.toFixed(2)}°
                              </td>
                              <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">
                                β={(targetSpecs.helixAngle || 0).toFixed(1)}° / γ₀={effectiveHob.leadAngle.toFixed(2)}°
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })()}
                  </tbody>
                </table>
              )}

              {/* FORM Results */}
              {tool.toolType === 'FORM' && formSim && effectiveForm && (
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/50 text-[10px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-1.5 px-3 text-left font-semibold">검토 항목</th>
                      <th className="py-1.5 px-3 text-right font-semibold">공구 가공 결과</th>
                      <th className="py-1.5 px-3 text-right font-semibold">대상 기어 목표</th>
                      <th className="py-1.5 px-3 text-right font-semibold">편차 (Δ)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">치저경 (df)</td>
                      <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">{formSim.genRootDia.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">{targetMetrics.rootDiameter.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right font-semibold text-slate-700 dark:text-slate-300">{formatSigned3(formSim.genRootDia - targetMetrics.rootDiameter)}</td>
                    </tr>
                    <tr className="bg-blue-50/40 dark:bg-blue-950/15">
                      <td className="py-1.5 px-3 font-sans font-semibold text-slate-800 dark:text-slate-200">예상 OPD (M.O.P)</td>
                      <td className="py-1.5 px-3 text-right font-bold text-blue-700 dark:text-blue-300">{formSim.genOverPin.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">{targetMetrics.overPinMeasurement.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right font-bold text-blue-700 dark:text-blue-300">{formatSigned3(formSim.genOverPin - targetMetrics.overPinMeasurement)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">법선 치두께 (sₙ)</td>
                      <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">{formSim.genToothThicknessNormal.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">{targetMetrics.toothThickness.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right">{formatSigned3(formSim.genToothThicknessNormal - targetMetrics.toothThickness)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">걸치기 Wk (k={formSim.spanTeethK})</td>
                      <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">{formSim.genSpanWk.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">{targetMetrics.baseTangentLengthWk.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right">{formatSigned3(formSim.genSpanWk - targetMetrics.baseTangentLengthWk)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">편측 STOCK / 선단 R</td>
                      <td className="py-1.5 px-3 text-right font-bold text-amber-600 dark:text-amber-400">{formatSigned3(formSim.actualStockPerFlank)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">R {formSim.minRootFilletRadius.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">h={formSim.genWholeDepth.toFixed(3)} ({effectiveForm.passes}패스)</td>
                    </tr>
                  </tbody>
                </table>
              )}

              {/* BEVEL Results */}
              {tool.toolType === 'BEVEL_FORM' && bevelSim && (
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/50 text-[10px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-1.5 px-3 text-left font-semibold">검토 항목</th>
                      <th className="py-1.5 px-3 text-right font-semibold">공구 가공 결과</th>
                      <th className="py-1.5 px-3 text-right font-semibold">대상 기어 목표</th>
                      <th className="py-1.5 px-3 text-right font-semibold">편차 (Δ) / 비고</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-num tabular-nums">
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">절삭 전치높이 (hw)</td>
                      <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">{bevelSim.genWholeDepth.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">{bevelSim.targetWholeDepth.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right font-semibold">{formatSigned3(bevelSim.deltaWholeDepth)}</td>
                    </tr>
                    <tr className="bg-blue-50/40 dark:bg-blue-950/15">
                      <td className="py-1.5 px-3 font-sans font-semibold text-slate-800 dark:text-slate-200">평균 현치두께 (smn)</td>
                      <td className="py-1.5 px-3 text-right font-bold text-blue-700 dark:text-blue-300">{bevelSim.genMeanChordalThickness.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">{bevelSim.targetMeanChordalThickness.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right font-bold text-blue-700 dark:text-blue-300">{formatSigned3(bevelSim.deltaChordalThickness)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">치홈폭 (Toe / Mean / Heel)</td>
                      <td className="py-1.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">{bevelSim.meanSlotWidth.toFixed(3)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">Toe {bevelSim.toeSlotWidth.toFixed(2)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">Heel {bevelSim.heelSlotWidth.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">편측 STOCK / 원추각</td>
                      <td className="py-1.5 px-3 text-right font-bold text-amber-600 dark:text-amber-400">{formatSigned3(bevelSim.actualStockPerFlank)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">δ {bevelSim.pitchConeAngleDeg.toFixed(2)}°</td>
                      <td className="py-1.5 px-3 text-right text-slate-500 dark:text-slate-400">rc={bevelSim.cutterRadiusMm.toFixed(1)}mm</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>

            {/* 2D Tooth Profile Overlay SVG */}
            {svgScene && (
              <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 min-h-[260px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      가공 치형 단면 비교 (실가공 vs 목표)
                    </span>
                    <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[10px]">
                      {(
                        [
                          { id: 'space', label: '치홈' },
                          { id: 'root', label: '이뿌리' },
                          { id: 'full', label: '전체' },
                        ] as Array<{ id: ProfileZoomMode; label: string }>
                      ).map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => setZoomMode(z.id)}
                          className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                            zoomMode === z.id
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                          }`}
                        >
                          {z.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[10.5px]">
                    <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showToolOverlay}
                        onChange={(e) => setShowToolOverlay(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <Eye className="w-3 h-3" />
                      <span>공구 단면</span>
                    </label>

                    <div className="hidden sm:flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                        공구 가공치형
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-0.5 border-t-2 border-dashed border-emerald-600 inline-block" />
                        대상 목표치형
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-400/50 border border-amber-500 inline-block" />
                        여유/편차
                      </span>
                    </div>
                  </div>
                </div>

                <div className="relative flex-1 min-h-[210px] rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <svg
                    viewBox={svgScene.viewBox}
                    preserveAspectRatio="xMidYMid meet"
                    className="w-full h-full min-h-[210px] max-h-[300px]"
                  >
                    {/* Reference circles (centered at origin 0,0) */}
                    <circle
                      cx={0}
                      cy={0}
                      r={svgScene.pitchR}
                      fill="none"
                      stroke="#0ea5e9"
                      strokeWidth={svgScene.strokeScale * 1.1}
                      strokeDasharray={`${svgScene.strokeScale * 6} ${svgScene.strokeScale * 4}`}
                      opacity={0.7}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={svgScene.baseR}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth={svgScene.strokeScale * 0.9}
                      strokeDasharray={`${svgScene.strokeScale * 4} ${svgScene.strokeScale * 4}`}
                      opacity={0.55}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={svgScene.targetRootR}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth={svgScene.strokeScale * 0.85}
                      strokeDasharray={`${svgScene.strokeScale * 3} ${svgScene.strokeScale * 3}`}
                      opacity={0.65}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={svgScene.genRootR}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth={svgScene.strokeScale * 0.9}
                      opacity={0.45}
                    />

                    {/* Center symmetry axis */}
                    <line
                      x1={0}
                      y1={-(svgScene.pitchR + 100)}
                      x2={0}
                      y2={0}
                      stroke="#94a3b8"
                      strokeWidth={svgScene.strokeScale * 0.65}
                      strokeDasharray={`${svgScene.strokeScale * 4} ${svgScene.strokeScale * 4}`}
                      opacity={0.5}
                    />

                    {/* Stock / overcut shaded polygons */}
                    {svgScene.stockPaths.map((d, idx) => (
                      <path
                        key={idx}
                        d={d}
                        fill={svgScene.isOvercut ? 'rgba(244, 63, 94, 0.28)' : 'rgba(245, 158, 11, 0.30)'}
                        stroke={svgScene.isOvercut ? '#e11d48' : '#d97706'}
                        strokeWidth={svgScene.strokeScale * 0.8}
                      />
                    ))}

                    {/* Tool cutter section overlay */}
                    {showToolOverlay && svgScene.toolPath && (
                      <path
                        d={svgScene.toolPath}
                        fill="rgba(99, 102, 241, 0.14)"
                        stroke="#6366f1"
                        strokeWidth={svgScene.strokeScale * 1.15}
                      />
                    )}

                    {/* Target gear tooth space profile (dashed emerald) */}
                    {svgScene.targetPath && (
                      <path
                        d={svgScene.targetPath}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth={svgScene.strokeScale * 1.45}
                        strokeDasharray={`${svgScene.strokeScale * 5} ${svgScene.strokeScale * 3}`}
                      />
                    )}

                    {/* Generated gear tooth space profile (solid blue) */}
                    {svgScene.generatedPath && (
                      <path
                        d={svgScene.generatedPath}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={svgScene.strokeScale * 2.0}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}

                    {/* TIF & Root markers */}
                    {svgScene.tifPoint && (
                      <circle
                        cx={svgScene.tifPoint.x}
                        cy={-svgScene.tifPoint.y}
                        r={svgScene.strokeScale * 3.0}
                        fill="#ef4444"
                        stroke="#ffffff"
                        strokeWidth={svgScene.strokeScale * 0.9}
                      />
                    )}
                    {svgScene.rootPoint && (
                      <circle
                        cx={svgScene.rootPoint.x}
                        cy={-svgScene.rootPoint.y}
                        r={svgScene.strokeScale * 2.6}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={svgScene.strokeScale * 0.9}
                      />
                    )}
                  </svg>
                </div>

                {/* Hob roll phase scrubber for GENERATING */}
                {tool.toolType === 'GENERATING' && showToolOverlay && (
                  <div className="flex items-center gap-2 text-[10.5px] text-slate-600 dark:text-slate-400">
                    <span className="font-semibold whitespace-nowrap">호브 창성 위상:</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={hobRollRatio}
                      onChange={(e) => setHobRollRatio(Number(e.target.value))}
                      className="flex-1 accent-indigo-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setHobRollRatio(0)}
                      className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      중앙(0°)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {registeredNotice ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                ✓ {registeredNotice}
              </span>
            ) : (
              <span>이 검토 화면의 변경사항은 기존 공구 재원을 수정하지 않습니다.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onRegisterAppliedPart &&
              sourceMode === 'registered' &&
              selectedCandidate &&
              !selectedCandidate.isPrimaryLinked && (
                <button
                  type="button"
                  onClick={handleRegisterCurrent}
                  style={{ backgroundColor: 'var(--agear-accent)' }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>이 공구의 적용 부품으로 등록</span>
                </button>
              )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
