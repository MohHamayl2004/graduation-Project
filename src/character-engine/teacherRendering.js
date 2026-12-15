import * as THREE from 'three';

// A small, linear studio environment for soft reflections in close-up. Stored
// only in the high preset, independent of any external HDR fetch or licence.
function studioMap(renderer) {
  const width = 128, height = 64;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const elevation = Math.PI * ((y + .5) / height - .5);
    for (let x = 0; x < width; x++) {
      const azimuth = 2 * Math.PI * ((x + .5) / width - .5);
      const panel = Math.exp(-(((azimuth - .9) / .52) ** 2 + ((elevation - .48) / .45) ** 2));
      const intensity = Math.min(255, 45 + 22 * Math.sin(elevation) + 200 * panel);
      pixels.set([intensity, intensity, intensity, 255], (y * width + x) * 4);
    }
  }
  const source = new THREE.DataTexture(pixels, width, height);
  source.mapping = THREE.EquirectangularReflectionMapping;
  source.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromEquirectangular(source);
  } finally {
    source.dispose();
    generator.dispose();
  }
}

const surfaces = {
  m005_head: { roughness: .62, normal: .76 },
  m005_body: { roughness: .86, normal: .92 },
  m005_opacity: { roughness: .74 },
};

export function setupTeacherRendering(renderer, scene) {
  const sky = new THREE.HemisphereLight(0xfffbf6, 0xc4cfda, 1.88);
  const key = new THREE.DirectionalLight(0xfff3e7, 2.52);
  const fill = new THREE.DirectionalLight(0xe0efff, 1.04);
  const edge = new THREE.DirectionalLight(0xfff7ea, 1.37);
  key.position.set(2.4, 3.6, 3.5);
  key.target.position.set(0, .86, 0);
  fill.position.set(-3.5, 1.35, 3);
  edge.position.set(-2, 3, -2.5);
  const lights = [sky, key, key.target, fill, edge];
  scene.add(...lights);
  Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, bottom: -1.15, top: 1.15, near: 1, far: 9 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(512, 512);
  key.shadow.normalBias = .004;
  key.shadow.bias = -.0004;
  key.shadow.radius = 2;
  key.shadow.intensity = .52;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let environment;

  function apply(root, quality = 'balanced') {
    const low = quality === 'low';
    const high = quality === 'high';
    const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), high ? 8 : low ? 1 : 4);
    let lit = false;
    root.traverse(node => {
      if (!node.isMesh) return;
      const materials = [].concat(node.material);
      node.castShadow = high && materials.every(m => m.isMeshStandardMaterial && !m.transparent);
      node.receiveShadow = high;
      for (const material of materials) {
        if (!material.isMeshStandardMaterial) continue;
        lit = true;
        const surface = surfaces[material.name];
        if (surface) {
          material.roughness = surface.roughness;
          if (surface.normal) material.normalScale.set(surface.normal, -surface.normal);
        }
        for (const map of [material.map, material.normalMap]) {
          if (!map || map.anisotropy === anisotropy) continue;
          map.anisotropy = anisotropy;
          map.needsUpdate = true;
        }
      }
    });
    // Do not tone map the previous teacher's baked unlit artwork.
    renderer.toneMapping = lit ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.04;
    edge.visible = !low;
    renderer.shadowMap.enabled = key.castShadow = high && lit;
    if (high && lit && renderer.extensions.has('EXT_color_buffer_float')) {
      environment ??= studioMap(renderer);
      scene.environment = environment.texture;
      scene.environmentIntensity = .42;
    } else if (environment) {
      scene.environment = null;
      environment.dispose();
      environment = null;
    }
  }

  function dispose() {
    scene.remove(...lights);
    key.shadow.dispose();
    if (environment) {
      scene.environment = null;
      environment.dispose();
      environment = null;
    }
  }
  return { apply, dispose };
}
