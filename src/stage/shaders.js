import * as THREE from 'three';

// Night side faces away from the Sun, which sits at the origin.
export function nightMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        float ndl = dot(normalize(vNormalW), normalize(-vWorld));
        float dark = smoothstep(0.15, -0.28, ndl);
        vec3 night = texture2D(map, vUv).rgb;
        gl_FragColor = vec4(night * 1.45, dark * 0.95);
      }
    `,
  });
}

export function fresnelMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) } },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 4.4);
        gl_FragColor = vec4(color, rim * 0.72);
      }
    `,
  });
}

// Darkens the planet where the ring plane sits between the surface and the Sun.
export function addRingShadow(material) {
  const uniforms = {
    uCenter: { value: new THREE.Vector3() },
    uNormal: { value: new THREE.Vector3(0, 1, 0) },
    uInner: { value: 0.3 },
    uOuter: { value: 0.6 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vForgeWorld;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       vForgeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );
    shader.fragmentShader = `varying vec3 vForgeWorld;
uniform vec3 uCenter;
uniform vec3 uNormal;
uniform float uInner;
uniform float uOuter;
${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        vec3 dir = normalize(-vForgeWorld);
        float denom = dot(dir, uNormal);
        if (abs(denom) > 0.0001) {
          float t = dot(uCenter - vForgeWorld, uNormal) / denom;
          if (t > 0.02) {
            float radial = distance(vForgeWorld + dir * t, uCenter);
            if (radial > uInner && radial < uOuter) outgoingLight *= 0.42;
          }
        }
      }
      #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => 'forge-ring-shadow';
  return uniforms;
}
