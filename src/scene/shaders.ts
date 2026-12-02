import * as THREE from 'three';

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2D(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2D(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}
`;

export function createStarPhotosphereMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      ${NOISE_GLSL}
      void main() {
        vec2 uv = vUv * vec2(8.0, 4.0);
        float n1 = fbm2D(uv + vec2(uTime * 0.08, -uTime * 0.04));
        float n2 = fbm2D(uv * 2.1 - vec2(uTime * 0.12, uTime * 0.07));
        float granules = n1 * 0.65 + n2 * 0.35;

        float ndotv = clamp(dot(normalize(vNormal), normalize(vViewPos)), 0.0, 1.0);
        float limb = pow(1.0 - ndotv, 1.8);

        vec3 coreWhite = vec3(0.95, 0.9, 0.76);
        vec3 solarGold = vec3(0.84, 0.62, 0.28);
        vec3 flareAmber = vec3(0.68, 0.3, 0.08);

        vec3 col = mix(solarGold, coreWhite, smoothstep(0.32, 0.78, granules));
        col = mix(col, flareAmber, limb * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createStarCoronaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float rays = fbm2D(vec2(angle * 4.5 + uTime * 0.14, r * 3.0 - uTime * 0.18));
        float rays2 = fbm2D(vec2(angle * 9.0 - uTime * 0.22, r * 5.0));

        // Soft volumetric radial falloff: intense near photosphere (r ~ 0.35), smoothly 0 at r = 1.0
        float coreGlow = exp(-pow(max(0.0, r - 0.26) * 4.2, 2.0));
        float outerHalo = pow(max(0.0, 1.0 - r), 3.0) * (0.45 + rays * 0.45 + rays2 * 0.2);
        float edgeMask = smoothstep(1.0, 0.72, r);

        vec3 hotWhite = vec3(0.92, 0.84, 0.66);
        vec3 solarGold = vec3(0.82, 0.56, 0.2);
        vec3 flareAmber = vec3(0.68, 0.28, 0.06);

        vec3 col = mix(flareAmber, solarGold, smoothstep(0.95, 0.42, r));
        col = mix(col, hotWhite, smoothstep(0.55, 0.25, r));

        float intensity = (coreGlow * 0.54 + outerHalo * 0.46) * edgeMask;
        gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
      }
    `,
  });
}

export function createAccretionDiskMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.76 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      ${NOISE_GLSL}
      void main() {
        float r = length(vLocalPos.xy);
        // Normalize radial coordinate from inner 92 to outer 275
        float t = clamp((r - 92.0) / (275.0 - 92.0), 0.0, 1.0);
        if (t <= 0.001 || t >= 0.999) discard;

        float angle = atan(vLocalPos.y, vLocalPos.x);
        // Differential Keplerian shear: inner orbits spin much faster
        float spin = angle + uTime * (0.95 / (0.28 + t * 1.45)) + t * 8.5;

        float filament1 = fbm2D(vec2(spin * 2.4, t * 10.5 - uTime * 0.18));
        float filament2 = fbm2D(vec2(spin * 5.2 - uTime * 0.3, t * 18.0));
        float plasma = filament1 * 0.68 + filament2 * 0.32;

        // Sharp inner photon edge fade + smooth outer taper
        float radialProfile = smoothstep(0.0, 0.07, t) * pow(1.0 - t, 1.55);

        // Relativistic Doppler beaming: approaching side brighter white-gold
        float doppler = 0.72 + 0.38 * cos(angle - 0.65);

        vec3 whiteHot = vec3(0.96, 0.86, 0.66);
        vec3 brightGold = vec3(0.84, 0.52, 0.16);
        vec3 deepOrange = vec3(0.62, 0.2, 0.04);

        vec3 col = mix(whiteHot, brightGold, smoothstep(0.02, 0.36, t));
        col = mix(col, deepOrange, smoothstep(0.32, 0.88, t));
        col *= (0.55 + plasma * 0.85) * doppler * uIntensity;

        float alpha = clamp(radialProfile * (0.48 + plasma * 0.68), 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createBlackHoleLensingHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.76 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float angle = atan(p.y, p.x);

        // Event horizon shadow radius in UV space (~0.32)
        float shadowR = 0.315;

        // Crisp relativistic photon ring hugging the black sphere
        float photonRing = exp(-pow((r - (shadowR + 0.014)) * 46.0, 2.0)) * 0.92;

        // Upper & lower gravitationally lensed arcs of the far-side accretion disk
        float vertWeight = pow(abs(sin(angle)), 1.35);
        float upperArc = exp(-pow((r - (shadowR + 0.095)) * 12.0, 2.0)) * smoothstep(-0.1, 0.35, p.y);
        float lowerArc = exp(-pow((r - (shadowR + 0.078)) * 14.0, 2.0)) * smoothstep(0.1, -0.35, p.y);
        float lensedDisk = (upperArc * 0.82 + lowerArc * 0.62) * (0.45 + 0.55 * vertWeight);

        // Flowing plasma streaks curving over and under the shadow
        float streakNoise = fbm2D(vec2(angle * 4.5 + uTime * 0.32, r * 14.0 - uTime * 0.14));
        lensedDisk *= (0.58 + streakNoise * 0.68);

        // Subtle golden Einstein gravitational-lensing corona bending outer light
        float einsteinGlow = exp(-pow((r - (shadowR + 0.18)) * 5.0, 2.0)) * 0.22;

        // Mask inside event horizon so shadow remains pitch-black
        float outsideShadow = smoothstep(shadowR - 0.008, shadowR + 0.012, r);
        float outerCut = smoothstep(1.0, 0.72, r);

        vec3 hotCore = vec3(0.95, 0.84, 0.64);
        vec3 goldPlasma = vec3(0.84, 0.48, 0.14);
        vec3 amberGlow = vec3(0.58, 0.22, 0.04);

        vec3 col = hotCore * photonRing + mix(goldPlasma, hotCore, 0.28) * lensedDisk + amberGlow * einsteinGlow;
        col *= outsideShadow * outerCut * uIntensity;

        float alpha = clamp((photonRing + lensedDisk + einsteinGlow) * outsideShadow * outerCut, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createRelativisticStreamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      ${NOISE_GLSL}
      void main() {
        float flow1 = fbm2D(vec2(vUv.x * 14.0 - uTime * 0.95, vUv.y * 6.0 + uTime * 0.12));
        float flow2 = fbm2D(vec2(vUv.x * 26.0 - uTime * 1.4, vUv.y * 10.0));
        float wisps = smoothstep(0.32, 0.85, flow1 * 0.65 + flow2 * 0.35);

        // Soft cylindrical core fade so stream reads as ethereal gas rather than a solid tube
        float coreFade = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.85);
        float endFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.78, vUv.x);

        vec3 startCol = vec3(0.86, 0.72, 0.48);
        vec3 endCol = vec3(1.18, 0.56, 0.16);
        vec3 col = mix(startCol, endCol, vUv.x) * (0.4 + wisps * 0.9);

        float alpha = coreFade * endFade * wisps * 0.42;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createAtmosphereRimMaterial(
  starRimHex: number,
  blackHoleRimHex: number,
  opacity = 0.65,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uStarRimColor: { value: new THREE.Color(starRimHex) },
      uBhRimColor: { value: new THREE.Color(blackHoleRimHex) },
      uStarPos: { value: new THREE.Vector3(0, 0, 0) },
      uBhPos: { value: new THREE.Vector3(640, 42, -480) },
      uOpacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uStarRimColor;
      uniform vec3 uBhRimColor;
      uniform vec3 uStarPos;
      uniform vec3 uBhPos;
      uniform float uOpacity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 n = normalize(vWorldNormal);
        float fresnel = pow(1.0 - max(0.0, dot(viewDir, n)), 3.2);

        vec3 toStar = normalize(uStarPos - vWorldPos);
        vec3 toBh = normalize(uBhPos - vWorldPos);

        float starSide = smoothstep(-0.25, 0.85, dot(n, toStar));
        float bhSide = smoothstep(-0.25, 0.85, dot(n, toBh));

        vec3 col = uStarRimColor * starSide + uBhRimColor * bhSide * 0.82;
        float alpha = fresnel * max(starSide, bhSide) * uOpacity;
        gl_FragColor = vec4(col * 0.75, alpha);
      }
    `,
  });
}
