import { Component, type ErrorInfo, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CosmicVisualPreset, MilestonePlanet } from '../utils/stellarProgression';

export interface CosmicStage3DProps {
  mode: 'ambient_system' | 'celebration' | 'tab_intro';
  preset?: CosmicVisualPreset;
  themeMode?: 'light' | 'dark';
  luminosity?: number; // 0.08..1
  pulseNonce?: number; // increment when task completes to fire ripple wave
  planets?: MilestonePlanet[];
  highlightPlanetId?: string | null;
  liteEffects?: boolean;
  interactive?: boolean;
  className?: string;
  onSelectPlanet?: (planet: MilestonePlanet) => void;
}

// Module-scope scratch math objects (zero GC allocations per frame)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|software|mesa offscreen|subzero/i.test(renderer)) {
        return true;
      }
    }
    const base = String(gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|software/i.test(base);
  } catch {
    return true;
  }
}

function createBandedPlanetTexture(baseHex: string, bandHex: string, accentHex: string): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, accentHex);
    grad.addColorStop(0.18, baseHex);
    grad.addColorStop(0.36, bandHex);
    grad.addColorStop(0.5, baseHex);
    grad.addColorStop(0.68, bandHex);
    grad.addColorStop(0.84, baseHex);
    grad.addColorStop(1, accentHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle fine horological latitude striations
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 28; i++) {
      const y = (i / 28) * h;
      const thickness = 1 + ((i * 7) % 5);
      ctx.fillStyle = i % 2 === 0 ? accentHex : bandHex;
      ctx.fillRect(0, y, w, thickness);
    }
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 160; i++) {
      const x = ((i * 73) % w);
      const y = ((i * 41) % h);
      const r = 1 + (i % 3);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = i % 3 === 0 ? accentHex : '#14161A';
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createRingTexture(innerHex: string, outerHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.14, innerHex);
    grad.addColorStop(0.32, outerHex);
    grad.addColorStop(0.45, 'rgba(20,18,16,0.12)'); // Cassini-style fine division
    grad.addColorStop(0.52, outerHex);
    grad.addColorStop(0.76, innerHex);
    grad.addColorStop(0.92, outerHex);
    grad.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, 64);

    // Fine concentric striations
    ctx.globalAlpha = 0.35;
    for (let x = 36; x < size - 24; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? '#090B0E' : '#F4F1EA';
      ctx.fillRect(x, 0, x % 18 === 0 ? 2 : 1, 64);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCoronaTexture(coreHex: string, midHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, coreHex);
    grad.addColorStop(0.24, midHex);
    grad.addColorStop(0.52, 'rgba(214, 185, 122, 0.16)');
    grad.addColorStop(1, 'rgba(214, 185, 122, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function remapRingUvToRadial(geo: THREE.RingGeometry, innerR: number, outerR: number): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const span = Math.max(0.0001, outerR - innerR);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.sqrt(x * x + y * y);
    uv.setXY(i, (r - innerR) / span, 0.5);
  }
  uv.needsUpdate = true;
}

function buildCompositeStar(
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] },
  isLight: boolean,
): { group: THREE.Group; coreMat: THREE.MeshStandardMaterial; haloSprite: THREE.Sprite; meridianA: THREE.Mesh; meridianB: THREE.Mesh } {
  const group = new THREE.Group();

  const coreGeo = new THREE.SphereGeometry(0.68, 40, 32);
  const coreTex = createBandedPlanetTexture(
    isLight ? '#E7CFA0' : '#F6EED9',
    isLight ? '#C9A45A' : '#DFC384',
    isLight ? '#FFFBF0' : '#FFFFFF',
  );
  const coreMat = new THREE.MeshStandardMaterial({
    map: coreTex,
    color: new THREE.Color(isLight ? '#F5DFB0' : '#FFF7E6'),
    emissive: new THREE.Color(isLight ? '#B99242' : '#E6C67E'),
    emissiveIntensity: 0.95,
    roughness: 0.28,
    metalness: 0.12,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  // Inner photosphere Fresnel-like glass-free sheen shell
  const shellGeo = new THREE.SphereGeometry(0.76, 32, 24);
  const shellMat = new THREE.MeshBasicMaterial({
    color: isLight ? 0xc59f54 : 0xedd59e,
    transparent: true,
    opacity: isLight ? 0.14 : 0.22,
    depthWrite: false,
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  group.add(new THREE.Mesh(shellGeo, shellMat));

  // Brushed brass horological meridian collars
  const mGeoA = new THREE.TorusGeometry(0.95, 0.012, 12, 80);
  const mMatA = new THREE.MeshStandardMaterial({
    color: isLight ? '#8E6F32' : '#D6B97A',
    metalness: 0.88,
    roughness: 0.26,
    transparent: true,
    opacity: 0.72,
  });
  const meridianA = new THREE.Mesh(mGeoA, mMatA);
  meridianA.rotation.x = Math.PI * 0.42;
  meridianA.rotation.y = 0.2;
  group.add(meridianA);

  const mGeoB = new THREE.TorusGeometry(1.08, 0.008, 10, 80);
  const mMatB = new THREE.MeshStandardMaterial({
    color: isLight ? '#555A64' : '#EAE4D7',
    metalness: 0.75,
    roughness: 0.34,
    transparent: true,
    opacity: 0.45,
  });
  const meridianB = new THREE.Mesh(mGeoB, mMatB);
  meridianB.rotation.y = Math.PI * 0.35;
  meridianB.rotation.x = 0.6;
  group.add(meridianB);

  // 4 axial compass needles on the collar (fine Swiss observatory feel)
  const tickGeo = new THREE.BoxGeometry(0.11, 0.014, 0.014);
  for (let i = 0; i < 4; i++) {
    const tick = new THREE.Mesh(tickGeo, mMatA);
    const ang = (i * Math.PI) / 2;
    tick.position.set(Math.cos(ang) * 0.99, Math.sin(ang) * 0.99, 0);
    tick.rotation.z = ang;
    meridianA.add(tick);
  }

  // Soft radial corona sprite
  const coronaTex = createCoronaTexture(
    isLight ? 'rgba(214, 185, 122, 0.42)' : 'rgba(255, 245, 218, 0.85)',
    isLight ? 'rgba(185, 146, 66, 0.16)' : 'rgba(214, 185, 122, 0.42)',
  );
  const haloMat = new THREE.SpriteMaterial({
    map: coronaTex,
    transparent: true,
    opacity: isLight ? 0.65 : 0.88,
    depthWrite: false,
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(3.4, 3.4, 1);
  group.add(haloSprite);

  disposables.geometries.push(coreGeo, shellGeo, mGeoA, mGeoB, tickGeo);
  disposables.materials.push(coreMat, shellMat, mMatA, mMatB, haloMat);
  disposables.textures.push(coreTex, coronaTex);

  return { group, coreMat, haloSprite, meridianA, meridianB };
}

function buildCompositeSaturn(
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] },
  isLight: boolean,
  bodyRadius = 0.88,
  baseHex = '#E5CCA0',
  bandHex = '#9E7F47',
  accentHex = '#F9F3E4',
): { group: THREE.Group; ringGroup: THREE.Group; gimbalRing: THREE.Mesh; moons: THREE.Mesh[] } {
  const group = new THREE.Group();

  const bodyGeo = new THREE.SphereGeometry(bodyRadius, 48, 36);
  const bodyTex = createBandedPlanetTexture(baseHex, bandHex, accentHex);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: bodyTex,
    roughness: 0.46,
    metalness: 0.24,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.rotation.z = 0.08;
  group.add(bodyMesh);

  // Thin atmospheric rim shell
  const atmoGeo = new THREE.SphereGeometry(bodyRadius * 1.045, 32, 24);
  const atmoMat = new THREE.MeshBasicMaterial({
    color: isLight ? 0xbfa064 : 0xf2e4c4,
    transparent: true,
    opacity: isLight ? 0.08 : 0.14,
    depthWrite: false,
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  group.add(new THREE.Mesh(atmoGeo, atmoMat));

  // Beveled multi-band ring disk + outer hairline champagne ring
  const ringGroup = new THREE.Group();
  const innerR = bodyRadius * 1.32;
  const outerR = bodyRadius * 2.38;
  const ringGeo = new THREE.RingGeometry(innerR, outerR, 84, 1);
  remapRingUvToRadial(ringGeo, innerR, outerR);
  const ringTex = createRingTexture(
    isLight ? 'rgba(138, 108, 48, 0.56)' : 'rgba(214, 185, 122, 0.68)',
    isLight ? 'rgba(182, 152, 92, 0.42)' : 'rgba(244, 241, 234, 0.55)',
  );
  const ringMat = new THREE.MeshStandardMaterial({
    map: ringTex,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    roughness: 0.58,
    metalness: 0.32,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringGroup.add(ringMesh);

  const rimGeo = new THREE.TorusGeometry(outerR * 1.02, bodyRadius * 0.014, 10, 96);
  const rimMat = new THREE.MeshStandardMaterial({
    color: isLight ? '#9D7E3F' : '#D6B97A',
    metalness: 0.9,
    roughness: 0.22,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.rotation.x = Math.PI / 2;
  ringGroup.add(rimMesh);

  const innerTrimGeo = new THREE.TorusGeometry(innerR * 0.99, bodyRadius * 0.01, 8, 72);
  const innerTrimMesh = new THREE.Mesh(innerTrimGeo, rimMat);
  innerTrimMesh.rotation.x = Math.PI / 2;
  ringGroup.add(innerTrimMesh);

  ringGroup.rotation.x = 0.42;
  ringGroup.rotation.z = -0.22;
  group.add(ringGroup);

  // Outer brass astrolabe gimbal ring
  const gGeo = new THREE.TorusGeometry(outerR * 1.24, bodyRadius * 0.011, 10, 96);
  const gMat = new THREE.MeshStandardMaterial({
    color: isLight ? '#6E695E' : '#EAE4D7',
    metalness: 0.82,
    roughness: 0.3,
    transparent: true,
    opacity: isLight ? 0.38 : 0.34,
  });
  const gimbalRing = new THREE.Mesh(gGeo, gMat);
  gimbalRing.rotation.x = -0.58;
  gimbalRing.rotation.y = 0.32;
  group.add(gimbalRing);

  // Two tiny sculpted orbiting moons
  const moonGeo = new THREE.SphereGeometry(bodyRadius * 0.11, 18, 14);
  const moonMatA = new THREE.MeshStandardMaterial({
    color: isLight ? '#5C616B' : '#F4F1EA',
    metalness: 0.2,
    roughness: 0.72,
  });
  const moonMatB = new THREE.MeshStandardMaterial({
    color: isLight ? '#9D7E3F' : '#D6B97A',
    metalness: 0.78,
    roughness: 0.28,
  });
  const moonA = new THREE.Mesh(moonGeo, moonMatA);
  moonA.position.set(outerR * 1.18, 0.25, 0.2);
  const moonB = new THREE.Mesh(moonGeo, moonMatB);
  moonB.scale.setScalar(0.68);
  moonB.position.set(-outerR * 1.05, -0.35, 0.55);
  group.add(moonA, moonB);

  disposables.geometries.push(bodyGeo, atmoGeo, ringGeo, rimGeo, innerTrimGeo, gGeo, moonGeo);
  disposables.materials.push(bodyMat, atmoMat, ringMat, rimMat, gMat, moonMatA, moonMatB);
  disposables.textures.push(bodyTex, ringTex);

  return { group, ringGroup, gimbalRing, moons: [moonA, moonB] };
}

function buildCompositePresetCenterpiece(
  preset: CosmicVisualPreset,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] },
  isLight: boolean,
): { group: THREE.Group; update: (t: number, dt: number, introEase: number) => void } {
  if (preset === 'saturn' || preset === 'planet_forge') {
    const isGold = preset === 'saturn';
    const sat = buildCompositeSaturn(
      disposables,
      isLight,
      isGold ? 0.86 : 0.78,
      isGold ? '#DFC58A' : '#D4CFC5',
      isGold ? '#9A7D43' : '#8A867E',
      '#F8F2E4',
    );
    sat.group.scale.setScalar(0.92);
    return {
      group: sat.group,
      update: (t, dt, introEase) => {
        sat.group.scale.setScalar(0.65 + introEase * 0.27);
        sat.group.rotation.y += dt * 0.22;
        sat.ringGroup.rotation.z = -0.22 + Math.sin(t * 0.45) * 0.04;
        sat.gimbalRing.rotation.z += dt * 0.14;
        sat.moons[0].position.set(Math.cos(t * 0.6) * 2.15, Math.sin(t * 0.8) * 0.34, Math.sin(t * 0.6) * 2.15);
        sat.moons[1].position.set(Math.cos(-t * 0.45 + 2.2) * 1.82, Math.cos(t * 0.5) * 0.42, Math.sin(-t * 0.45 + 2.2) * 1.82);
      },
    };
  }

  if (preset === 'star_ignition' || preset === 'eclipse_apogee' || preset === 'timetable') {
    const star = buildCompositeStar(disposables, isLight);
    const orbitRadii = preset === 'timetable' ? [1.55, 2.05, 2.55] : [1.42, 1.92];
    const orbitGroups: Array<{ pivot: THREE.Group; radius: number; speed: number; phase: number }> = [];
    const ringMat = new THREE.LineBasicMaterial({
      color: isLight ? 0x8e6f32 : 0xd6b97a,
      transparent: true,
      opacity: isLight ? 0.35 : 0.42,
    });
    disposables.materials.push(ringMat);

    orbitRadii.forEach((r, idx) => {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 72; s++) {
        const a = (s / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const lGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lGeo, ringMat);
      line.rotation.x = idx % 2 === 0 ? 0.18 : -0.14;
      star.group.add(line);

      const pivot = new THREE.Group();
      pivot.rotation.x = line.rotation.x;
      const pGeo = new THREE.SphereGeometry(0.11 + idx * 0.03, 20, 16);
      const pMat = new THREE.MeshStandardMaterial({
        color: idx === 1 ? '#D6B97A' : '#EDE8DD',
        metalness: idx === 1 ? 0.72 : 0.25,
        roughness: idx === 1 ? 0.3 : 0.65,
      });
      const planet = new THREE.Mesh(pGeo, pMat);
      planet.position.set(r, 0, 0);
      pivot.add(planet);
      star.group.add(pivot);
      orbitGroups.push({ pivot, radius: r, speed: 0.45 - idx * 0.12, phase: idx * 2.1 });
      disposables.geometries.push(lGeo, pGeo);
      disposables.materials.push(pMat);
    });

    return {
      group: star.group,
      update: (t, dt, introEase) => {
        star.group.scale.setScalar(0.6 + introEase * 0.36);
        star.meridianA.rotation.z += dt * 0.24;
        star.meridianB.rotation.x += dt * 0.18;
        const pulse = 1 + Math.sin(t * 2.1) * 0.04;
        star.haloSprite.scale.set(3.5 * pulse, 3.5 * pulse, 1);
        star.coreMat.emissiveIntensity = preset === 'eclipse_apogee' ? 1.25 : 0.92;
        orbitGroups.forEach((o) => {
          o.pivot.rotation.y = o.phase + t * o.speed;
        });
      },
    };
  }

  // Architectural armillary / dual-orbit centerpiece for Shelves, Galaxies, Focus, Orbiter
  const group = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({
    color: isLight ? '#9D7E3F' : '#D6B97A',
    metalness: 0.86,
    roughness: 0.24,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: isLight ? '#2C313A' : '#F4F1EA',
    metalness: 0.32,
    roughness: 0.56,
  });
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: isLight ? '#ECE7DC' : '#1B1F27',
    metalness: 0.45,
    roughness: 0.44,
  });
  disposables.materials.push(brassMat, ivoryMat, obsidianMat);

  if (preset === 'universes') {
    // Twin constellation binary cluster with connected arc rings
    const g1 = new THREE.SphereGeometry(0.42, 32, 24);
    const g2 = new THREE.SphereGeometry(0.28, 28, 20);
    const s1 = new THREE.Mesh(g1, brassMat);
    const s2 = new THREE.Mesh(g2, ivoryMat);
    s1.position.set(-0.55, 0.05, 0);
    s2.position.set(0.62, -0.08, 0.12);
    const haloGeo = new THREE.TorusGeometry(1.45, 0.014, 12, 96);
    const halo = new THREE.Mesh(haloGeo, brassMat);
    halo.rotation.x = Math.PI * 0.46;
    const haloGeo2 = new THREE.TorusGeometry(1.85, 0.01, 10, 96);
    const halo2 = new THREE.Mesh(haloGeo2, ivoryMat);
    halo2.rotation.x = -Math.PI * 0.38;
    halo2.rotation.y = 0.4;
    const satGeo = new THREE.SphereGeometry(0.11, 18, 14);
    const sat1 = new THREE.Mesh(satGeo, ivoryMat);
    const sat2 = new THREE.Mesh(satGeo, brassMat);
    sat1.position.set(1.45, 0, 0);
    sat2.position.set(-1.85, 0, 0);
    halo.add(sat1);
    halo2.add(sat2);
    group.add(s1, s2, halo, halo2);
    disposables.geometries.push(g1, g2, haloGeo, haloGeo2, satGeo);

    return {
      group,
      update: (t, dt, introEase) => {
        group.scale.setScalar(0.68 + introEase * 0.32);
        group.rotation.y += dt * 0.25;
        halo.rotation.z += dt * 0.35;
        halo2.rotation.z -= dt * 0.24;
        s1.position.y = Math.sin(t * 1.4) * 0.06;
        s2.position.y = -Math.sin(t * 1.4) * 0.08;
      },
    };
  }

  // Shelves / Focus / Orbiter — precision armillary gyroscope sphere
  const coreGeo = new THREE.OctahedronGeometry(preset === 'shelves' ? 0.48 : 0.42, preset === 'focus' ? 3 : 1);
  const core = new THREE.Mesh(coreGeo, preset === 'orbiter' ? obsidianMat : brassMat);
  const ring1Geo = new THREE.TorusGeometry(1.12, 0.022, 12, 96);
  const ring2Geo = new THREE.TorusGeometry(1.42, 0.015, 10, 96);
  const ring3Geo = new THREE.TorusGeometry(1.72, 0.01, 10, 96);
  const r1 = new THREE.Mesh(ring1Geo, brassMat);
  const r2 = new THREE.Mesh(ring2Geo, ivoryMat);
  const r3 = new THREE.Mesh(ring3Geo, brassMat);
  r1.rotation.x = 0.65;
  r2.rotation.y = 0.92;
  r3.rotation.x = -0.4;
  r3.rotation.y = 0.35;

  const markerGeo = new THREE.SphereGeometry(0.09, 16, 12);
  const marker = new THREE.Mesh(markerGeo, preset === 'orbiter' ? brassMat : ivoryMat);
  marker.position.set(1.42, 0, 0);
  r2.add(marker);
  group.add(core, r1, r2, r3);
  disposables.geometries.push(coreGeo, ring1Geo, ring2Geo, ring3Geo, markerGeo);

  return {
    group,
    update: (t, dt, introEase) => {
      group.scale.setScalar(0.68 + introEase * 0.32);
      core.rotation.y += dt * (preset === 'focus' ? 0.16 : 0.36);
      r1.rotation.z += dt * 0.28;
      r2.rotation.x += dt * 0.22;
      r3.rotation.y -= dt * 0.15;
      if (preset === 'focus') {
        const breath = 1 + Math.sin(t * 0.9) * 0.045;
        core.scale.setScalar(breath);
      }
    },
  };
}

function CosmicFallbackSvg({
  mode,
  themeMode,
  luminosity,
  unlockedCount,
}: {
  mode: CosmicStage3DProps['mode'];
  themeMode: 'light' | 'dark';
  luminosity: number;
  unlockedCount: number;
}) {
  const isLight = themeMode === 'light';
  const stroke = isLight ? '#8E6F32' : '#D6B97A';
  const subtle = isLight ? 'rgba(20,22,26,0.16)' : 'rgba(244,241,234,0.18)';
  const core = isLight ? '#9D7E3F' : '#F4F1EA';
  const w = mode === 'ambient_system' ? 420 : 280;
  const h = mode === 'ambient_system' ? 200 : 220;
  const cx = w / 2;
  const cy = h / 2;

  const gradId = useId().replace(/:/g, '');

  return (
    <div className="w-full h-full flex items-center justify-center select-none pointer-events-none">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full max-h-[260px]" aria-hidden="true">
        <defs>
          <radialGradient id={`cosmicCore-${gradId}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={core} stopOpacity={Math.min(1, 0.45 + luminosity * 0.55)} />
            <stop offset="45%" stopColor={stroke} stopOpacity={0.28} />
            <stop offset="100%" stopColor={stroke} stopOpacity={0} />
          </radialGradient>
        </defs>
        <ellipse cx={cx} cy={cy} rx={w * 0.42} ry={h * 0.24} fill="none" stroke={subtle} strokeWidth="1" />
        <ellipse cx={cx} cy={cy} rx={w * 0.31} ry={h * 0.17} fill="none" stroke={stroke} strokeOpacity="0.45" strokeWidth="1" />
        <ellipse cx={cx} cy={cy} rx={w * 0.19} ry={h * 0.11} fill="none" stroke={subtle} strokeWidth="1" />
        <circle cx={cx} cy={cy} r={mode === 'ambient_system' ? 38 : 54} fill={`url(#cosmicCore-${gradId})`} />
        <circle cx={cx} cy={cy} r={mode === 'ambient_system' ? 14 : 20} fill={core} />
        <circle cx={cx + w * 0.31} cy={cy} r="5" fill={stroke} opacity={unlockedCount >= 2 ? 1 : 0.35} />
        <circle cx={cx - w * 0.19} cy={cy} r="3.5" fill={core} opacity={unlockedCount >= 1 ? 1 : 0.35} />
      </svg>
    </div>
  );
}

interface StageBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

class CosmicStageErrorBoundary extends Component<StageBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Graceful fallback to SVG observatory — never crash host view
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function CosmicStage3DInner({
  mode,
  preset = 'saturn',
  themeMode = 'dark',
  luminosity = 0.45,
  pulseNonce = 0,
  planets = [],
  highlightPlanetId = null,
  liteEffects = false,
  interactive = true,
  className = '',
  onSelectPlanet,
}: CosmicStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Store changing props in refs so the Three.js mount effect never tears down the renderer
  const propsRef = useRef({
    mode,
    preset,
    themeMode,
    luminosity,
    pulseNonce,
    planets,
    highlightPlanetId,
    onSelectPlanet,
  });
  propsRef.current = {
    mode,
    preset,
    themeMode,
    luminosity,
    pulseNonce,
    planets,
    highlightPlanetId,
    onSelectPlanet,
  };

  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const useFallback = webglFailed || liteEffects || prefersReduced;

  useEffect(() => {
    if (useFallback) return;
    const container = mountRef.current;
    if (!container) return;

    const disposables: {
      geometries: THREE.BufferGeometry[];
      materials: THREE.Material[];
      textures: THREE.Texture[];
    } = { geometries: [], materials: [], textures: [] };
    let envTarget: THREE.WebGLRenderTarget | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let disposed = false;
    let rafId = 0;
    let fenceTimerId = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const cleanupGpu = () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fenceTimerId);
      resizeObserver?.disconnect();
      disposables.geometries.forEach((g) => g.dispose());
      disposables.materials.forEach((m) => m.dispose());
      disposables.textures.forEach((t) => t.dispose());
      envTarget?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };

    try {
      const gl = renderer.getContext();
      if (!gl) {
        cleanupGpu();
        setWebglFailed(true);
        return;
      }

      const isSoftwareGl = detectSoftwareGl(gl);
      if (isSoftwareGl) {
        renderer.setPixelRatio(1);
      } else {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = propsRef.current.themeMode === 'light' ? 1.05 : 1.18;
      renderer.shadowMap.enabled = false;
      renderer.setClearColor(0x000000, 0);

      const width = Math.max(240, container.clientWidth || 360);
      const height = Math.max(180, container.clientHeight || 240);
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const isLight = propsRef.current.themeMode === 'light';

      // Procedural RoomEnvironment reflections on every device (per threejs skill)
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envTarget = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envTarget.texture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch {
        // Continue gracefully with direct directional/hemisphere lighting if PMREM fails
      }

      const camera = new THREE.PerspectiveCamera(
        mode === 'ambient_system' ? 36 : 38,
        width / height,
        0.1,
        80,
      );

    if (mode === 'ambient_system') {
      camera.position.set(0, 5.4, 11.4);
      camera.lookAt(0, -0.1, 0);
    } else {
      camera.position.set(0, 0.85, 6.2);
      camera.lookAt(0, 0, 0);
    }

    // Executive lighting: warm key + cool hemi + soft rear rim
    const hemi = new THREE.HemisphereLight(
      isLight ? 0xfbf8f1 : 0xe8edf5,
      isLight ? 0x6f685c : 0x161922,
      isLight ? 1.05 : 0.72,
    );
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(isLight ? 0xfff5e4 : 0xffeacc, isLight ? 2.1 : 2.5);
    keyLight.position.set(6, 8, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(isLight ? 0xcfd6e2 : 0xaebad1, isLight ? 0.75 : 0.95);
    rimLight.position.set(-6, -2, -6);
    scene.add(rimLight);

    // Background / celebratory stardust via InstancedMesh
    const dustCount = mode === 'celebration' ? 140 : mode === 'ambient_system' ? 90 : 72;
    const dustGeo = new THREE.OctahedronGeometry(mode === 'celebration' ? 0.042 : 0.03, 0);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: isLight ? 0.55 : 0.82,
    });
    const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
    dustMesh.frustumCulled = false;

    const dustMeta: Array<{ radius: number; theta: number; phi: number; speed: number; scale: number; phase: number }> = [];
    for (let i = 0; i < dustCount; i++) {
      const u = ((i * 0.61803398875) % 1);
      const v = ((i * 0.38196601125 + 0.13) % 1);
      const radius = mode === 'celebration' ? 1.6 + u * 5.2 : 2.8 + u * 7.8;
      const theta = v * Math.PI * 2;
      const phi = (Math.sin(i * 12.9898) * 0.5) * Math.PI * 0.65;
      const speed = 0.08 + ((i * 17) % 10) * 0.015;
      const scale = 0.45 + ((i * 23) % 10) * 0.12;
      dustMeta.push({ radius, theta, phi, speed, scale, phase: i * 0.7 });

      _color.set(i % 3 === 0 ? (isLight ? '#9D7E3F' : '#D6B97A') : isLight ? '#555A64' : '#F4F1EA');
      dustMesh.setColorAt(i, _color);
    }
    if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
    scene.add(dustMesh);
    disposables.geometries.push(dustGeo);
    disposables.materials.push(dustMat);

    // Expanding shockwave pulse ring for completions & celebrations
    const waveGeo = new THREE.TorusGeometry(0.9, 0.022, 8, 72);
    const waveMat = new THREE.MeshBasicMaterial({
      color: isLight ? 0x9d7e3f : 0xd6b97a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const waveRing = new THREE.Mesh(waveGeo, waveMat);
    waveRing.rotation.x = Math.PI / 2;
    scene.add(waveRing);
    disposables.geometries.push(waveGeo);
    disposables.materials.push(waveMat);

    // Mode-specific primary scene assembly
    type PlanetNode = {
      planet: MilestonePlanet;
      pivot: THREE.Group;
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      ringMat: THREE.LineBasicMaterial;
      bodyMat: THREE.MeshStandardMaterial;
      phase: number;
    };
    let ambientRefs: {
      star: ReturnType<typeof buildCompositeStar>;
      planetNodes: PlanetNode[];
    } | null = null;

    let centerpiece: { group: THREE.Group; update: (t: number, dt: number, introEase: number) => void } | null = null;

    if (mode === 'ambient_system') {
      const star = buildCompositeStar(disposables, isLight);
      scene.add(star.group);

      const planetList = propsRef.current.planets;
      const planetNodes: PlanetNode[] = [];

      planetList.forEach((planet, idx) => {
        const pts: THREE.Vector3[] = [];
        for (let s = 0; s <= 96; s++) {
          const a = (s / 96) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * planet.orbitRadius, 0, Math.sin(a) * planet.orbitRadius));
        }
        const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const ringMat = new THREE.LineBasicMaterial({
          color: planet.unlocked
            ? isLight ? 0x9d7e3f : 0xd6b97a
            : isLight ? 0x22262e : 0xf4f1ea,
          transparent: true,
          opacity: planet.unlocked ? (isLight ? 0.42 : 0.46) : (isLight ? 0.12 : 0.14),
        });
        const orbitLine = new THREE.Line(orbitGeo, ringMat);
        orbitLine.rotation.x = planet.orbitTilt;
        scene.add(orbitLine);

        const pivot = new THREE.Group();
        pivot.rotation.x = planet.orbitTilt;
        const pGroup = new THREE.Group();
        pGroup.position.set(planet.orbitRadius, 0, 0);

        const bGeo = new THREE.SphereGeometry(planet.bodyRadius, 24, 20);
        const bTex = createBandedPlanetTexture(
          planet.palette.base,
          planet.palette.band,
          planet.palette.accent,
        );
        const bMat = new THREE.MeshStandardMaterial({
          map: bTex,
          color: planet.unlocked ? '#FFFFFF' : (isLight ? '#888B92' : '#40454F'),
          metalness: planet.unlocked ? planet.palette.metalness : 0.1,
          roughness: planet.unlocked ? planet.palette.roughness : 0.9,
          transparent: !planet.unlocked,
          opacity: planet.unlocked ? 1 : 0.42,
        });
        const bodyMesh = new THREE.Mesh(bGeo, bMat);
        pGroup.add(bodyMesh);

        if (planet.ringed) {
          const rInner = planet.bodyRadius * 1.4;
          const rOuter = planet.bodyRadius * 2.35;
          const rGeo = new THREE.RingGeometry(rInner, rOuter, 48, 1);
          remapRingUvToRadial(rGeo, rInner, rOuter);
          const rTex = createRingTexture('rgba(214,185,122,0.72)', 'rgba(244,241,234,0.48)');
          const rMat = new THREE.MeshStandardMaterial({
            map: rTex,
            transparent: true,
            opacity: planet.unlocked ? 0.92 : 0.25,
            side: THREE.DoubleSide,
            depthWrite: false,
            roughness: 0.5,
            metalness: 0.35,
          });
          const rMesh = new THREE.Mesh(rGeo, rMat);
          rMesh.rotation.x = Math.PI * 0.42;
          pGroup.add(rMesh);
          disposables.geometries.push(rGeo);
          disposables.materials.push(rMat);
          disposables.textures.push(rTex);
        }

        if (planet.hasMoon) {
          const mGeo = new THREE.SphereGeometry(planet.bodyRadius * 0.24, 12, 10);
          const mMat = new THREE.MeshStandardMaterial({
            color: planet.unlocked ? '#EAE4D7' : '#555A64',
            roughness: 0.72,
            metalness: 0.15,
            transparent: !planet.unlocked,
            opacity: planet.unlocked ? 0.92 : 0.3,
          });
          const moon = new THREE.Mesh(mGeo, mMat);
          moon.position.set(planet.bodyRadius * 1.9, planet.bodyRadius * 0.35, 0);
          pGroup.add(moon);
          disposables.geometries.push(mGeo);
          disposables.materials.push(mMat);
        }

        // Larger invisible click target for effortless mobile & desktop tapping
        const hitGeo = new THREE.SphereGeometry(Math.max(0.45, planet.bodyRadius * 2.1), 10, 8);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData.planetId = planet.id;
        pGroup.add(hitMesh);

        pivot.add(pGroup);
        scene.add(pivot);

        disposables.geometries.push(orbitGeo, bGeo, hitGeo);
        disposables.materials.push(ringMat, bMat, hitMat);
        disposables.textures.push(bTex);

        planetNodes.push({
          planet,
          pivot,
          group: pGroup,
          hitMesh,
          ringMat,
          bodyMat: bMat,
          phase: idx * 0.92 + 0.4,
        });
      });

      ambientRefs = { star, planetNodes };
    } else {
      centerpiece = buildCompositePresetCenterpiece(propsRef.current.preset, disposables, isLight);
      scene.add(centerpiece.group);
    }

    // Gentle pointer parallax & raycast tapping on planets
    let pointerX = 0;
    let pointerY = 0;
    let lastPulseNonce = propsRef.current.pulseNonce;
    let waveAge = mode === 'celebration' ? 0 : 99;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const handlePointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };

    const handleClick = (e: MouseEvent) => {
      if (!ambientRefs || !propsRef.current.onSelectPlanet) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointerNdc, camera);
      const hitMeshes = ambientRefs.planetNodes.map((n) => n.hitMesh);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.planetId as string;
        const found = propsRef.current.planets.find((p) => p.id === pid);
        if (found) propsRef.current.onSelectPlanet(found);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove, { passive: true });
    renderer.domElement.addEventListener('click', handleClick);

    // ResizeObserver keeps the canvas razor sharp inside responsive containers
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(120, Math.floor(entry.contentRect.width));
          const h = Math.max(120, Math.floor(entry.contentRect.height));
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        }
      });
      resizeObserver.observe(container);
    }

    // WebGL context loss fallback
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    // Animation loop with software WebGL fenceSync pacing
    let lastTime = performance.now();
    const startTime = lastTime;
    const isWebGL2 = 'fenceSync' in gl;

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = window.requestAnimationFrame(cb);
        return;
      }
      // On SwiftShader / software GL, wait for the GPU command fence then yield 80ms so UI stays responsive
      const gl2 = gl as WebGL2RenderingContext;
      if (isWebGL2 && typeof gl2.fenceSync === 'function') {
        try {
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl2.flush();
          const pollFence = () => {
            if (disposed) {
              if (sync) {
                try {
                  gl2.deleteSync(sync);
                } catch {
                  // ignore
                }
              }
              return;
            }
            if (!sync) {
              fenceTimerId = window.setTimeout(cb, 80);
              return;
            }
            try {
              const status = gl2.clientWaitSync(sync, 0, 0);
              if (status === gl2.TIMEOUT_EXPIRED) {
                fenceTimerId = window.setTimeout(pollFence, 16);
              } else {
                gl2.deleteSync(sync);
                fenceTimerId = window.setTimeout(cb, 80);
              }
            } catch {
              fenceTimerId = window.setTimeout(cb, 85);
            }
          };
          fenceTimerId = window.setTimeout(pollFence, 8);
        } catch {
          fenceTimerId = window.setTimeout(cb, 85);
        }
      } else {
        fenceTimerId = window.setTimeout(cb, 85);
      }
    };

    const tick = () => {
      if (disposed) return;
      try {
        const nowMs = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
        lastTime = nowMs;
        const elapsed = (nowMs - startTime) / 1000;
        const introEase = 1 - Math.pow(1 - Math.min(1, elapsed / 1.15), 3);

        // Detect pulse ripple trigger (task completed)
        if (propsRef.current.pulseNonce !== lastPulseNonce) {
          lastPulseNonce = propsRef.current.pulseNonce;
          waveAge = 0;
        }

        // Gentle camera parallax
        if (mode === 'ambient_system') {
          _vec3A.set(pointerX * 1.15, 5.4 - pointerY * 0.45, 11.4);
          camera.position.lerp(_vec3A, Math.min(1, dt * 3));
          camera.lookAt(0, -0.08, 0);
        } else {
          _vec3A.set(pointerX * 0.55, 0.85 - pointerY * 0.35, 6.2 - introEase * 0.45);
          camera.position.lerp(_vec3A, Math.min(1, dt * 3.5));
          camera.lookAt(0, 0, 0);
        }

        // Update ambient system star luminosity & 8 orbiting planets
        if (ambientRefs) {
          const lum = Math.max(0.08, Math.min(1, propsRef.current.luminosity));
          const pulseBoost = waveAge < 1.5 ? Math.sin((waveAge / 1.5) * Math.PI) * 0.6 : 0;
          ambientRefs.star.coreMat.emissiveIntensity = 0.45 + lum * 0.95 + pulseBoost;
          const starScale = 0.84 + lum * 0.24 + pulseBoost * 0.08;
          ambientRefs.star.group.scale.setScalar(starScale);
          ambientRefs.star.haloSprite.scale.set(2.8 + lum * 1.45 + pulseBoost, 2.8 + lum * 1.45 + pulseBoost, 1);
          ambientRefs.star.meridianA.rotation.z += dt * 0.16;
          ambientRefs.star.meridianB.rotation.x += dt * 0.11;

          const highlightId = propsRef.current.highlightPlanetId;
          ambientRefs.planetNodes.forEach((node) => {
            const live = propsRef.current.planets.find((p) => p.id === node.planet.id);
            const unlocked = live ? live.unlocked : node.planet.unlocked;
            node.pivot.rotation.y = node.phase + elapsed * node.planet.orbitSpeed;
            node.group.rotation.y += dt * 0.35;
            const isHighlighted = highlightId === node.planet.id;
            node.group.scale.setScalar(isHighlighted ? 1.32 : 1.0);
            node.bodyMat.opacity = unlocked ? 1 : 0.4;
            node.bodyMat.transparent = !unlocked;
            node.ringMat.opacity = isHighlighted ? 0.9 : unlocked ? 0.46 : 0.13;
          });
        }

        if (centerpiece) {
          centerpiece.update(elapsed, dt, introEase);
        }

        // Update expanding champagne-gold shockwave ring
        if (waveAge < 2.2) {
          waveAge += dt;
          const p = Math.min(1, waveAge / 2.2);
          const s = 0.8 + p * (mode === 'celebration' ? 6.2 : 5.4);
          waveRing.scale.setScalar(s);
          waveMat.opacity = (1 - p) * (1 - p) * (isLight ? 0.45 : 0.65);
        } else {
          waveMat.opacity = 0;
        }

        // Update stardust instances
        for (let i = 0; i < dustCount; i++) {
          const d = dustMeta[i];
          const ang = d.theta + elapsed * d.speed * (mode === 'celebration' ? 1.8 : 1);
          const burst = mode === 'celebration' ? 0.65 + introEase * 0.6 : 1;
          const r = d.radius * burst;
          const cosPhi = Math.cos(d.phi);
          _vec3B.set(
            Math.cos(ang) * cosPhi * r,
            Math.sin(d.phi) * r + Math.sin(elapsed * 0.9 + d.phase) * 0.18,
            Math.sin(ang) * cosPhi * r,
          );
          _euler.set(elapsed * 0.5 + d.phase, elapsed * 0.35, 0);
          _quat.setFromEuler(_euler);
          const twinkle = 0.72 + Math.sin(elapsed * 2.2 + d.phase) * 0.28;
          _scale.setScalar(d.scale * twinkle);
          _mat4.compose(_vec3B, _quat, _scale);
          dustMesh.setMatrixAt(i, _mat4);
        }
        dustMesh.instanceMatrix.needsUpdate = true;

        renderer.render(scene, camera);
        afterDraw(tick);
      } catch {
        cleanupGpu();
        setWebglFailed(true);
      }
    };

    tick();

    return () => {
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      cleanupGpu();
    };
    } catch {
      cleanupGpu();
      setWebglFailed(true);
      return;
    }
  }, [mode, preset, themeMode, useFallback, interactive]);

  if (useFallback) {
    return (
      <div className={`relative w-full h-full ${className}`}>
        <CosmicFallbackSvg
          mode={mode}
          themeMode={themeMode}
          luminosity={luminosity}
          unlockedCount={planets.filter((p) => p.unlocked).length}
        />
      </div>
    );
  }

  return <div ref={mountRef} className={`relative w-full h-full ${className}`} />;
}

export function CosmicStage3D(props: CosmicStage3DProps) {
  const fallback = (
    <div className={`relative w-full h-full ${props.className ?? ''}`}>
      <CosmicFallbackSvg
        mode={props.mode}
        themeMode={props.themeMode ?? 'dark'}
        luminosity={props.luminosity ?? 0.45}
        unlockedCount={(props.planets ?? []).filter((p) => p.unlocked).length}
      />
    </div>
  );
  return (
    <CosmicStageErrorBoundary fallback={fallback}>
      <CosmicStage3DInner {...props} />
    </CosmicStageErrorBoundary>
  );
}
