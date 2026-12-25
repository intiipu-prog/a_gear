import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  buildStandaloneBaseHtml,
  buildStandaloneModelingBaseHtml,
  injectModelingWorkspaceIntoStandaloneHtml,
  injectWorkspaceIntoStandaloneHtml,
} from './scripts/standaloneHtmlBuilder.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';

// Ephemeral HMAC key fallback when SESSION_SECRET is unset
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface GithubSession {
  accessToken: string;
  user: {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  };
  createdAt: number;
}

const oauthStates = new Map<string, number>();
const githubSessions = new Map<string, GithubSession>();

function signSessionId(rawId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(rawId).digest('hex');
  return `${rawId}.${sig}`;
}

function verifySignedSessionId(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [rawId, sig] = parts;
  if (!rawId || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(rawId).digest('hex');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return rawId;
}

function resolveAppUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function getCallbackUrl(req: Request): string {
  return `${resolveAppUrl(req)}/auth/callback`;
}

function cleanSecretEnv(val: string | undefined): string {
  if (!val) return '';
  let s = val.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function getGithubOAuthCredentials(): { clientId: string; clientSecret: string } {
  return {
    clientId: cleanSecretEnv(process.env.GITHUB_CLIENT_ID),
    clientSecret: cleanSecretEnv(process.env.GITHUB_CLIENT_SECRET),
  };
}

function getGithubServerToken(): string {
  return (
    cleanSecretEnv(process.env.GITHUB_TOKEN) ||
    cleanSecretEnv(process.env.GH_TOKEN) ||
    cleanSecretEnv(process.env.GITHUB_PAT)
  );
}

function extractGithubToken(req: Request): { token: string; user: GithubSession['user'] | null; mode: 'oauth' | 'env' } | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    const rawId = verifySignedSessionId(bearer);
    if (rawId) {
      const sess = githubSessions.get(rawId);
      if (sess) {
        return { token: sess.accessToken, user: sess.user, mode: 'oauth' };
      }
    }
  }
  const envToken = getGithubServerToken();
  if (envToken) {
    return { token: envToken, user: null, mode: 'env' };
  }
  return null;
}

function isValidRepoSegment(val: unknown): val is string {
  return typeof val === 'string' && val.length >= 1 && val.length <= 100 && /^[a-zA-Z0-9._-]+$/.test(val);
}

function isValidBranch(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length >= 1 &&
    val.length <= 120 &&
    /^[a-zA-Z0-9._/-]+$/.test(val) &&
    !val.includes('..') &&
    !val.startsWith('/') &&
    !val.endsWith('/')
  );
}

function isValidRepoPath(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length >= 1 &&
    val.length <= 240 &&
    /^[a-zA-Z0-9._/-]+$/.test(val) &&
    !val.includes('..') &&
    !val.startsWith('/') &&
    !val.endsWith('/')
  );
}

function isValidSha(val: unknown): val is string {
  return typeof val === 'string' && /^[a-fA-F0-9]{7,40}$/.test(val);
}

async function parseGitHubError(res: globalThis.Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return fallback;
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed?.message) {
        if (res.status === 401 || /bad credentials/i.test(parsed.message)) {
          return 'GitHub 인증 토큰이 유효하지 않거나 만료되었습니다 (401 Bad credentials). Secrets의 GITHUB_TOKEN 또는 OAuth 설정을 확인하세요.';
        }
        if (res.status === 403 && /resource not accessible by personal access token/i.test(parsed.message)) {
          return '현재 GitHub 토큰(Fine-Grained PAT)의 권한이 부족합니다 (HTTP 403). 토큰 설정에서 대상 저장소 접근 허용 및 Repository permissions → Contents(Read and write), Pages(Read and write) 권한을 부여하거나 Classic Token(repo 체크)으로 교체하세요.';
        }
        return `${parsed.message} (HTTP ${res.status})`;
      }
    } catch {
      // plain text error
    }
    return text.slice(0, 200);
  } catch {
    return fallback;
  }
}

async function githubFetch(token: string, apiPath: string, init?: RequestInit) {
  const url = `https://api.github.com${apiPath}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'A.GEAR-Workbench',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init?.headers || {}),
    },
  });
  return res;
}

function requireGithubAuth(req: Request, res: Response, next: NextFunction) {
  const ctx = extractGithubToken(req);
  if (!ctx) {
    res.status(401).json({ error: 'GitHub 인증이 필요합니다.' });
    return;
  }
  (req as Request & { githubCtx?: typeof ctx }).githubCtx = ctx;
  next();
}

let pagesDeployInFlight = false;

function computeDefaultPagesUrl(owner: string, repo: string): string {
  const lowerOwner = owner.toLowerCase();
  if (repo.toLowerCase() === `${lowerOwner}.github.io`) {
    return `https://${lowerOwner}.github.io/`;
  }
  return `https://${lowerOwner}.github.io/${repo}/`;
}

function sanitizeWorkspaceForPublicPages(raw: Record<string, unknown>): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  if (cloned.settings && typeof cloned.settings === 'object' && !Array.isArray(cloned.settings)) {
    const settingsObj = cloned.settings as Record<string, unknown>;
    // Never publish custom user lock passwords into a public GitHub Pages repository
    settingsObj.password = '0000';
  }
  return cloned;
}

function collectStaticBuildFiles(rootDir: string): Array<{ relPath: string; contentBase64: string }> {
  const rootResolved = path.resolve(rootDir);
  const results: Array<{ relPath: string; contentBase64: string }> = [];
  let totalBytes = 0;
  const MAX_FILES = 250;
  const MAX_TOTAL_BYTES = 45 * 1024 * 1024;

  const walk = (currentDir: string) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.nojekyll') {
        continue;
      }
      const fullPath = path.resolve(currentDir, entry.name);
      if (!fullPath.startsWith(rootResolved + path.sep)) {
        continue;
      }
      const relPosix = path.relative(rootResolved, fullPath).split(path.sep).join('/');
      if (relPosix === 'assets/aistudio' || relPosix.startsWith('assets/aistudio/')) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        if (results.length >= MAX_FILES) {
          throw new Error('빌드 산출물 파일 수가 허용 한도를 초과했습니다.');
        }
        const buf = fs.readFileSync(fullPath);
        totalBytes += buf.length;
        if (totalBytes > MAX_TOTAL_BYTES) {
          throw new Error('빌드 산출물 총 용량이 허용 한도(45MB)를 초과했습니다.');
        }
        results.push({
          relPath: relPosix,
          contentBase64: buf.toString('base64'),
        });
      }
    }
  };

  walk(rootResolved);
  return results;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100mb' }));

  // 0. Gear Specification Image OCR Scan (Server-Side Gemini Vision)
  const ALLOWED_IMAGE_MIMES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
  ]);

  const fineTuneItemSchema = {
    type: Type.OBJECT,
    properties: {
      value: { type: Type.NUMBER, description: 'Numeric nominal value in mm (convert from inch * 25.4 if drawing is in inches).' },
      tolMin: { type: Type.STRING, description: 'Lower tolerance string (e.g. -0.020 or min limit value), if explicitly shown.' },
      tolMax: { type: Type.STRING, description: 'Upper tolerance string (e.g. +0.010 or 0 or max limit value), if explicitly shown.' },
    },
  };

  app.post('/api/gear/scan-spec', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets 패널에서 API 키를 확인해주세요.',
      });
      return;
    }

    const body = req.body as {
      imageBase64?: unknown;
      mimeType?: unknown;
      unitHint?: unknown;
      currentGearType?: unknown;
    };

    if (typeof body.imageBase64 !== 'string' || body.imageBase64.trim().length < 20) {
      res.status(400).json({ error: '분석할 이미지 데이터가 올바르지 않습니다.' });
      return;
    }

    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/png';
    if (!ALLOWED_IMAGE_MIMES.has(rawMime)) {
      res.status(400).json({ error: '지원하지 않는 이미지 형식입니다. (PNG, JPG, WEBP 지원)' });
      return;
    }

    const cleanBase64 = body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
    if (cleanBase64.length > 14 * 1024 * 1024) {
      res.status(413).json({ error: '이미지 용량이 너무 큽니다. 10MB 이하의 이미지를 사용해주세요.' });
      return;
    }

    const unitHint =
      body.unitHint === 'mm' || body.unitHint === 'inch' ? body.unitHint : 'auto';
    const currentGearType =
      typeof body.currentGearType === 'string' ? body.currentGearType.slice(0, 30) : '';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const systemInstruction = `You are a precision mechanical gear engineering OCR specialist.
Extract all gear design specifications, spline data, bevel data, and tolerances from the provided technical drawing, spec table, CAD screenshot, or photo.
Rules:
1. Only extract values that are actually present or directly visible in the image. Never invent or guess missing values.
2. Units: All linear output dimensions in basicSpecs and fineTune MUST be in millimeters (mm), angles in degrees (°), teeth as integers.
   - If unitHint is "inch" or the image clearly shows inch dimensions (e.g., IN, INCH, ", Diametral Pitch / D.P. with inch diameters), convert linear dimensions to mm by multiplying by 25.4, and set unitDetected to "inch".
   - If both mm and inch are shown (e.g., "47.625 (1.8750)"), read the mm value directly and set unitDetected to "mm".
   - If Diametral Pitch (D.P. / DP / Pitch e.g. 16/32) is present without Module (m): extract diametralPitch (numerator, e.g. 16) and also compute module = 25.4 / DP.
3. Gear Type classification:
   - "인볼루트" for spur/helical involute gear (인볼루트, 평기어, 헬리컬기어).
   - "스플라인(EX)" for external spline (외접 스플라인, External Spline, Shaft Spline).
   - "스플라인(IN)" for internal spline (내접 스플라인, Internal Spline, Hub Spline).
   - "베벨기어" for bevel / spiral bevel gear (베벨기어, Bevel).
   - Omit gearType if uncertain.
4. Field mapping guide (Korean / English / Japanese / ISO / DIN / ANSI terms):
   - module: 모듈, m, mn, Normal Module
   - diametralPitch: D.P, DP, Diametral Pitch
   - teeth: 잇수, 치수, z, Z, Number of Teeth
   - pressureAngle: 압력각, α, PA, Pressure Angle (degrees)
   - helixAngle: 비틀림각, 헬리컬각, β, Helix Angle (degrees; 0 if spur/spline)
   - faceWidth: 치폭, b, Face Width
   - boreDiameter: 축내경, 내경, Bore, Shaft Dia (or outer housing dia for internal spline)
   - profileShift: 전위계수, 전위, x, Profile Shift, Addendum Modification Coefficient
   - backlash: 백래시, jt, Backlash
   - filletRootRadius: Fillet Root, 필렛 반경, rf, Root Fillet Radius (0 if Flat Root)
   - mateTeeth: 상대 잇수, z2, Mating Teeth
   - shaftAngle: 축교차각, Σ, Shaft Angle
   - rootDia: 치저경, 이뿌리원경, Root Dia, df, Minor Dia (External), Major Dia (Internal)
   - tif: TIF, True Involute Form, 유효인볼루트경, dTIF
   - sap: SAP, Form dia, Form Diameter, 폼경, 물림시작경, Start of Active Profile, dFf, dFa, dF (Note: SAP and Form dia are identical — always map Form dia / Form Diameter to sap)
   - outerDia: 수정경, Mod Dia, Outer Dia (if separate from Tip Dia)
   - tipDia: TIP Dia, 이끝경, 이끝원경, da, Major Dia (External), Minor Dia (Internal)
   - ca: Ca, 치형 수정량, Tip Relief, Profile Relief
   - cb: Cb, 치선 수정량, End Relief
   - profileCrown: 프로파일 크라운, Profile Crowning, Cα
   - leadCrown: 리드 크라운, Lead Crowning, Crowning, Cβ
   - overPin: Pin dia, 오버핀, 핀간거리, M, MOP, MBP, Mdk, Mdi, Measurement Over/Between Pins/Balls
   - spanWk: 걸치기, 걸치기 이두께, Span, Wk, Base Tangent Length
   - gearDepth: 치고, 전치높이, Whole Depth, h
   - addendum: Addendum, 이끝높이, ha
   - dedendum: Dedendum, 이뿌리높이, hf
   - toothThickness: 이두께, 기준원 이두께, 이홈폭, Circular Tooth Thickness (s), Space Width (e)
   - measurePinDia: 기준핀, 핀경, Pin Diameter, Measuring Pin/Ball Dia, dp, dM
   - Spiral / Straight Bevel Gear specific fields (populate bevelSpecs when bevel gear table is detected, and convert degrees-minutes like 71°13' into decimal degrees = 71 + 13/60 = 71.2167):
     * summaryNo: SUMMARY N / Summary No. (string, e.g. "SEE NOTE 18")
     * handOfSpiral: HAND OF SPIRAL ("RH" or "LH")
     * faceWidthTol: Face Width tolerance string (e.g. "±0.100")
     * pitchAngleDeg: PITCH ANGLE / βx / δ (decimal degrees)
     * rootAngleDeg: ROOT ANGLE / γx / δf (decimal degrees)
     * faceAngleDeg: FACE ANGLE OF BLANK / αx / δa (decimal degrees)
     * outerConeDistance: OUTER CONE DISTANCE / Px / Re (mm)
     * outsideDiameter: OUTSIDE DIAMETER / Nx / da (mm)
     * backlashMin / backlashMax: CONTRIBUTION TO NORMAL BACKLASH range (mm, e.g. 0.150 and 0.200)
     * normalChordalThickness: NORMAL CHORDAL THICKNESS AT MEAN FACE (mm)
     * cutterRadius & cutterRadiusUnit: CUTTER AND GRINDING WHEEL RADIUS (keep native unit "inch" if marked with " or in, else "mm")
     * minWheelEdgeRadius & minWheelEdgeRadiusUnit: MINIMUM GRINDING WHEEL EDGE RADIUS (keep native unit "inch" if marked with " or in, else "mm")
     * datumRef: DATUMS reference string (e.g. "A - B AND C")
     * maxAdjacentSpacingError: MAX SPACING ERROR BETWEEN ADJACENT TEETH (mm)
     * maxOperatingSpacingError: MAX OPERATING SPACING ERROR (mm)
     * toothFlanksFormTol: TOOTH FLANKS FORM TOLERANCE (string, e.g. "SEE TABLE AND NOTE 18")
     * maxProfileErrorAdjacent: MAX PROFILE ERROR BETWEEN ADJACENT POINTS ALONG THE SAME ROW OR COLUMN (mm)
     * Also map MEAN SPIRAL ANGLE into basicSpecs.helixAngle (decimal degrees).
5. Tolerances:
   - If a row shows min and max limits (e.g. "45.162 ~ 45.192" or "MIN 45.162 / MAX 45.192"), put the nominal or midpoint in value and put min/max strings in tolMin / tolMax (or put deviation like "-0.020" and "+0.010" when ± or upper/lower deviations are shown).
   - If a single symmetric tolerance ±0.015 is shown, set tolMin: "-0.015" and tolMax: "+0.015".
6. Also list every text row you read in rawExtractedLines for user verification, and give a concise Korean summary in notes.`;

      const promptText = `Analyze this gear engineering specification image and extract all recognizable gear parameters into the JSON schema.
User unit hint: ${unitHint}.
Current selected gear type in app (context only, override if image clearly states another type): ${currentGearType || 'unknown'}.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: rawMime,
                data: cleanBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              gearType: {
                type: Type.STRING,
                description: 'One of: 인볼루트, 스플라인(EX), 스플라인(IN), 베벨기어',
              },
              unitDetected: {
                type: Type.STRING,
                description: 'Detected linear unit in image: mm, inch, or mixed',
              },
              notes: {
                type: Type.STRING,
                description: 'Short Korean summary of scanned specification and any unit conversions.',
              },
              basicSpecs: {
                type: Type.OBJECT,
                properties: {
                  module: { type: Type.NUMBER },
                  diametralPitch: { type: Type.NUMBER },
                  teeth: { type: Type.INTEGER },
                  pressureAngle: { type: Type.NUMBER },
                  helixAngle: { type: Type.NUMBER },
                  faceWidth: { type: Type.NUMBER },
                  boreDiameter: { type: Type.NUMBER },
                  profileShift: { type: Type.NUMBER },
                  backlash: { type: Type.NUMBER },
                  addendumCoef: { type: Type.NUMBER },
                  dedendumCoef: { type: Type.NUMBER },
                  filletRootRadius: { type: Type.NUMBER },
                  mateTeeth: { type: Type.INTEGER },
                  shaftAngle: { type: Type.NUMBER },
                },
              },
              fineTune: {
                type: Type.OBJECT,
                properties: {
                  rootDia: fineTuneItemSchema,
                  tif: fineTuneItemSchema,
                  sap: fineTuneItemSchema,
                  outerDia: fineTuneItemSchema,
                  tipDia: fineTuneItemSchema,
                  ca: fineTuneItemSchema,
                  cb: fineTuneItemSchema,
                  profileCrown: fineTuneItemSchema,
                  leadCrown: fineTuneItemSchema,
                  overPin: fineTuneItemSchema,
                  spanWk: fineTuneItemSchema,
                  gearDepth: fineTuneItemSchema,
                  addendum: fineTuneItemSchema,
                  dedendum: fineTuneItemSchema,
                  toothThickness: fineTuneItemSchema,
                  measurePinDia: fineTuneItemSchema,
                },
              },
              bevelSpecs: {
                type: Type.OBJECT,
                properties: {
                  summaryNo: { type: Type.STRING },
                  handOfSpiral: { type: Type.STRING, description: 'RH or LH' },
                  faceWidthTol: { type: Type.STRING },
                  pitchAngleDeg: { type: Type.NUMBER, description: 'Decimal degrees (e.g. 71°13\' -> 71.2167)' },
                  rootAngleDeg: { type: Type.NUMBER, description: 'Decimal degrees' },
                  faceAngleDeg: { type: Type.NUMBER, description: 'Decimal degrees' },
                  outerConeDistance: { type: Type.NUMBER, description: 'mm' },
                  outsideDiameter: { type: Type.NUMBER, description: 'mm' },
                  backlashMin: { type: Type.NUMBER, description: 'mm' },
                  backlashMax: { type: Type.NUMBER, description: 'mm' },
                  normalChordalThickness: { type: Type.NUMBER, description: 'mm' },
                  cutterRadius: { type: Type.NUMBER },
                  cutterRadiusUnit: { type: Type.STRING, description: 'inch or mm' },
                  minWheelEdgeRadius: { type: Type.NUMBER },
                  minWheelEdgeRadiusUnit: { type: Type.STRING, description: 'inch or mm' },
                  datumRef: { type: Type.STRING },
                  maxAdjacentSpacingError: { type: Type.NUMBER, description: 'mm' },
                  maxOperatingSpacingError: { type: Type.NUMBER, description: 'mm' },
                  toothFlanksFormTol: { type: Type.STRING },
                  maxProfileErrorAdjacent: { type: Type.NUMBER, description: 'mm' },
                },
              },
              rawExtractedLines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    rawValue: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: '이미지에서 분석 결과를 받지 못했습니다. 다시 시도해주세요.' });
        return;
      }

      const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
      res.json({ ok: true, result: parsedJson });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error: 'API 키 인증에 실패했습니다. Settings > Secrets 패널에서 GEMINI_API_KEY를 확인해주세요.',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.',
        });
        return;
      }
      console.error('[scan-spec] error:', msg);
      res.status(500).json({ error: `재원 이미지 분석 중 오류가 발생했습니다: ${msg.slice(0, 160)}` });
    }
  });

  // 1. GitHub Integration Status (verifies active token against GitHub /user)
  app.get('/api/github/status', async (req, res) => {
    const { clientId, clientSecret } = getGithubOAuthCredentials();
    const oauthConfigured = Boolean(clientId && clientSecret);
    const oauthHint =
      oauthConfigured && (clientId.length < 12 || clientSecret.length < 16)
        ? 'GITHUB_CLIENT_ID 또는 GITHUB_CLIENT_SECRET 값이 정상적인 GitHub OAuth App 키 형식(20자 이상)보다 짧습니다. GitHub Developer Settings에서 발급받은 실제 키로 업데이트하세요.'
        : null;
    const serverTokenConfigured = Boolean(getGithubServerToken());
    const ctx = extractGithubToken(req);

    let connected = false;
    let mode: 'oauth' | 'env' | null = null;
    let user: GithubSession['user'] | null = ctx?.user || null;
    let authError: string | null = null;

    if (ctx) {
      try {
        const uRes = await githubFetch(ctx.token, '/user');
        if (uRes.ok) {
          const uData = (await uRes.json()) as GithubSession['user'];
          user = {
            login: uData.login,
            name: uData.name,
            avatar_url: uData.avatar_url,
            html_url: uData.html_url,
          };
          connected = true;
          mode = ctx.mode;
        } else {
          connected = false;
          mode = null;
          user = null;
          if (ctx.mode === 'env' && oauthConfigured && !oauthHint) {
            authError =
              'OAuth 설정(GITHUB_CLIENT_ID / SECRET)은 정상 인식되었습니다. 상단 "GitHub OAuth 연결" 버튼으로 로그인하세요. (기존 GITHUB_TOKEN Secret은 유효하지 않으므로 OAuth만 사용 시 비워두셔도 됩니다.)';
          } else {
            authError = await parseGitHubError(
              uRes,
              `GitHub 토큰 검증에 실패했습니다 (HTTP ${uRes.status}).`
            );
          }
        }
      } catch {
        connected = false;
        mode = null;
        user = null;
        authError = 'GitHub API 서버에 연결할 수 없습니다.';
      }
    }

    res.json({
      oauthConfigured,
      serverTokenConfigured,
      connected,
      mode,
      user,
      authError,
      oauthHint,
      appUrl: resolveAppUrl(req),
      callbackUrl: getCallbackUrl(req),
    });
  });

  // 2. Construct GitHub OAuth Authorization URL
  app.get('/api/github/auth/url', (req, res) => {
    const { clientId, clientSecret } = getGithubOAuthCredentials();
    if (!clientId || !clientSecret) {
      res.status(400).json({
        error: 'GITHUB_CLIENT_ID 및 GITHUB_CLIENT_SECRET 환경 변수가 설정되지 않았습니다.',
      });
      return;
    }

    const now = Date.now();
    for (const [k, ts] of oauthStates.entries()) {
      if (now - ts > 10 * 60 * 1000) oauthStates.delete(k);
    }
    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, now);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getCallbackUrl(req),
      scope: 'repo read:user',
      state,
    });

    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  // 3. GitHub OAuth Callback (supports trailing slash)
  const callbackHandler = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const { clientId, clientSecret } = getGithubOAuthCredentials();

    if (!code || !state || !oauthStates.has(state) || !clientId || !clientSecret) {
      res.status(400).send('<html><body><p>유효하지 않은 GitHub OAuth 요청입니다.</p></body></html>');
      return;
    }
    oauthStates.delete(state);

    try {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: getCallbackUrl(req),
        }),
      });

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenJson.access_token) {
        const reason = String(tokenJson.error_description || tokenJson.error || '알 수 없는 오류')
          .replace(/[<>&"']/g, '');
        res
          .status(400)
          .send(
            `<!doctype html><html><head><meta charset="utf-8"><title>GitHub 인증 실패</title></head><body style="font-family:sans-serif;padding:24px;text-align:center;"><p>GitHub 액세스 토큰 발급에 실패했습니다.</p><p style="color:#b91c1c;font-size:13px;">${reason}</p></body></html>`
          );
        return;
      }

      const userRes = await githubFetch(tokenJson.access_token, '/user');
      if (!userRes.ok) {
        res.status(400).send('<html><body><p>GitHub 사용자 정보 조회에 실패했습니다.</p></body></html>');
        return;
      }
      const uData = (await userRes.json()) as GithubSession['user'];
      const rawId = crypto.randomBytes(24).toString('hex');
      const userObj: GithubSession['user'] = {
        login: uData.login,
        name: uData.name,
        avatar_url: uData.avatar_url,
        html_url: uData.html_url,
      };
      githubSessions.set(rawId, {
        accessToken: tokenJson.access_token,
        user: userObj,
        createdAt: Date.now(),
      });

      const signedToken = signSessionId(rawId);
      const safePayload = JSON.stringify({
        type: 'GITHUB_OAUTH_SUCCESS',
        sessionToken: signedToken,
        user: userObj,
      }).replace(/</g, '\\u003c');

      res.send(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>GitHub 인증 완료</title></head>
  <body style="font-family:sans-serif;padding:24px;text-align:center;">
    <p>GitHub 인증이 완료되었습니다. 창이 자동으로 닫힙니다...</p>
    <script>
      (function() {
        var payload = ${safePayload};
        if (window.opener) {
          window.opener.postMessage(payload, '*');
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`);
    } catch {
      res.status(500).send('<html><body><p>GitHub OAuth 처리 중 오류가 발생했습니다.</p></body></html>');
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], callbackHandler);

  // 4. Logout (revoke server-side session)
  app.post('/api/github/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const rawId = verifySignedSessionId(authHeader.slice('Bearer '.length).trim());
      if (rawId) githubSessions.delete(rawId);
    }
    res.json({ ok: true });
  });

  // 5. List Repositories
  app.get('/api/github/repos', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    try {
      const r = await githubFetch(ctx.token, '/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator');
      if (!r.ok) {
        const msg = await parseGitHubError(r, '저장소 목록을 가져올 수 없습니다.');
        res.status(r.status).json({ error: msg });
        return;
      }
      const repos = (await r.json()) as Array<{
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        html_url: string;
        updated_at: string;
        owner: { login: string };
      }>;
      res.json({
        repos: repos.map((repo) => ({
          id: repo.id,
          name: repo.name,
          fullName: repo.full_name,
          owner: repo.owner.login,
          isPrivate: repo.private,
          defaultBranch: repo.default_branch,
          htmlUrl: repo.html_url,
          updatedAt: repo.updated_at,
        })),
      });
    } catch {
      res.status(500).json({ error: 'GitHub 저장소 목록 요청 중 오류가 발생했습니다.' });
    }
  });

  // 6. Create Repository
  app.post('/api/github/repos', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const { name, description, isPrivate } = req.body as {
      name?: string;
      description?: string;
      isPrivate?: boolean;
    };

    if (!isValidRepoSegment(name)) {
      res.status(400).json({ error: '유효한 저장소 이름(영문, 숫자, -, _, .)을 입력하세요.' });
      return;
    }

    try {
      const r = await githubFetch(ctx.token, '/user/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: typeof description === 'string' ? description.slice(0, 200) : 'A.GEAR Engineering Data Repository',
          private: Boolean(isPrivate ?? true),
          auto_init: true,
        }),
      });
      if (!r.ok) {
        const errMsg = await parseGitHubError(r, '저장소 생성 실패');
        if (r.status === 403 && /Fine-Grained PAT|personal access token/i.test(errMsg)) {
          res.status(403).json({
            error:
              'Fine-Grained PAT는 API를 통한 새 저장소 생성이 제한됩니다 (HTTP 403). github.com에서 직접 공개(Public) 저장소를 생성한 뒤 목록을 새로고침하거나, Classic Token(repo 권한) 또는 GitHub OAuth로 연결해 주세요.',
          });
          return;
        }
        res.status(r.status).json({ error: errMsg });
        return;
      }
      const data = await r.json();
      const repo = data as {
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        html_url: string;
        updated_at: string;
        owner: { login: string };
      };
      res.json({
        repo: {
          id: repo.id,
          name: repo.name,
          fullName: repo.full_name,
          owner: repo.owner.login,
          isPrivate: repo.private,
          defaultBranch: repo.default_branch,
          htmlUrl: repo.html_url,
          updatedAt: repo.updated_at,
        },
      });
    } catch {
      res.status(500).json({ error: '저장소 생성 중 오류가 발생했습니다.' });
    }
  });

  // 7. Load A.GEAR Workspace JSON from GitHub Repository
  app.get('/api/github/workspace', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const { owner, repo, branch = 'main', path: filePath = 'data/agear-workspace.json' } = req.query;

    if (!isValidRepoSegment(owner) || !isValidRepoSegment(repo) || !isValidBranch(branch) || !isValidRepoPath(filePath)) {
      res.status(400).json({ error: '유효하지 않은 저장소 경로 파라미터입니다.' });
      return;
    }

    try {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
      const r = await githubFetch(ctx.token, apiPath);
      if (r.status === 404) {
        res.json({ exists: false, sha: null, workspace: null });
        return;
      }
      if (!r.ok) {
        const err = (await r.json()) as { message?: string };
        res.status(r.status).json({ error: err.message || 'GitHub 데이터 조회 실패' });
        return;
      }
      const fileData = (await r.json()) as { sha: string; content?: string; encoding?: string };
      const rawJson = Buffer.from(fileData.content || '', 'base64').toString('utf-8');
      const workspace = JSON.parse(rawJson);
      res.json({ exists: true, sha: fileData.sha, workspace });
    } catch {
      res.status(500).json({ error: 'GitHub에서 데이터를 불러오는 중 오류가 발생했습니다.' });
    }
  });

  // 8. Save / Commit A.GEAR Workspace JSON to GitHub Repository
  app.put('/api/github/workspace', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const { owner, repo, branch = 'main', path: filePath = 'data/agear-workspace.json', message, workspace } = req.body as {
      owner?: string;
      repo?: string;
      branch?: string;
      path?: string;
      message?: string;
      workspace?: unknown;
    };

    if (
      !isValidRepoSegment(owner) ||
      !isValidRepoSegment(repo) ||
      !isValidBranch(branch) ||
      !isValidRepoPath(filePath) ||
      !workspace ||
      typeof workspace !== 'object' ||
      Array.isArray(workspace)
    ) {
      res.status(400).json({ error: '유효하지 않은 저장소 또는 데이터 요청입니다.' });
      return;
    }

    try {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
      // Fetch current SHA if file already exists
      let existingSha: string | undefined;
      const headRes = await githubFetch(ctx.token, `${apiPath}?ref=${encodeURIComponent(branch)}`);
      if (headRes.ok) {
        const headJson = (await headRes.json()) as { sha?: string };
        existingSha = headJson.sha;
      }

      const contentBase64 = Buffer.from(JSON.stringify(workspace, null, 2), 'utf-8').toString('base64');
      const commitMsg =
        typeof message === 'string' && message.trim().length > 0
          ? message.trim().slice(0, 200)
          : `chore(agear): update workspace (${new Date().toISOString()})`;

      const putRes = await githubFetch(ctx.token, apiPath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMsg,
          content: contentBase64,
          branch,
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });

      const putJson = await putRes.json();
      if (!putRes.ok) {
        res.status(putRes.status).json({ error: (putJson as { message?: string }).message || 'GitHub 커밋 실패' });
        return;
      }

      const result = putJson as {
        content?: { sha?: string; html_url?: string };
        commit?: { sha?: string; html_url?: string };
      };
      res.json({
        ok: true,
        fileSha: result.content?.sha || null,
        commitSha: result.commit?.sha || null,
        commitUrl: result.commit?.html_url || null,
      });
    } catch {
      res.status(500).json({ error: 'GitHub 저장소 커밋 중 오류가 발생했습니다.' });
    }
  });

  // 9. List Commit History for Workspace File
  app.get('/api/github/commits', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const { owner, repo, branch = 'main', path: filePath = 'data/agear-workspace.json' } = req.query;

    if (!isValidRepoSegment(owner) || !isValidRepoSegment(repo) || !isValidBranch(branch) || !isValidRepoPath(filePath)) {
      res.status(400).json({ error: '유효하지 않은 저장소 경로입니다.' });
      return;
    }

    try {
      const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(filePath)}&per_page=15`;
      const r = await githubFetch(ctx.token, apiPath);
      if (!r.ok) {
        res.json({ commits: [] });
        return;
      }
      const rows = (await r.json()) as Array<{
        sha: string;
        html_url: string;
        commit: { message: string; author: { name: string; date: string } };
      }>;
      res.json({
        commits: rows.map((c) => ({
          sha: c.sha,
          shortSha: c.sha.slice(0, 7),
          message: c.commit.message,
          author: c.commit.author.name,
          date: c.commit.author.date,
          htmlUrl: c.html_url,
        })),
      });
    } catch {
      res.status(500).json({ error: '커밋 히스토리 조회 실패' });
    }
  });

  // 10. Restore Workspace Snapshot from Specific Commit SHA
  app.get('/api/github/snapshot', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const { owner, repo, sha, path: filePath = 'data/agear-workspace.json' } = req.query;

    if (!isValidRepoSegment(owner) || !isValidRepoSegment(repo) || !isValidSha(sha) || !isValidRepoPath(filePath)) {
      res.status(400).json({ error: '유효하지 않은 커밋 스냅샷 요청입니다.' });
      return;
    }

    try {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(sha)}`;
      const r = await githubFetch(ctx.token, apiPath);
      if (!r.ok) {
        res.status(r.status).json({ error: '스냅샷을 불러올 수 없습니다.' });
        return;
      }
      const fileData = (await r.json()) as { content?: string };
      const rawJson = Buffer.from(fileData.content || '', 'base64').toString('utf-8');
      res.json({ workspace: JSON.parse(rawJson) });
    } catch {
      res.status(500).json({ error: '스냅샷 복원 중 오류가 발생했습니다.' });
    }
  });

  // 11. Query GitHub Pages Status for Target Repository
  app.get('/api/github/pages', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const { owner, repo } = req.query;

    if (!isValidRepoSegment(owner) || !isValidRepoSegment(repo)) {
      res.status(400).json({ error: '유효하지 않은 저장소 이름입니다.' });
      return;
    }

    const fallbackUrl = computeDefaultPagesUrl(owner, repo);
    try {
      const repoRes = await githubFetch(ctx.token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
      let isPrivateRepo: boolean | undefined;
      if (repoRes.ok) {
        const repoJson = (await repoRes.json()) as { private?: boolean };
        isPrivateRepo = Boolean(repoJson.private);
      }

      const pagesRes = await githubFetch(
        ctx.token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pages`
      );
      if (pagesRes.status === 404) {
        res.json({
          enabled: false,
          url: fallbackUrl,
          status: null,
          branch: null,
          path: null,
          isPrivateRepo,
        });
        return;
      }
      if (!pagesRes.ok) {
        const msg = await parseGitHubError(pagesRes, 'GitHub Pages 상태를 조회할 수 없습니다.');
        res.status(pagesRes.status).json({ error: msg });
        return;
      }
      const pData = (await pagesRes.json()) as {
        html_url?: string;
        status?: string | null;
        source?: { branch?: string; path?: string };
      };
      const safeUrl =
        typeof pData.html_url === 'string' && pData.html_url.startsWith('https://')
          ? pData.html_url
          : fallbackUrl;
      res.json({
        enabled: true,
        url: safeUrl,
        status: pData.status || 'built',
        branch: pData.source?.branch || null,
        path: pData.source?.path || '/',
        isPrivateRepo,
      });
    } catch {
      res.status(500).json({ error: 'GitHub Pages 상태 확인 중 오류가 발생했습니다.' });
    }
  });

  // 12. Build & Publish Static A.GEAR App Directly to GitHub Pages (github.io)
  app.post('/api/github/pages/deploy', requireGithubAuth, async (req, res) => {
    const ctx = (req as Request & { githubCtx: NonNullable<ReturnType<typeof extractGithubToken>> }).githubCtx;
    const {
      owner,
      repo,
      branch = 'gh-pages',
      includeCurrentWorkspace = true,
      workspace,
      commitMessage,
    } = req.body as {
      owner?: string;
      repo?: string;
      branch?: string;
      includeCurrentWorkspace?: boolean;
      workspace?: unknown;
      commitMessage?: string;
    };

    if (!isValidRepoSegment(owner) || !isValidRepoSegment(repo) || !isValidBranch(branch)) {
      res.status(400).json({ error: '유효하지 않은 저장소 또는 배포 브랜치 이름입니다.' });
      return;
    }

    if (pagesDeployInFlight) {
      res.status(409).json({ error: '이미 GitHub Pages 빌드 및 배포가 진행 중입니다. 잠시 후 다시 시도하세요.' });
      return;
    }

    pagesDeployInFlight = true;
    const tempOutDir = path.join(os.tmpdir(), `agear-pages-${crypto.randomUUID()}`);

    try {
      // Step 1: Verify repo access and check if empty
      const repoApiBase = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
      const repoRes = await githubFetch(ctx.token, repoApiBase);
      if (!repoRes.ok) {
        const msg = await parseGitHubError(repoRes, '대상 저장소에 접근할 수 없습니다.');
        res.status(repoRes.status).json({ error: msg });
        return;
      }
      const repoInfo = (await repoRes.json()) as { private?: boolean; size?: number; default_branch?: string };

      // Step 2: Programmatic Vite production static build with relative base './'
      const { build: viteBuild } = await import('vite');
      await viteBuild({
        root: __dirname,
        base: './',
        logLevel: 'silent',
        build: {
          outDir: tempOutDir,
          emptyOutDir: true,
        },
      });

      // Step 3: Add GitHub Pages helpers (.nojekyll, 404.html, optional sanitized published-workspace.json)
      fs.writeFileSync(path.join(tempOutDir, '.nojekyll'), '');
      const builtIndex = path.join(tempOutDir, 'index.html');
      if (fs.existsSync(builtIndex)) {
        fs.copyFileSync(builtIndex, path.join(tempOutDir, '404.html'));
      }
      if (
        includeCurrentWorkspace &&
        workspace &&
        typeof workspace === 'object' &&
        !Array.isArray(workspace)
      ) {
        const safeWorkspace = sanitizeWorkspaceForPublicPages(workspace as Record<string, unknown>);
        fs.writeFileSync(
          path.join(tempOutDir, 'published-workspace.json'),
          JSON.stringify(safeWorkspace, null, 2),
          'utf-8'
        );
      }

      const files = collectStaticBuildFiles(tempOutDir);
      if (files.length === 0) {
        res.status(500).json({ error: '정적 빌드 결과 파일이 비어 있습니다.' });
        return;
      }

      // Step 4: Check target branch ref (and initialize empty repo if necessary)
      const encodedBranchRef = branch.split('/').map(encodeURIComponent).join('/');
      let parentCommitSha: string | null = null;
      const refCheckRes = await githubFetch(ctx.token, `${repoApiBase}/git/ref/heads/${encodedBranchRef}`);
      if (refCheckRes.ok) {
        const refData = (await refCheckRes.json()) as { object?: { sha?: string } };
        parentCommitSha = refData.object?.sha || null;
      } else if (refCheckRes.status === 409) {
        // Brand-new completely empty repository — initialize with .nojekyll via Contents API
        const initRes = await githubFetch(ctx.token, `${repoApiBase}/contents/.nojekyll`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'chore(pages): initialize GitHub Pages repository',
            content: '',
            branch,
          }),
        });
        if (!initRes.ok) {
          const msg = await parseGitHubError(initRes, '빈 저장소 초기화에 실패했습니다.');
          res.status(initRes.status).json({ error: msg });
          return;
        }
        const retryRef = await githubFetch(ctx.token, `${repoApiBase}/git/ref/heads/${encodedBranchRef}`);
        if (retryRef.ok) {
          const refData = (await retryRef.json()) as { object?: { sha?: string } };
          parentCommitSha = refData.object?.sha || null;
        }
      }

      // Step 5: Upload all static build files as Git Blobs in bounded batches
      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
      const BATCH_SIZE = 5;
      for (let i = 0; i < files.length; i += BATCH_SIZE) {
        const batch = files.slice(i, i + BATCH_SIZE);
        const uploaded = await Promise.all(
          batch.map(async (f) => {
            const blobRes = await githubFetch(ctx.token, `${repoApiBase}/git/blobs`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                content: f.contentBase64,
                encoding: 'base64',
              }),
            });
            if (!blobRes.ok) {
              const msg = await parseGitHubError(blobRes, `파일 업로드 실패 (${f.relPath})`);
              throw new Error(msg);
            }
            const blobJson = (await blobRes.json()) as { sha: string };
            return {
              path: f.relPath,
              mode: '100644' as const,
              type: 'blob' as const,
              sha: blobJson.sha,
            };
          })
        );
        treeEntries.push(...uploaded);
      }

      // Step 6: Create full Git Tree (cleanly replaces old hashed assets)
      const treeRes = await githubFetch(ctx.token, `${repoApiBase}/git/trees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tree: treeEntries }),
      });
      if (!treeRes.ok) {
        const msg = await parseGitHubError(treeRes, 'Git 트리 생성에 실패했습니다.');
        res.status(treeRes.status).json({ error: msg });
        return;
      }
      const treeJson = (await treeRes.json()) as { sha: string };

      // Step 7: Create Commit
      const safeCommitMsg =
        typeof commitMessage === 'string' && commitMessage.trim().length > 0
          ? commitMessage.trim().slice(0, 200)
          : `deploy(pages): publish A.GEAR to GitHub Pages (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`;
      const commitRes = await githubFetch(ctx.token, `${repoApiBase}/git/commits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: safeCommitMsg,
          tree: treeJson.sha,
          parents: parentCommitSha ? [parentCommitSha] : [],
        }),
      });
      if (!commitRes.ok) {
        const msg = await parseGitHubError(commitRes, 'Git 커밋 생성에 실패했습니다.');
        res.status(commitRes.status).json({ error: msg });
        return;
      }
      const commitJson = (await commitRes.json()) as { sha: string; html_url?: string };

      // Step 8: Create or Update Branch Ref
      if (parentCommitSha) {
        const patchRefRes = await githubFetch(ctx.token, `${repoApiBase}/git/refs/heads/${encodedBranchRef}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sha: commitJson.sha, force: false }),
        });
        if (!patchRefRes.ok) {
          const msg = await parseGitHubError(patchRefRes, `브랜치(${branch}) 업데이트에 실패했습니다.`);
          res.status(patchRefRes.status).json({ error: msg });
          return;
        }
      } else {
        const createRefRes = await githubFetch(ctx.token, `${repoApiBase}/git/refs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: `refs/heads/${branch}`,
            sha: commitJson.sha,
          }),
        });
        if (!createRefRes.ok) {
          const msg = await parseGitHubError(createRefRes, `브랜치(${branch}) 생성에 실패했습니다.`);
          res.status(createRefRes.status).json({ error: msg });
          return;
        }
      }

      // Step 9: Enable or Update GitHub Pages Source automatically
      let pagesUrl = computeDefaultPagesUrl(owner, repo);
      let pagesEnabled = false;
      let pagesNotice: string | null = null;

      const existingPagesRes = await githubFetch(ctx.token, `${repoApiBase}/pages`);
      if (existingPagesRes.ok) {
        const existingPages = (await existingPagesRes.json()) as {
          html_url?: string;
          source?: { branch?: string; path?: string };
        };
        if (typeof existingPages.html_url === 'string' && existingPages.html_url.startsWith('https://')) {
          pagesUrl = existingPages.html_url;
        }
        pagesEnabled = true;
        if (existingPages.source?.branch !== branch || existingPages.source?.path !== '/') {
          const updatePagesRes = await githubFetch(ctx.token, `${repoApiBase}/pages`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: { branch, path: '/' },
            }),
          });
          if (!updatePagesRes.ok) {
            pagesNotice = `파일은 ${branch} 브랜치에 배포되었으나 Pages 소스 브랜치 자동 변경에 실패했습니다. GitHub 저장소 Settings > Pages에서 브랜치를 '${branch} / (root)'로 지정해주세요.`;
          }
        }
      } else if (existingPagesRes.status === 404) {
        const enableRes = await githubFetch(ctx.token, `${repoApiBase}/pages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: { branch, path: '/' },
          }),
        });
        if (enableRes.ok) {
          const enableJson = (await enableRes.json()) as { html_url?: string };
          if (typeof enableJson.html_url === 'string' && enableJson.html_url.startsWith('https://')) {
            pagesUrl = enableJson.html_url;
          }
          pagesEnabled = true;
        } else {
          pagesEnabled = false;
          if (repoInfo.private) {
            pagesNotice =
              '정적 파일 배포는 완료되었으나, 비공개(Private) 저장소는 GitHub 무료 플랜에서 Pages 자동 활성화가 제한됩니다. 저장소를 Public으로 변경하거나 GitHub Settings > Pages에서 직접 활성화하세요.';
          } else {
            const errMsg = await parseGitHubError(enableRes, 'Pages 자동 활성화 실패');
            pagesNotice = `정적 파일 배포는 완료되었으나 Pages 자동 활성화에 실패했습니다(${errMsg}). GitHub 저장소 Settings > Pages에서 '${branch} / (root)'를 선택하세요.`;
          }
        }
      } else if (existingPagesRes.status === 403) {
        pagesEnabled = false;
        pagesNotice = `정적 파일은 '${branch}' 브랜치에 정상 배포되었습니다! 다만 현재 토큰에 Pages 권한이 없어 자동 활성화만 건너뛰었으므로, GitHub 저장소 Settings > Pages에서 Source 브랜치를 '${branch} / (root)'로 한 번만 설정해 주세요.`;
      }

      const safeCommitUrl =
        typeof commitJson.html_url === 'string' && commitJson.html_url.startsWith('https://')
          ? commitJson.html_url
          : `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commit/${commitJson.sha}`;

      res.json({
        ok: true,
        pagesUrl,
        branch,
        commitSha: commitJson.sha,
        commitUrl: safeCommitUrl,
        filesCount: files.length,
        pagesEnabled,
        pagesNotice,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub Pages 배포 중 오류가 발생했습니다.';
      res.status(500).json({ error: msg });
    } finally {
      pagesDeployInFlight = false;
      try {
        if (fs.existsSync(tempOutDir)) {
          fs.rmSync(tempOutDir, { recursive: true, force: true });
        }
      } catch {
        // ignore temp cleanup errors
      }
    }
  });

  // 13. Standalone Single-File HTML Program Export (GET / POST /api/export/html)
  let cachedStandaloneBaseHtml: string | null = null;
  let standaloneBuildPromise: Promise<string> | null = null;

  const getOrBuildStandaloneBaseHtml = async (forceRebuild = false): Promise<string> => {
    if (!forceRebuild && cachedStandaloneBaseHtml) {
      return cachedStandaloneBaseHtml;
    }
    if (!standaloneBuildPromise) {
      standaloneBuildPromise = buildStandaloneBaseHtml(__dirname)
        .then((html) => {
          cachedStandaloneBaseHtml = html;
          return html;
        })
        .finally(() => {
          standaloneBuildPromise = null;
        });
    }
    return standaloneBuildPromise;
  };

  app.get('/api/export/html', async (req, res) => {
    try {
      const rebuild = req.query.rebuild === '1';
      const baseHtml = await getOrBuildStandaloneBaseHtml(rebuild);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="A.GEAR_${stamp}.html"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(baseHtml);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '단일 HTML 프로그램 생성 중 오류가 발생했습니다.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/export/html', async (req, res) => {
    try {
      const { workspace, rebuild } = (req.body || {}) as {
        workspace?: unknown;
        rebuild?: boolean;
      };
      const baseHtml = await getOrBuildStandaloneBaseHtml(Boolean(rebuild));
      const finalHtml = injectWorkspaceIntoStandaloneHtml(baseHtml, workspace);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="A.GEAR_${stamp}.html"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(finalHtml);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '단일 HTML 프로그램 생성 중 오류가 발생했습니다.';
      res.status(500).json({ error: msg });
    }
  });

  // 14. Modeling-Only Standalone Single-File HTML Export (GET / POST /api/export/modeling-html)
  let cachedModelingBaseHtml: string | null = null;
  let modelingBuildPromise: Promise<string> | null = null;

  const getOrBuildModelingBaseHtml = async (forceRebuild = false): Promise<string> => {
    if (!forceRebuild && cachedModelingBaseHtml) {
      return cachedModelingBaseHtml;
    }
    if (!modelingBuildPromise) {
      modelingBuildPromise = buildStandaloneModelingBaseHtml(__dirname)
        .then((html) => {
          cachedModelingBaseHtml = html;
          return html;
        })
        .finally(() => {
          modelingBuildPromise = null;
        });
    }
    return modelingBuildPromise;
  };

  app.get('/api/export/modeling-html', async (req, res) => {
    try {
      const rebuild = req.query.rebuild === '1';
      const baseHtml = await getOrBuildModelingBaseHtml(rebuild);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="A.GEAR_Modeling_${stamp}.html"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(baseHtml);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '모델링 단일 HTML 생성 중 오류가 발생했습니다.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/export/modeling-html', async (req, res) => {
    try {
      const { workspace, rebuild } = (req.body || {}) as {
        workspace?: unknown;
        rebuild?: boolean;
      };
      const baseHtml = await getOrBuildModelingBaseHtml(Boolean(rebuild));
      const finalHtml = injectModelingWorkspaceIntoStandaloneHtml(baseHtml, workspace);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="A.GEAR_Modeling_${stamp}.html"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(finalHtml);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '모델링 단일 HTML 생성 중 오류가 발생했습니다.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Frontend Vite Dev Middleware or Static Production Build
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Ensure dist directory check for cleanly typed build
  void fs;

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`A.GEAR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start A.GEAR server:', err);
  process.exit(1);
});
