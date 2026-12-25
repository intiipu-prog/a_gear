import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, Eye, EyeOff, Maximize2, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  DiameterLineStyleMap,
  GearDesignSpecs,
  GearFeatureFocusKey,
  GearType,
} from '../types/gear';
import { resolveDiameterLineStyles } from '../utils/diameterLineStyles';
import { buildGear3DGroup, Gear3DBuildResult } from '../utils/gearGeometry3D';
import { calculateGearMetrics } from '../utils/gearMath';

interface GearViewport3DProps {
  mode: 'full' | 'singleTooth';
  title: string;
  gearType: GearType;
  specs: GearDesignSpecs;
  accentColor?: string;
  diameterLineStyles?: DiameterLineStyleMap;
  focusedFeatures?: GearFeatureFocusKey[];
  comparisonSpecs?: GearDesignSpecs | null;
  variant?: 'card' | 'board' | 'modal';
  onExpand?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.06,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const GearViewport3D: React.FC<GearViewport3DProps> = ({
  mode,
  title,
  gearType,
  specs,
  accentColor = '#2563eb',
  diameterLineStyles,
  focusedFeatures = [],
  comparisonSpecs = null,
  variant = 'card',
  onExpand,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const [showEdges, setShowEdges] = useState(true);
  const [showPitchGuide, setShowPitchGuide] = useState(true);
  const [autoSpin, setAutoSpin] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const metrics = useMemo(() => calculateGearMetrics(gearType, specs), [gearType, specs]);
  const compMetrics = useMemo(
    () => (comparisonSpecs ? calculateGearMetrics(gearType, comparisonSpecs) : null),
    [gearType, comparisonSpecs]
  );
  const resolvedStyles = useMemo(
    () => resolveDiameterLineStyles(diameterLineStyles),
    [diameterLineStyles]
  );
  const simBaseStyle = resolvedStyles.simulationBase;
  const simStyle = resolvedStyles.simulation;

  const sceneCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    shadowPlane: THREE.Mesh;
    gridHelper: THREE.GridHelper;
    gearBuild: Gear3DBuildResult | null;
    isSoftwareGl: boolean;
    autoSpin: boolean;
    lastRadius: number;
    requestRender: () => void;
    resetCamera: (radius?: number) => void;
    zoomCamera: (factor: number) => void;
  } | null>(null);

  // Sync autoSpin ref & kick loop when toggled
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.autoSpin = autoSpin && !ctx.isSoftwareGl;
    ctx.controls.autoRotate = ctx.autoSpin;
    ctx.requestRender();
  }, [autoSpin]);

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(120, container.clientWidth);
    const initH = Math.max(120, container.clientHeight);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const applyThemeColors = () => {
      const isDark = document.documentElement.classList.contains('dark');
      const bgHex = isDark ? 0x090f1d : 0xf4f7fb;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 240, 900);
    };
    applyThemeColors();

    // Procedural Studio Environment Map (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 2000);
    camera.position.set(45, 32, 62);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.6;
    controls.minDistance = 4;
    controls.maxDistance = 600;

    // 3-Point Warm/Cool Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.15);
    keyLight.position.set(55, 75, 65);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.05);
    rimLight.position.set(-55, 25, -55);
    scene.add(rimLight);

    // Contact shadow plane & reference grid
    const shadowTex = createContactShadowTexture();
    shadowTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const shadowGeom = new THREE.PlaneGeometry(1, 1);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    });
    const shadowPlane = new THREE.Mesh(shadowGeom, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.renderOrder = 1;
    scene.add(shadowPlane);

    const gridHelper = new THREE.GridHelper(120, 14, 0x94a3b8, 0xcbd5e1);
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.28;
    scene.add(gridHelper);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const moving = controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          const keepGoing =
            renderDirty ||
            (sceneCtxRef.current?.autoSpin ?? false) ||
            (moving && !isSoftwareGl);
          if (keepGoing) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const resetCamera = (radiusOverride?: number) => {
      const r = radiusOverride ?? sceneCtxRef.current?.lastRadius ?? 28;
      const dist =
        mode === 'singleTooth'
          ? Math.max(8, r * 2.55)
          : Math.max(12, r * 2.65);
      camera.position.set(
        dist * (mode === 'singleTooth' ? 0.62 : 0.56),
        dist * (mode === 'singleTooth' ? 0.34 : 0.42),
        dist * (mode === 'singleTooth' ? 0.72 : 0.76)
      );
      camera.near = Math.max(0.05, r * 0.02);
      camera.far = Math.max(400, r * 25);
      camera.updateProjectionMatrix();
      controls.target.set(0, 0, 0);
      controls.minDistance = Math.max(2, r * 0.65);
      controls.maxDistance = Math.max(120, r * 9);
      controls.update();
      requestRender();
    };

    const zoomCamera = (factor: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextDist = THREE.MathUtils.clamp(
        offset.length() * factor,
        controls.minDistance,
        controls.maxDistance
      );
      offset.setLength(nextDist);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      requestRender();
    };

    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(80, container.clientWidth);
      const h = Math.max(80, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    const themeObserver = new MutationObserver(() => {
      applyThemeColors();
      requestRender();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    sceneCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      keyLight,
      shadowPlane,
      gridHelper,
      gearBuild: null,
      isSoftwareGl,
      autoSpin: false,
      lastRadius: 28,
      requestRender,
      resetCamera,
      zoomCamera,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      if (sceneCtxRef.current?.gearBuild) {
        scene.remove(sceneCtxRef.current.gearBuild.group);
        sceneCtxRef.current.gearBuild.dispose();
      }
      shadowGeom.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      gridHelper.geometry.dispose();
      (gridHelper.material as THREE.Material).dispose();
      envTex.dispose();
      renderer.dispose();
      sceneCtxRef.current = null;
    };
  }, [mode]);

  // Rebuild only gear geometry when parameters / toggles change
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    if (ctx.gearBuild) {
      ctx.scene.remove(ctx.gearBuild.group);
      ctx.gearBuild.dispose();
      ctx.gearBuild = null;
    }

    const built = buildGear3DGroup(gearType, specs, accentColor, mode, {
      showEdges,
      showPitchGuide,
      diameterLineStyles,
      focusedFeatures,
      comparisonSpecs,
    });
    ctx.gearBuild = built;
    ctx.scene.add(built.group);

    // Ground contact shadow & grid cleanly below model bounding box
    const box = new THREE.Box3().setFromObject(built.group);
    const groundY = box.min.y - built.radius * 0.08;
    ctx.shadowPlane.position.set(0, groundY, 0);
    ctx.shadowPlane.scale.set(built.radius * 2.7, built.radius * 2.7, 1);

    ctx.gridHelper.position.set(0, groundY - 0.04, 0);
    const gridScale = Math.max(0.2, (built.radius * 3.4) / 120);
    ctx.gridHelper.scale.set(gridScale, 1, gridScale);

    // Update shadow camera frustum around gear
    const d = built.radius * 1.6;
    ctx.keyLight.position.set(d * 1.4, d * 1.9, d * 1.6);
    ctx.keyLight.shadow.camera.left = -d;
    ctx.keyLight.shadow.camera.right = d;
    ctx.keyLight.shadow.camera.top = d;
    ctx.keyLight.shadow.camera.bottom = -d;
    ctx.keyLight.shadow.camera.near = Math.max(0.1, d * 0.2);
    ctx.keyLight.shadow.camera.far = d * 7;
    ctx.keyLight.shadow.camera.updateProjectionMatrix();

    // Update fog depth relative to gear radius
    if (ctx.scene.fog instanceof THREE.Fog) {
      ctx.scene.fog.near = built.radius * 5;
      ctx.scene.fog.far = built.radius * 18;
    }

    // Re-frame camera if scale jumped significantly or initial load
    const prevR = ctx.lastRadius;
    const ratio = prevR > 0 ? Math.abs(built.radius - prevR) / prevR : 1;
    ctx.lastRadius = built.radius;
    if (ratio > 0.22) {
      ctx.resetCamera(built.radius);
    } else {
      ctx.requestRender();
    }
  }, [
    gearType,
    specs,
    accentColor,
    mode,
    showEdges,
    showPitchGuide,
    diameterLineStyles,
    focusedFeatures,
    comparisonSpecs,
  ]);

  const helixShown =
    gearType === '인볼루트' || gearType === '베벨기어' ? Number(specs.helixAngle) || 0 : 0;

  const isModal = variant === 'modal';

  return (
    <div
      className={
        isModal
          ? 'flex flex-col h-full w-full bg-white dark:bg-slate-950 overflow-hidden'
          : variant === 'board'
            ? 'overflow-hidden bg-white dark:bg-slate-950 flex flex-col h-full'
            : 'border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950 flex flex-col h-full'
      }
    >
      {/* Header Toolbar */}
      <div className="flex items-center justify-between gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        {onExpand && !isModal ? (
          <button
            type="button"
            onClick={onExpand}
            title="클릭하여 확대 팝업으로 보기"
            className="flex items-center gap-1.5 min-w-0 text-left hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
          >
            <Box className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {title}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0">
            <Box className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {title}
            </span>
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowPitchGuide((v) => !v)}
            title="피치원 가이드 표시"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded border cursor-pointer ${
              showPitchGuide
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                : 'bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-700'
            }`}
          >
            {showPitchGuide ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
            <span>피치원</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEdges((v) => !v)}
            title="CAD 외곽선 표시"
            className={`px-1.5 py-0.5 text-[10px] font-medium rounded border cursor-pointer ${
              showEdges
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                : 'bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-700'
            }`}
          >
            엣지
          </button>

          <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
            <button
              type="button"
              onClick={() => sceneCtxRef.current?.zoomCamera(0.8)}
              title="확대"
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ZoomIn className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() => sceneCtxRef.current?.zoomCamera(1.25)}
              title="축소"
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <ZoomOut className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() => sceneCtxRef.current?.resetCamera()}
              title="카메라 뷰 초기화"
              className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAutoSpin((v) => !v)}
            title={autoSpin ? '자동 회전 정지' : '자동 회전'}
            style={
              autoSpin
                ? { backgroundColor: 'var(--agear-accent)', borderColor: 'var(--agear-accent)' }
                : undefined
            }
            className={`p-1 rounded-md border transition-colors cursor-pointer ${
              autoSpin
                ? 'text-white shadow-xs'
                : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {autoSpin ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
          </button>

          {onExpand && !isModal && (
            <button
              type="button"
              onClick={onExpand}
              title="팝업으로 크게 보기"
              className="p-1 rounded border bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-blue-600 hover:border-blue-300 dark:hover:text-blue-400 cursor-pointer"
            >
              <Maximize2 className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive WebGL Viewport (no backdrop-blur over WebGL) */}
      <div
        className={`relative w-full select-none overflow-hidden bg-slate-100 dark:bg-slate-950 ${
          isModal ? 'flex-1 min-h-[320px]' : 'h-[310px]'
        }`}
        onPointerDown={(e) => {
          if (e.button === 0) {
            pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
          }
        }}
        onPointerUp={(e) => {
          const down = pointerDownPosRef.current;
          pointerDownPosRef.current = null;
          if (!down || !onExpand || isModal || e.button !== 0) return;
          const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          if (dist < 4) {
            onExpand();
          }
        }}
      >
        {webglError ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500">
            <span>3D WebGL 뷰포트를 초기화할 수 없습니다.</span>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}

        {compMetrics && (
          <div className="pointer-events-none absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono">
            <div
              className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border text-slate-800 dark:text-slate-100 shadow-xs"
              style={{ borderColor: simStyle.color }}
            >
              <span
                className="inline-flex items-center gap-1 font-bold"
                style={{ color: simBaseStyle.color }}
              >
                <span
                  className="w-2 h-2 rounded-xs border"
                  style={{
                    backgroundColor: simBaseStyle.visible ? simBaseStyle.color : 'transparent',
                    borderColor: simBaseStyle.color,
                  }}
                />
                <span>{simBaseStyle.visible ? '기존' : '기존(숨김)'}</span>
              </span>
              <span
                className="inline-flex items-center gap-1 font-bold"
                style={{ color: simStyle.color }}
              >
                <span
                  className="w-2 h-2 rounded-xs border"
                  style={{
                    backgroundColor: simStyle.visible ? simStyle.color : 'transparent',
                    borderColor: simStyle.color,
                  }}
                />
                <span>{simStyle.visible ? '검토' : '검토(숨김)'}</span>
              </span>
              <span className="text-[9.5px] text-slate-500 dark:text-slate-400">
                Δs={compMetrics.toothThickness - metrics.toothThickness >= 0 ? '+' : ''}
                {(compMetrics.toothThickness - metrics.toothThickness).toFixed(3)} · Δdf=
                {compMetrics.rootDiameter - metrics.rootDiameter >= 0 ? '+' : ''}
                {(compMetrics.rootDiameter - metrics.rootDiameter).toFixed(3)} · Δh=
                {compMetrics.gearDepth - metrics.gearDepth >= 0 ? '+' : ''}
                {(compMetrics.gearDepth - metrics.gearDepth).toFixed(3)}
              </span>
            </div>
          </div>
        )}

        {/* Solid/Opaque Spec Chip Overlay (no backdrop-filter) */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[10px] font-mono">
          <div className="px-2 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 truncate">
            {mode === 'full'
              ? `z=${specs.teeth} · β=${helixShown}° · b=${specs.faceWidth}mm`
              : `s=${metrics.toothThickness.toFixed(3)} · h=${metrics.gearDepth.toFixed(2)} · β=${helixShown}°`}
          </div>
          <div className="px-1.5 py-0.5 rounded bg-slate-900/85 text-slate-100 shrink-0">
            {isModal ? '드래그 회전 · 휠 줌' : '클릭 확대 · 드래그 회전'}
          </div>
        </div>
      </div>

      {/* Compact Footer Readout */}
      <div
        onClick={!isModal && onExpand ? onExpand : undefined}
        className={`px-3 py-2 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2 shrink-0 ${
          !isModal && onExpand ? 'cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors' : ''
        }`}
      >
        {mode === 'full' ? (
          <>
            <span className="text-slate-500 dark:text-slate-400">외경 / 치저경</span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
              {metrics.tipDiameter.toFixed(2)} / {metrics.rootDiameter.toFixed(2)} mm
            </span>
          </>
        ) : (
          <>
            <span className="text-slate-500 dark:text-slate-400">이끝 / 이뿌리</span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
              ha={metrics.addendum.toFixed(2)} / hf={metrics.dedendum.toFixed(2)} mm
            </span>
          </>
        )}
      </div>
    </div>
  );
};
