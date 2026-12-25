import {
  GearDesignSpecs,
  GearElement,
  GearPart,
  GearType,
  PartIOConnection,
  PartIOInfo,
  PartIORole,
} from '../types/gear';

export function createDefaultGearSpecs(gearType: GearType): GearDesignSpecs {
  const isSpline = gearType === '스플라인(EX)' || gearType === '스플라인(IN)';
  const isBevel = gearType === '베벨기어';
  return {
    module: isSpline ? 1.5 : isBevel ? 3.0 : 2.0,
    teeth: isBevel ? 20 : 24,
    pressureAngle: isSpline ? 30 : 20,
    helixAngle: isBevel ? 30 : 0,
    profileShift: 0,
    faceWidth: isBevel ? 32 : 24,
    addendumCoef: isSpline ? 0.5 : 1.0,
    dedendumCoef: isSpline ? 0.75 : 1.25,
    backlash: 0.05,
    boreDiameter: gearType === '스플라인(IN)' ? 48 : 16,
    mateTeeth: isBevel ? 40 : 48,
    shaftAngle: 90,
    splineRootType: 'Fillet Root',
    ...(isBevel ? { bevelSpecs: { handOfSpiral: 'RH' } } : {}),
  };
}

export function cloneGearSpecs(specs: GearDesignSpecs): GearDesignSpecs {
  return {
    ...specs,
    bevelSpecs: specs.bevelSpecs ? { ...specs.bevelSpecs } : undefined,
    fineTune: specs.fineTune ? { ...specs.fineTune } : undefined,
    fineTuneTolerances: specs.fineTuneTolerances
      ? Object.fromEntries(
          Object.entries(specs.fineTuneTolerances).map(([k, v]) => [k, v ? { ...v } : v])
        )
      : undefined,
  };
}

export type GearCalloutMode = 'mating' | 'copy';

/**
 * Calls out basic gear design specifications (module, pressure angle, helix angle,
 * face width, addendum/dedendum coefficients, backlash, etc.) from a selected
 * counterpart gear ('mating') or template gear ('copy').
 */
export function buildCalledOutGearSpecs(
  sourceGearType: GearType,
  sourceSpecs: GearDesignSpecs,
  mode: GearCalloutMode = 'mating'
): { gearType: GearType; specs: GearDesignSpecs } {
  const isSpline = sourceGearType === '스플라인(EX)' || sourceGearType === '스플라인(IN)';
  const isBevel = sourceGearType === '베벨기어';

  let targetType: GearType = sourceGearType;
  if (mode === 'mating') {
    if (sourceGearType === '스플라인(EX)') {
      targetType = '스플라인(IN)';
    } else if (sourceGearType === '스플라인(IN)') {
      targetType = '스플라인(EX)';
    }
  }

  const baseDefaults = createDefaultGearSpecs(targetType);
  const srcTeeth = Math.max(4, Math.round(Number(sourceSpecs.teeth) || baseDefaults.teeth));
  const srcMateTeeth =
    Number(sourceSpecs.mateTeeth) >= 4 ? Math.round(Number(sourceSpecs.mateTeeth)) : srcTeeth;

  const targetTeeth =
    mode === 'mating'
      ? isSpline
        ? srcTeeth
        : srcMateTeeth
      : srcTeeth;

  const targetMateTeeth = mode === 'mating' ? srcTeeth : srcMateTeeth;
  const targetModule = Number(sourceSpecs.module) > 0 ? Number(sourceSpecs.module) : baseDefaults.module;
  const targetPressureAngle =
    Number(sourceSpecs.pressureAngle) > 0
      ? Number(sourceSpecs.pressureAngle)
      : baseDefaults.pressureAngle;
  const targetHelixAngle =
    targetType === '인볼루트' || targetType === '베벨기어'
      ? Number(sourceSpecs.helixAngle) || 0
      : 0;
  const targetProfileShift =
    mode === 'mating'
      ? targetType === '인볼루트'
        ? Number((-(Number(sourceSpecs.profileShift) || 0)).toFixed(4))
        : 0
      : Number(sourceSpecs.profileShift) || 0;

  const cosBeta =
    targetType === '인볼루트'
      ? Math.max(0.35, Math.cos((targetHelixAngle * Math.PI) / 180))
      : 1;
  const approxPcd = (targetModule * targetTeeth) / cosBeta;
  const autoBore =
    targetType === '스플라인(IN)'
      ? Number((approxPcd * 1.35).toFixed(1))
      : Math.max(6, Number((approxPcd * 0.35).toFixed(1)));

  const targetHand: 'RH' | 'LH' =
    mode === 'mating'
      ? sourceSpecs.bevelSpecs?.handOfSpiral === 'LH'
        ? 'RH'
        : 'LH'
      : sourceSpecs.bevelSpecs?.handOfSpiral || 'RH';

  const calledOut: GearDesignSpecs = {
    ...baseDefaults,
    module: targetModule,
    teeth: targetTeeth,
    pressureAngle: targetPressureAngle,
    helixAngle: targetHelixAngle,
    profileShift: targetProfileShift,
    faceWidth: Number(sourceSpecs.faceWidth) > 0 ? Number(sourceSpecs.faceWidth) : baseDefaults.faceWidth,
    addendumCoef:
      Number(sourceSpecs.addendumCoef) > 0 ? Number(sourceSpecs.addendumCoef) : baseDefaults.addendumCoef,
    dedendumCoef:
      Number(sourceSpecs.dedendumCoef) > 0 ? Number(sourceSpecs.dedendumCoef) : baseDefaults.dedendumCoef,
    backlash:
      Number.isFinite(Number(sourceSpecs.backlash)) && Number(sourceSpecs.backlash) >= 0
        ? Number(sourceSpecs.backlash)
        : baseDefaults.backlash,
    boreDiameter: mode === 'copy' ? Number(sourceSpecs.boreDiameter) || autoBore : autoBore,
    mateTeeth: targetMateTeeth,
    shaftAngle: Number(sourceSpecs.shaftAngle) > 0 ? Number(sourceSpecs.shaftAngle) : 90,
    splineRootType: sourceSpecs.splineRootType || baseDefaults.splineRootType,
    ...(sourceSpecs.filletRootRadius !== undefined
      ? { filletRootRadius: sourceSpecs.filletRootRadius }
      : {}),
    ...(isBevel ? { bevelSpecs: { handOfSpiral: targetHand } } : {}),
  };

  return { gearType: targetType, specs: calledOut };
}

export function getPartIORole(io?: PartIOInfo): PartIORole | null {
  if (!io) return null;
  if (io.role === 'INPUT' || io.role === 'OUTPUT') return io.role;
  const hasIn = hasIOConnection(io.input);
  const hasOut = hasIOConnection(io.output);
  if (hasIn && !hasOut) return 'INPUT';
  if (hasOut && !hasIn) return 'OUTPUT';
  if (hasIn) return 'INPUT';
  return null;
}

export function createPartIOInfoFromRole(role: PartIORole | null): PartIOInfo | undefined {
  if (role === 'INPUT' || role === 'OUTPUT') {
    return { role };
  }
  return undefined;
}

export function formatIORoleLabel(io?: PartIOInfo): string {
  const role = getPartIORole(io);
  if (role === 'INPUT') return '인풋 (Input)';
  if (role === 'OUTPUT') return '아웃풋 (Output)';
  return '';
}

export function cloneIOInfo(io?: PartIOInfo): PartIOInfo | undefined {
  const role = getPartIORole(io);
  return role ? { role } : undefined;
}

/**
 * Returns the list of gear elements belonging to a single part.
 * Guarantees at least 1 element for backward compatibility with legacy single-gear parts.
 */
export function getPartGearElements(part: GearPart): GearElement[] {
  if (Array.isArray(part.subGears) && part.subGears.length > 0) {
    return part.subGears;
  }
  return [
    {
      id: `${part.id}-g1`,
      label: '기어 1',
      gearType: part.gearType,
      specs: part.specs,
    },
  ];
}

/**
 * Applies a partial update to a specific gear element inside a GearPart,
 * keeping top-level gearType/specs synced with the primary (index 0) element.
 */
export function patchPartGearElement(
  part: GearPart,
  elementId: string,
  patch: Partial<Pick<GearElement, 'label' | 'gearType' | 'specs'>>
): Partial<GearPart> {
  const current = getPartGearElements(part);
  const idx = current.findIndex((el) => el.id === elementId);
  const targetIdx = idx >= 0 ? idx : 0;

  const nextSubGears = current.map((el, i) =>
    i === targetIdx
      ? {
          ...el,
          ...(patch.label !== undefined ? { label: patch.label } : {}),
          ...(patch.gearType !== undefined ? { gearType: patch.gearType } : {}),
          ...(patch.specs !== undefined ? { specs: patch.specs } : {}),
        }
      : el
  );

  const primary = nextSubGears[0];
  return {
    subGears: nextSubGears,
    gearType: primary.gearType,
    specs: primary.specs,
  };
}

export function hasIOConnection(conn?: PartIOConnection): boolean {
  if (!conn) return false;
  return Boolean(
    conn.target?.trim() ||
      conn.rpm?.trim() ||
      conn.torque?.trim() ||
      conn.power?.trim() ||
      conn.direction?.trim() ||
      conn.note?.trim()
  );
}

export function hasIOInfo(io?: PartIOInfo): boolean {
  return getPartIORole(io) !== null;
}

export function formatIOBrief(conn?: PartIOConnection): string {
  if (!conn) return '';
  const parts: string[] = [];
  if (conn.target?.trim()) parts.push(conn.target.trim());
  const metrics: string[] = [];
  if (conn.rpm?.trim()) metrics.push(conn.rpm.trim());
  if (conn.torque?.trim()) metrics.push(conn.torque.trim());
  if (conn.power?.trim()) metrics.push(conn.power.trim());
  if (conn.direction?.trim()) metrics.push(conn.direction.trim());
  if (metrics.length > 0) {
    parts.push(metrics.join(' / '));
  }
  if (parts.length === 0 && conn.note?.trim()) {
    parts.push(conn.note.trim());
  }
  return parts.join(' · ');
}

export function cleanIOInfo(io?: PartIOInfo): PartIOInfo | undefined {
  const role = getPartIORole(io);
  return role ? { role } : undefined;
}
