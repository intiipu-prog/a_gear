import { GearDesignSpecs, GearType } from '../types/gear';
import { calculateGearMetrics, generateGear2DGeometry } from './gearMath';

/**
 * Parses an SVG path string containing M / L / Z commands into polyline point loops.
 * Flips Y so CAD output follows standard right-handed Cartesian coordinates (+Y up, in mm).
 */
function parseSvgPathToLoops(pathStr: string): Array<Array<[number, number]>> {
  const loops: Array<Array<[number, number]>> = [];
  if (!pathStr) return loops;

  const tokens = pathStr.match(/[MLZmlz]|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g);
  if (!tokens) return loops;

  let current: Array<[number, number]> = [];
  let cmd = '';
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[MLZmlz]$/.test(tok)) {
      cmd = tok.toUpperCase();
      i++;
      if (cmd === 'Z') {
        if (current.length >= 2) {
          loops.push(current);
        }
        current = [];
      }
      continue;
    }

    if ((cmd === 'M' || cmd === 'L') && i + 1 < tokens.length) {
      const x = Number(tokens[i]);
      const y = Number(tokens[i + 1]);
      i += 2;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (cmd === 'M' && current.length >= 2) {
          loops.push(current);
          current = [];
        }
        // Flip SVG Y-down to standard CAD Y-up
        current.push([x, -y]);
        if (cmd === 'M') cmd = 'L';
      }
    } else {
      i++;
    }
  }

  if (current.length >= 2) {
    loops.push(current);
  }
  return loops;
}

function parsePolygonString(poly: string): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const pairs = poly.trim().split(/\s+/);
  for (const pair of pairs) {
    const [xs, ys] = pair.split(',');
    const x = Number(xs);
    const y = Number(ys);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push([x, -y]);
    }
  }
  return pts;
}

function dxfPolyline(layer: string, colorIndex: number, pts: Array<[number, number]>, closed = true): string {
  if (pts.length < 2) return '';
  const lines: string[] = [
    '0',
    'POLYLINE',
    '8',
    layer,
    '62',
    String(colorIndex),
    '66',
    '1',
    '70',
    closed ? '1' : '0',
  ];
  for (const [x, y] of pts) {
    lines.push('0', 'VERTEX', '8', layer, '10', x.toFixed(5), '20', y.toFixed(5), '30', '0.0');
  }
  lines.push('0', 'SEQEND', '8', layer);
  return lines.join('\n') + '\n';
}

function dxfCircle(layer: string, colorIndex: number, cx: number, cy: number, r: number): string {
  if (!(r > 0.01)) return '';
  return [
    '0',
    'CIRCLE',
    '8',
    layer,
    '62',
    String(colorIndex),
    '10',
    cx.toFixed(5),
    '20',
    cy.toFixed(5),
    '30',
    '0.0',
    '40',
    r.toFixed(5),
  ].join('\n') + '\n';
}

function dxfLine(
  layer: string,
  colorIndex: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  return [
    '0',
    'LINE',
    '8',
    layer,
    '62',
    String(colorIndex),
    '10',
    x1.toFixed(5),
    '20',
    y1.toFixed(5),
    '30',
    '0.0',
    '11',
    x2.toFixed(5),
    '21',
    y2.toFixed(5),
    '31',
    '0.0',
  ].join('\n') + '\n';
}

/**
 * Generates an AutoCAD R12 (AC1009) compatible 2D DXF string in 1:1 mm units.
 */
export function buildGearDxfString(gearType: GearType, specs: GearDesignSpecs): string {
  const geom = generateGear2DGeometry(gearType, specs);
  const metrics = calculateGearMetrics(gearType, specs);
  const isBevel = gearType === '베벨기어' && !!geom.bevelSection;

  const layers = [
    { name: 'GEAR_PROFILE', color: 7 }, // White/Black
    { name: 'PITCH_CIRCLE', color: 4 }, // Cyan
    { name: 'BASE_CIRCLE', color: 2 },  // Yellow
    { name: 'ROOT_CIRCLE', color: 8 },  // Gray
    { name: 'TIP_CIRCLE', color: 3 },   // Green
    { name: 'CENTERLINES', color: 1 },  // Red
  ];

  let out = '';
  // HEADER (mm units)
  out += [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '9',
    '$INSUNITS',
    '70',
    '4', // Millimeters
    '0',
    'ENDSEC',
  ].join('\n') + '\n';

  // TABLES -> LAYER
  out += [
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(layers.length),
  ].join('\n') + '\n';

  for (const l of layers) {
    out += [
      '0',
      'LAYER',
      '2',
      l.name,
      '70',
      '0',
      '62',
      String(l.color),
      '6',
      'CONTINUOUS',
    ].join('\n') + '\n';
  }
  out += ['0', 'ENDTAB', '0', 'ENDSEC'].join('\n') + '\n';

  // ENTITIES
  out += ['0', 'SECTION', '2', 'ENTITIES'].join('\n') + '\n';

  if (isBevel && geom.bevelSection) {
    const parseBevelLoops = (str?: string) => {
      if (!str) return [];
      const svgLoops = parseSvgPathToLoops(str);
      if (svgLoops.length > 0) return svgLoops;
      const poly = parsePolygonString(str);
      return poly.length >= 2 ? [poly] : [];
    };

    for (const loop of parseBevelLoops(geom.bevelSection.pinionBodyPolygon)) {
      out += dxfPolyline('GEAR_PROFILE', 7, loop, true);
    }
    for (const loop of parseBevelLoops(geom.bevelSection.pinionPolygon)) {
      out += dxfPolyline('GEAR_PROFILE', 7, loop, true);
    }
    for (const loop of parseBevelLoops(geom.bevelSection.gearPolygon)) {
      out += dxfPolyline('GEAR_PROFILE', 8, loop, true);
    }
    for (const ax of geom.bevelSection.axisLines) {
      out += dxfLine('CENTERLINES', 1, ax.x1, -ax.y1, ax.x2, -ax.y2);
    }
  } else {
    const loops = parseSvgPathToLoops(geom.gearPath);
    for (const loop of loops) {
      out += dxfPolyline('GEAR_PROFILE', 7, loop, true);
    }

    if (gearType === '스플라인(IN)') {
      const outerR = Math.max(geom.rootRadius * 1.22, geom.boreRadius);
      out += dxfCircle('GEAR_PROFILE', 7, 0, 0, outerR);
    } else if (geom.boreRadius > 0.5 && geom.boreRadius < geom.rootRadius * 0.94) {
      out += dxfCircle('GEAR_PROFILE', 7, 0, 0, geom.boreRadius);
    }

    // Reference circles
    out += dxfCircle('PITCH_CIRCLE', 4, 0, 0, geom.pitchRadius);
    out += dxfCircle('BASE_CIRCLE', 2, 0, 0, geom.baseRadius);
    out += dxfCircle('ROOT_CIRCLE', 8, 0, 0, geom.rootRadius);
    out += dxfCircle('TIP_CIRCLE', 3, 0, 0, geom.tipRadius);

    // Centerlines
    const span = Math.max(geom.viewRadius * 1.15, metrics.outerDiameter * 0.65);
    out += dxfLine('CENTERLINES', 1, -span, 0, span, 0);
    out += dxfLine('CENTERLINES', 1, 0, -span, 0, span);
  }

  out += ['0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
  return out;
}

export function downloadGearDxf(gearName: string, gearType: GearType, specs: GearDesignSpecs) {
  const dxfContent = buildGearDxfString(gearType, specs);
  const blob = new Blob([dxfContent], { type: 'application/dxf;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = (gearName || 'gear').replace(/[^\w가-힣-]+/g, '_');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}_2D.dxf`;
  a.click();
  URL.revokeObjectURL(url);
}
