import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';
import { GearDesignSpecs, GearType, HobToolSpecs } from '../types/gear';
import { HobSimulationResult } from '../utils/hobSimulation';
import {
  buildGeneratingMachining3DScene,
  Generating3DMode,
  GeneratingMachining3DBuild,
} from '../utils/generatingMachining3D';

interface GeneratingMachining3DViewportProps {
  mode: Generating3DMode;
  onChangeMode: (mode: Generating3DMode) => void;
  hobSpecs: HobToolSpecs;
  gearType: GearType;
  gearSpecs: GearDesignSpecs;
  sim: HobSimulationResult;
  progress: number;
  isPlaying: boolean;
}

type CameraPresetId = 'hero' | 'contact' | 'top';

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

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

function getCameraPresetVectors(
  preset: CameraPresetId,
  mode: Generating3DMode,
  radius: number,
  isInternalWorkpiece: boolean
): { pos: [number, number, number]; target: [number, number, number] } {
  const s = Math.max(22, radius);

  if (mode === 'shaper') {
    if (preset === 'contact') {
      return {
        pos: [s * 0.28, s * 0.24, s * 0.76],
        target: [isInternalWorkpiece ? s * 0.14 : s * 0.26, s * 0.04, 0],
      };
    }
    if (preset === 'top') {
      return {
        pos: [s * 0.16, s * 1.5, s * 0.38],
        target: [isInternalWorkpiece ? 0 : s * 0.16, 0, 0],
      };
    }
    // Elevated 3/4 view highlighting vertical spindle ram & reciprocating pinion mesh
    return {
      pos: [s * 0.3, s * 0.64, s * 1.42],
      target: [isInternalWorkpiece ? 0 : s * 0.16, s * 0.14, 0],
    };
  }

  if (mode === 'skiving') {
    if (preset === 'contact') {
      return {
        pos: [s * 0.28, s * 0.32, s * 0.78],
        target: [isInternalWorkpiece ? s * 0.14 : s * 0.28, s * 0.04, 0],
      };
    }
    if (preset === 'top') {
      return {
        pos: [s * 0.16, s * 1.48, s * 0.44],
        target: [isInternalWorkpiece ? 0 : s * 0.14, 0, 0],
      };
    }
    // Elevated 3/4 view matching real Power Skiving setup
    return {
      pos: [s * 0.26, s * 0.68, s * 1.38],
      target: [isInternalWorkpiece ? 0 : s * 0.14, s * 0.12, 0],
    };
  }

  if (mode === 'worm') {
    if (preset === 'contact') {
      return {
        pos: [-s * 0.24, s * 0.22, s * 0.8],
        target: [-s * 0.28, 0, 0],
      };
    }
    if (preset === 'top') {
      return {
        pos: [-s * 0.26, s * 1.56, s * 0.44],
        target: [-s * 0.24, 0, 0],
      };
    }
    return {
      pos: [-s * 0.34, s * 0.48, s * 1.54],
      target: [-s * 0.24, 0, 0],
    };
  }

  // 'hobbing' — mirrors real Liebherr multi-flute hobbing angle
  if (preset === 'contact') {
    return {
      pos: [-s * 0.22, s * 0.2, s * 0.74],
      target: [-s * 0.26, 0, 0],
    };
  }
  if (preset === 'top') {
    return {
      pos: [-s * 0.18, s * 1.48, s * 0.42],
      target: [-s * 0.16, 0, 0],
    };
  }
  return {
    pos: [-s * 0.3, s * 0.44, s * 1.42],
    target: [-s * 0.16, 0, 0],
  };
}

export const GeneratingMachining3DViewport: React.FC<GeneratingMachining3DViewportProps> = ({
  mode,
  onChangeMode,
  hobSpecs,
  gearType,
  gearSpecs,
  sim,
  progress,
  isPlaying,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [toolTransparency, setToolTransparency] = useState<number>(0);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('hero');
  const [webglError, setWebglError] = useState(false);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const toolTransparencyRef = useRef(toolTransparency);
  toolTransparencyRef.current = toolTransparency;

  const ctxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    build: GeneratingMachining3DBuild | null;
    isSoftwareGl: boolean;
    transitioning: boolean;
    requestRender: () => void;
    applyPreset: (preset: CameraPresetId, immediate?: boolean) => void;
    syncPose: (prog: number, dt: number) => void;
  } | null>(null);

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
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(160, container.clientWidth);
    const initH = Math.max(180, container.clientHeight);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = 0xffffff;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 130, 340);

    // Procedural Studio Environment Map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, initW / initH, 0.2, 800);
    const initView = getCameraPresetVectors('hero', mode, 28, false);
    camera.position.set(...initView.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 12;
    controls.maxDistance = 175;
    controls.target.set(...initView.target);
    controls.update();

    // 3-Point Warm/Cool Studio Lighting tuned for metallic steel & ceramic contrast on white canvas
    const hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x64748b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.05);
    keyLight.position.set(38, 56, 48);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 170;
    const d = 48;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.95);
    fillLight.position.set(-46, 20, 30);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.85);
    rimLight.position.set(-14, 34, -48);
    scene.add(rimLight);

    // Subtle CAD reference grid well below workpiece
    const gridHelper = new THREE.GridHelper(130, 18, 0xcbd5e1, 0xe2e8f0);
    gridHelper.position.y = -24;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.42;
    scene.add(gridHelper);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let spinAccum = 0;
    let lastNow = performance.now();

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

    const syncPose = (prog: number, dt: number) => {
      const ctx = ctxRef.current;
      const b = ctx?.build;
      if (!b) return;

      const clampedProg = THREE.MathUtils.clamp(prog, 0, 1);

      let isCuttingContact = true;

      if (b.mode === 'shaper') {
        // Gear Shaper: vertical reciprocating cutting stroke (down) + radial back-off relief (up)
        // with synchronized continuous pinion-workpiece generating rotation & helical guide twist.
        const cyclePos = (clampedProg * 4) % 1;
        const cutFrac = 0.56;
        const topY = b.faceWidthScene * 0.56;
        const botY = -b.faceWidthScene * 0.58;
        let strokeY = topY;
        let reliefOffset = 0;

        if (cyclePos < cutFrac) {
          const u = cyclePos / cutFrac;
          const ease = 0.5 - 0.5 * Math.cos(u * Math.PI);
          strokeY = topY + (botY - topY) * ease;
          reliefOffset = 0;
          isCuttingContact = true;
        } else {
          const u = (cyclePos - cutFrac) / (1 - cutFrac);
          const ease = 0.5 - 0.5 * Math.cos(u * Math.PI);
          strokeY = botY + (topY - botY) * ease;
          const reliefSign = b.isInternalWorkpiece ? -1 : 1;
          reliefOffset = reliefSign * b.shaperReliefScene * Math.sin(u * Math.PI);
          isCuttingContact = false;
        }

        if (isPlayingRef.current) {
          spinAccum += dt * 1.15;
        }
        const toolAngle = clampedProg * Math.PI * 2.4 + spinAccum;
        const gearAngle =
          b.syncSign * toolAngle * b.gearToToolRatio - strokeY * b.helicalFeedCoeff;

        b.toolFeedGroup.position.set(b.centerDistScene + reliefOffset, strokeY, 0);
        b.toolSpinGroup.rotation.y = toolAngle;
        b.gearSpinGroup.rotation.y = gearAngle;
        b.contactMarker.position.y = THREE.MathUtils.clamp(
          strokeY,
          -b.faceWidthScene * 0.48,
          b.faceWidthScene * 0.48
        );
      } else if (b.mode === 'skiving') {
        // Power Skiving: cutter strokes downward from top entry across gear face while spinning synchronously
        const feedY = b.faceWidthScene * (0.54 - 0.96 * clampedProg);
        if (isPlayingRef.current) {
          spinAccum += dt * 3.2;
        }
        const toolAngle = clampedProg * Math.PI * 6 + spinAccum;
        const gearAngle =
          b.syncSign * toolAngle * b.gearToToolRatio - feedY * b.helicalFeedCoeff;

        b.toolFeedGroup.position.y = feedY;
        b.toolSpinGroup.rotation.y = toolAngle;
        b.gearSpinGroup.rotation.y = gearAngle;
        b.contactMarker.position.y = THREE.MathUtils.clamp(
          feedY,
          -b.faceWidthScene * 0.48,
          b.faceWidthScene * 0.48
        );
      } else {
        // Gear Hobbing & Continuous Threaded Worm Grinding
        // Negative Z rotation sweeps the cutting teeth on the +X contact side DOWNWARD (-Y)
        // in true climb-hobbing / climb-grinding cutting direction (sharp rake face leading).
        const feedY = b.faceWidthScene * (0.56 - 1.12 * clampedProg);
        if (isPlayingRef.current) {
          spinAccum += dt * (b.mode === 'worm' ? 4.4 : 2.8);
        }
        const toolAngle = -(clampedProg * Math.PI * 10 + spinAccum);
        const shiftZ = (clampedProg - 0.5) * b.shiftTravelScene;
        const gearAngle =
          b.syncSign * toolAngle * b.gearToToolRatio +
          shiftZ / Math.max(1e-4, b.pitchRadiusScene) -
          feedY * b.helicalFeedCoeff;

        b.toolFeedGroup.position.y = feedY;
        b.toolSpinGroup.rotation.z = toolAngle;
        b.toolSpinGroup.position.z = shiftZ;
        b.gearSpinGroup.rotation.y = gearAngle;
        b.contactMarker.position.y = THREE.MathUtils.clamp(
          feedY,
          -b.faceWidthScene * 0.48,
          b.faceWidthScene * 0.48
        );
      }

      // Modulate contact marker opacity cleanly based on engagement inside face width
      const inFace = Math.abs(b.toolFeedGroup.position.y) <= b.faceWidthScene * 0.52;
      if (b.contactMarker.material instanceof THREE.MeshBasicMaterial) {
        b.contactMarker.material.opacity = inFace && isCuttingContact ? 0.52 : 0.14;
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;

        const ctx = ctxRef.current;
        let needMore = false;

        if (ctx && ctx.transitioning) {
          const dampK = isSoftwareGl ? 18 : 7.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, dampK, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, dampK, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, dampK, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camTargetLook.x, dampK, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camTargetLook.y, dampK, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camTargetLook.z, dampK, dt);
          if (
            camera.position.distanceToSquared(_camTargetPos) < 0.02 &&
            controls.target.distanceToSquared(_camTargetLook) < 0.02
          ) {
            camera.position.copy(_camTargetPos);
            controls.target.copy(_camTargetLook);
            ctx.transitioning = false;
          } else {
            needMore = true;
          }
        }

        syncPose(progressRef.current, dt);
        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || needMore || isPlayingRef.current) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const applyPreset = (preset: CameraPresetId, immediate = false) => {
      const ctx = ctxRef.current;
      const b = ctx?.build;
      const rad = b?.boundingRadius ?? 28;
      const curMode = b?.mode ?? mode;
      const v = getCameraPresetVectors(preset, curMode, rad, b?.isInternalWorkpiece ?? false);
      _camTargetPos.set(...v.pos);
      _camTargetLook.set(...v.target);
      if (immediate || isSoftwareGl) {
        camera.position.copy(_camTargetPos);
        controls.target.copy(_camTargetLook);
        controls.update();
        if (ctx) ctx.transitioning = false;
      } else if (ctx) {
        ctx.transitioning = true;
      }
      requestRender();
    };

    const onControlStart = () => {
      if (ctxRef.current) ctxRef.current.transitioning = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(140, Math.floor(entry.contentRect.width));
        const h = Math.max(160, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    ctxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      build: null,
      isSoftwareGl,
      transitioning: false,
      requestRender,
      applyPreset,
      syncPose,
    };

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();

      if (ctxRef.current?.build) {
        scene.remove(ctxRef.current.build.root);
        ctxRef.current.build.dispose();
        ctxRef.current.build = null;
      }
      gridHelper.geometry.dispose();
      if (Array.isArray(gridHelper.material)) {
        gridHelper.material.forEach((m) => m.dispose());
      } else {
        gridHelper.material.dispose();
      }
      envTex.dispose();
      renderer.dispose();
      ctxRef.current = null;
    };
  }, []);

  // Rebuild 3D geometry when mode, hob specs, or linked gear change
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;

    if (ctx.build) {
      ctx.scene.remove(ctx.build.root);
      ctx.build.dispose();
      ctx.build = null;
    }

    const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();
    const nextBuild = buildGeneratingMachining3DScene(
      mode,
      hobSpecs,
      gearType,
      gearSpecs,
      sim,
      maxAniso
    );
    nextBuild.setToolOpacity(1 - toolTransparencyRef.current / 100);
    ctx.build = nextBuild;
    ctx.scene.add(nextBuild.root);

    if (!ctx.isSoftwareGl) {
      ctx.renderer.compile(ctx.scene, ctx.camera);
    }

    ctx.syncPose(progressRef.current, 0);
    ctx.applyPreset(activePreset, true);
    ctx.requestRender();
  }, [mode, hobSpecs, gearType, gearSpecs, sim]);

  // Apply live tool transparency without rebuilding 3D geometry
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx?.build) return;
    ctx.build.setToolOpacity(1 - toolTransparency / 100);
    ctx.requestRender();
  }, [toolTransparency]);

  // Trigger render when progress or playback state updates
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.requestRender();
  }, [progress, isPlaying]);

  const handleSelectPreset = (preset: CameraPresetId) => {
    setActivePreset(preset);
    ctxRef.current?.applyPreset(preset, false);
  };

  if (webglError) {
    return (
      <div className="w-full h-full min-h-[240px] flex items-center justify-center bg-white text-slate-500 text-xs">
        WebGL 3D 뷰어를 초기화할 수 없습니다.
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[250px] bg-white overflow-hidden select-none">
      {/* Dedicated isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full min-h-[250px]" />

      {/* Compact Bottom Control Dock (solid light surface, zero backdrop-filter over WebGL) */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/95 border border-slate-200 text-[10px] font-semibold text-slate-700 shadow-sm max-w-[96%] overflow-x-auto">
        <div className="inline-flex items-center rounded bg-slate-100 p-0.5 shrink-0">
          {(
            [
              { id: 'hobbing', label: '호빙', activeCls: 'bg-rose-600 text-white' },
              { id: 'worm', label: '웜휠', activeCls: 'bg-sky-600 text-white' },
              { id: 'shaper', label: '셰이퍼', activeCls: 'bg-emerald-600 text-white' },
              { id: 'skiving', label: '스카이빙', activeCls: 'bg-indigo-600 text-white' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeMode(item.id)}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === item.id ? item.activeCls : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span className="h-3.5 w-px bg-slate-200 shrink-0" aria-hidden="true" />

        {/* Tool Transparency Slider */}
        <label className="inline-flex items-center gap-1.5 shrink-0 text-[10px] text-slate-600 cursor-pointer">
          <span className="whitespace-nowrap">공구 투명도</span>
          <input
            type="range"
            min={0}
            max={85}
            step={5}
            value={toolTransparency}
            onChange={(e) => setToolTransparency(Number(e.target.value))}
            className="w-14 accent-blue-600 cursor-pointer"
            aria-label="공구 투명도 조절"
          />
          <span className="font-mono tabular-nums text-slate-800 w-7 text-right">
            {toolTransparency}%
          </span>
        </label>

        <span className="h-3.5 w-px bg-slate-200 shrink-0" aria-hidden="true" />

        <div className="inline-flex items-center gap-0.5 shrink-0">
          {(
            [
              { id: 'hero', label: '기준각' },
              { id: 'contact', label: '접촉부' },
              { id: 'top', label: '상면' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPreset(p.id)}
              className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                activePreset === p.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => handleSelectPreset('hero')}
          title="3D 카메라 초기화"
          className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
