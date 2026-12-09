// ==================== CINEMATIC REAL-HUMAN MALE 3D EXERCISE ENGINE ====================
// Loads full-body textured male athlete SkinnedMesh (assets/models/male.glb) with
// realistic face, skin textures, styled 3D hair, eyes, athletic outfit & footwear.
// Uses world-space skeletal quaternion deltas for natural anatomical motion across
// 12 distinct routine-matched exercises, injects prominent BRIGHT YELLOW (#fde047)
// muscle zone glow & pulsing yellow pressure-point beacons on live bones, and
// enforces timer-gated exercising on #workoutPlayer.

(function () {
  const controllers = new WeakMap();
  let cachedGlbPromise = null;
  let cachedGlbBuffer = null;

  function preloadExercise3D() {
    if (cachedGlbBuffer) return Promise.resolve(cachedGlbBuffer);
    if (cachedGlbPromise) return cachedGlbPromise;
    if (typeof fetch !== 'function') return Promise.resolve(null);
    cachedGlbPromise = fetch('assets/models/male.glb')
      .then(res => (res.ok ? res.arrayBuffer() : null))
      .then(buf => {
        cachedGlbBuffer = buf;
        return buf;
      })
      .catch(() => null);
    return cachedGlbPromise;
  }

  function stopExercise3D(canvas) {
    if (!canvas) return;
    const ctrl = controllers.get(canvas);
    if (ctrl) ctrl.pause();
  }

  function buildStudioEnvMap(renderer) {
    if (typeof THREE.PMREMGenerator !== 'function' || typeof renderer.getContext !== 'function') {
      return null;
    }
    try {
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x101218);

      const softTop = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 4),
        new THREE.MeshBasicMaterial({ color: 0xf4f7ff, side: THREE.DoubleSide })
      );
      softTop.position.set(1.5, 3.2, 2.5);
      softTop.lookAt(0, 0, 0);
      envScene.add(softTop);

      const warmRim = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 3),
        new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide })
      );
      warmRim.position.set(-2.5, 1.5, -2.5);
      warmRim.lookAt(0, 0, 0);
      envScene.add(warmRim);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromScene(envScene, 0.04);
      pmrem.dispose();
      softTop.geometry.dispose();
      softTop.material.dispose();
      warmRim.geometry.dispose();
      warmRim.material.dispose();
      return rt.texture;
    } catch (_) {
      return null;
    }
  }

  // Preserves original PBR skin/outfit textures while adding prominent YELLOW (#fde047) muscle zone highlights
  function enhanceMaleMuscleMaterial(origMat, muscleUniforms) {
    const mat = origMat.clone();
    mat.onBeforeCompile = shader => {
      shader.uniforms.uActiveA = muscleUniforms.uActiveA;
      shader.uniforms.uActiveB = muscleUniforms.uActiveB;
      shader.uniforms.uPulse = muscleUniforms.uPulse;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vRestPos;'
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvRestPos = position;'
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec4 uActiveA;\nuniform vec4 uActiveB;\nuniform float uPulse;\nvarying vec3 vRestPos;\n' +
          'float g2(float dx, float dy, float sx, float sy) { return exp(-(dx*dx/(2.0*sx*sx) + dy*dy/(2.0*sy*sy))); }'
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          'vec3 rp = vRestPos;\n' +
          'float ax = abs(rp.x);\n' +
          'float torsoMask = 1.0 - smoothstep(0.14, 0.21, ax);\n' +
          'float frontFace = smoothstep(0.01, 0.065, rp.z);\n' +
          'float backFace = smoothstep(-0.02, -0.075, rp.z);\n' +
          'float mChest = g2(ax - 0.078, rp.y - 1.38, 0.062, 0.064) * frontFace * torsoMask;\n' +
          'float mAbs = g2(rp.x, rp.y - 1.15, 0.088, 0.115) * frontFace * torsoMask;\n' +
          'float mLats = g2(ax - 0.095, rp.y - 1.35, 0.082, 0.135) * backFace * torsoMask;\n' +
          'float mDelts = g2(ax - 0.175, rp.y - 1.49, 0.062, 0.068);\n' +
          'float armDist = g2(ax - 0.24, rp.y - 1.38, 0.078, 0.125);\n' +
          'float mBiceps = armDist * smoothstep(-0.065, -0.015, rp.z);\n' +
          'float mTriceps = armDist * smoothstep(-0.045, -0.095, rp.z);\n' +
          'float legDist = (1.0 - smoothstep(0.15, 0.21, ax)) * smoothstep(0.55, 0.62, rp.y) * (1.0 - smoothstep(0.98, 1.04, rp.y));\n' +
          'float mQuads = legDist * smoothstep(-0.01, 0.045, rp.z);\n' +
          'float mHams = legDist * smoothstep(0.0, -0.05, rp.z);\n' +
          'vec4 mA = vec4(mChest, mAbs, mLats, mDelts);\n' +
          'vec4 mB = vec4(mBiceps, mTriceps, mQuads, mHams);\n' +
          'float rawHeat = clamp(dot(mA, uActiveA) + dot(mB, uActiveB), 0.0, 1.0);\n' +
          'float striation = 0.88 + 0.12 * sin((rp.y + rp.x) * 185.0);\n' +
          'float mGlow = pow(rawHeat, 1.04) * uPulse * striation;\n' +
          'vec3 warmAmber = vec3(0.96, 0.72, 0.06);\n' +
          'vec3 brightYellow = vec3(0.99, 0.88, 0.28);\n' +
          'vec3 peakGold = vec3(1.0, 0.96, 0.66);\n' +
          'vec3 yellowTone = mix(warmAmber, brightYellow, smoothstep(0.12, 0.62, rawHeat));\n' +
          'yellowTone = mix(yellowTone, peakGold, smoothstep(0.62, 1.0, rawHeat) * uPulse);\n' +
          'diffuseColor.rgb = mix(diffuseColor.rgb, yellowTone, clamp(mGlow * 0.72, 0.0, 0.82));\n' +
          'totalEmissiveRadiance += yellowTone * (mGlow * 1.15);'
        );
    };
    return mat;
  }

  function createSpotlightFloorTexture() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
    g.addColorStop(0.0, 'rgba(253, 224, 71, 0.20)');
    g.addColorStop(0.32, 'rgba(148, 163, 184, 0.16)');
    g.addColorStop(0.68, 'rgba(30, 34, 42, 0.09)');
    g.addColorStop(1.0, 'rgba(7, 5, 4, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createMoteTexture() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(254, 249, 195, 0.95)');
    g.addColorStop(0.45, 'rgba(253, 224, 71, 0.35)');
    g.addColorStop(1.0, 'rgba(253, 224, 71, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildPropMaterials() {
    return {
      steel: new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.32, metalness: 0.74 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xd9dee5, roughness: 0.18, metalness: 0.90 }),
      leather: new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.62, metalness: 0.12 }),
      matTop: new THREE.MeshStandardMaterial({ color: 0x24272e, roughness: 0.88, metalness: 0.04 }),
      matEdge: new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.85, metalness: 0.05 })
    };
  }

  function createDumbbellProp(propMats, plateScale = 1) {
    const group = new THREE.Group();
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.30 * plateScale, 16),
      propMats.chrome
    );
    bar.rotation.z = Math.PI * 0.5;
    bar.castShadow = true;
    group.add(bar);

    [-0.115, -0.09, 0.09, 0.115].forEach((offset, idx) => {
      const r = (idx === 1 || idx === 2 ? 0.078 : 0.064) * plateScale;
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.018 * plateScale, 26),
        propMats.steel
      );
      plate.rotation.z = Math.PI * 0.5;
      plate.position.x = offset * plateScale;
      plate.castShadow = true;
      group.add(plate);
    });
    return group;
  }

  function createBarbellProp(propMats, barWidth = 1.18) {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, barWidth, 18),
      propMats.chrome
    );
    shaft.rotation.z = Math.PI * 0.5;
    shaft.castShadow = true;
    group.add(shaft);

    const span = barWidth * 0.42;
    [-span - 0.052, -span, span, span + 0.052].forEach((xPos, idx) => {
      const outer = idx === 0 || idx === 3;
      const radius = outer ? 0.132 : 0.162;
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, 0.030, 28),
        propMats.steel
      );
      plate.rotation.z = Math.PI * 0.5;
      plate.position.x = xPos;
      plate.castShadow = true;
      group.add(plate);
    });
    return group;
  }

  function createInclineBenchProp(propMats) {
    const bench = new THREE.Group();
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 1.00), propMats.steel);
    rail.position.set(0, 0.04, 0.04);
    bench.add(rail);

    [-0.40, 0.42].forEach(z => {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.04, 0.08), propMats.steel);
      foot.position.set(0, 0.02, z);
      foot.castShadow = true;
      bench.add(foot);
    });

    const postFront = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 14), propMats.steel);
    postFront.position.set(0, 0.24, 0.28);
    bench.add(postFront);

    const postRear = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.56, 14), propMats.steel);
    postRear.position.set(0, 0.30, -0.22);
    bench.add(postRear);

    const seatPad = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.065, 0.30), propMats.leather);
    seatPad.position.set(0, 0.46, 0.22);
    seatPad.rotation.x = -0.15;
    seatPad.castShadow = true;
    seatPad.receiveShadow = true;
    bench.add(seatPad);

    const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.065, 0.70), propMats.leather);
    backPad.position.set(0, 0.67, -0.20);
    backPad.rotation.x = 0.62;
    backPad.castShadow = true;
    backPad.receiveShadow = true;
    bench.add(backPad);

    return bench;
  }

  function createCableTowerProp(propMats, isHighPulley) {
    const group = new THREE.Group();
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.76, 0.34), propMats.steel);
    stack.position.set(0, 0.88, 0);
    stack.castShadow = true;
    stack.receiveShadow = true;
    group.add(stack);

    for (let i = 0; i < 9; i++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.28), propMats.chrome);
      plate.position.set(0, 0.22 + i * 0.11, 0.04);
      group.add(plate);
    }

    const pulleyY = isHighPulley ? 1.76 : 0.76;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.50), propMats.steel);
    arm.position.set(0, pulleyY, 0.28);
    arm.castShadow = true;
    group.add(arm);

    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20), propMats.chrome);
    wheel.rotation.z = Math.PI * 0.5;
    wheel.position.set(0, pulleyY, 0.52);
    group.add(wheel);

    return { group, anchorLocal: new THREE.Vector3(0, pulleyY, 0.52) };
  }

  function createPressureBeacon(muscleKey) {
    const beacon = new THREE.Group();
    beacon.userData.muscleKey = muscleKey;
    beacon.visible = false;

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.98, depthTest: false })
    );
    core.renderOrder = 25;
    beacon.add(core);

    const ringA = new THREE.Mesh(
      new THREE.RingGeometry(0.028, 0.040, 30),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthTest: false })
    );
    ringA.renderOrder = 25;
    beacon.add(ringA);

    const ringB = new THREE.Mesh(
      new THREE.RingGeometry(0.044, 0.056, 30),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthTest: false })
    );
    ringB.renderOrder = 25;
    beacon.add(ringB);

    beacon.userData.core = core;
    beacon.userData.ringA = ringA;
    beacon.userData.ringB = ringB;
    return beacon;
  }

  function disposeObjectTree(obj) {
    obj.traverse(child => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  }

  function ensureCanvasController(canvas) {
    const existing = controllers.get(canvas);
    if (existing) return existing;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (_) {
      return null;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
    }

    const scene = new THREE.Scene();
    const envTex = buildStudioEnvMap(renderer);
    if (envTex) scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);

    // Realistic Human Studio Lighting: clean neutral-warm key light + subtle cool back rim + bounce fill
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e1b18, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    keyLight.position.set(2.4, 4.0, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const d = 1.65;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.55);
    fillLight.position.set(-2.2, 2.2, 2.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xcbe2ff, 1.10);
    rimLight.position.set(-2.5, 2.4, -2.5);
    scene.add(rimLight);

    const warmBounce = new THREE.DirectionalLight(0xfde047, 0.25);
    warmBounce.position.set(0.4, -1.0, 2.2);
    scene.add(warmBounce);

    const muscleUniforms = {
      uActiveA: { value: new THREE.Vector4(0, 0, 0, 0) },
      uActiveB: { value: new THREE.Vector4(0, 0, 0, 0) },
      uPulse: { value: 0.5 }
    };

    const propMats = buildPropMaterials();

    const haloTex = createSpotlightFloorTexture();
    if (haloTex) {
      const floorHalo = new THREE.Mesh(
        new THREE.CircleGeometry(1.55, 48),
        new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false })
      );
      floorHalo.rotation.x = -Math.PI * 0.5;
      floorHalo.position.y = -0.022;
      scene.add(floorHalo);
    }

    const matBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.022, 1.58), propMats.matTop);
    matBody.position.set(0, -0.011, 0);
    matBody.receiveShadow = true;
    scene.add(matBody);

    const matBorder = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.008, 1.60), propMats.matEdge);
    matBorder.position.set(0, -0.020, 0);
    scene.add(matBorder);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.ShadowMaterial({ opacity: 0.48 })
    );
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.position.y = 0.001;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    let motes = null;
    const moteTex = createMoteTexture();
    if (moteTex) {
      const moteCount = 26;
      const motePos = new Float32Array(moteCount * 3);
      for (let i = 0; i < moteCount; i++) {
        motePos[i * 3] = (Math.random() - 0.5) * 1.9;
        motePos[i * 3 + 1] = Math.random() * 1.9;
        motePos[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      motes = new THREE.Points(
        moteGeo,
        new THREE.PointsMaterial({
          size: 0.036,
          map: moteTex,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      scene.add(motes);
    }

    const dynamicPropsGroup = new THREE.Group();
    scene.add(dynamicPropsGroup);

    const beaconConfigs = [
      { key: 'chest', side: -1 },
      { key: 'chest', side: 1 },
      { key: 'abs', side: 0 },
      { key: 'lats', side: -1 },
      { key: 'lats', side: 1 },
      { key: 'delts', side: -1 },
      { key: 'delts', side: 1 },
      { key: 'biceps', side: -1 },
      { key: 'biceps', side: 1 },
      { key: 'triceps', side: -1 },
      { key: 'triceps', side: 1 },
      { key: 'quads', side: -1 },
      { key: 'quads', side: 1 },
      { key: 'hamstrings', side: -1 },
      { key: 'hamstrings', side: 1 }
    ];
    const pressureBeacons = beaconConfigs.map(cfg => {
      const b = createPressureBeacon(cfg.key);
      b.userData.side = cfg.side;
      scene.add(b);
      return b;
    });

    // Ready Player Me Human Male rig & rest orientation tables
    let maleScene = null;
    let bones = null;
    let restLocalQ = {};
    let restLocalP = {};
    let restWorldQ = {};
    let handSocketL = null;
    let handSocketR = null;
    let modelLoading = false;

    let currentKind = 'squat';
    let currentDetailView = false;
    let cableProp = null;
    let cableLine = null;
    let ropeEndMesh = null;
    let sharedBarbell = null;

    let activeAnimTime = 0;
    let idleAnimTime = 0;
    let lastFrameNow = performance.now();
    let rafId = null;
    let running = false;
    let lastAspect = 0;

    const handlePosL = new THREE.Vector3();
    const handlePosR = new THREE.Vector3();
    const cableStart = new THREE.Vector3();
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpOff = new THREE.Vector3();
    const _parentWQ = new THREE.Quaternion();
    const _targetWQ = new THREE.Quaternion();
    const _eul = new THREE.Euler(0, 0, 0, 'YXZ');

    const clearDynamicProps = () => {
      [dynamicPropsGroup, handSocketL, handSocketR].forEach(g => {
        if (!g) return;
        while (g.children.length > 0) {
          const child = g.children[0];
          g.remove(child);
          disposeObjectTree(child);
        }
      });
      cableProp = null;
      cableLine = null;
      ropeEndMesh = null;
      sharedBarbell = null;
    };

    const rebuildExerciseProps = () => {
      clearDynamicProps();
      if (currentKind === 'incline_press') {
        const bench = createInclineBenchProp(propMats);
        bench.rotation.y = Math.PI * 0.08;
        dynamicPropsGroup.add(bench);
        if (handSocketL) handSocketL.add(createDumbbellProp(propMats, 0.88));
        if (handSocketR) handSocketR.add(createDumbbellProp(propMats, 0.88));
      } else if (currentKind === 'bicep_curl' || currentKind === 'deadlift') {
        sharedBarbell = createBarbellProp(propMats, currentKind === 'bicep_curl' ? 1.12 : 1.26);
        dynamicPropsGroup.add(sharedBarbell);
      } else if (currentKind === 'lateral_raise') {
        if (handSocketL) handSocketL.add(createDumbbellProp(propMats, 0.84));
        if (handSocketR) handSocketR.add(createDumbbellProp(propMats, 0.84));
      } else if (currentKind === 'lat_row' || currentKind === 'tricep_pushdown') {
        cableProp = createCableTowerProp(propMats, currentKind === 'tricep_pushdown');
        cableProp.group.position.set(0, 0, 0.96);
        cableProp.group.rotation.y = Math.PI;
        dynamicPropsGroup.add(cableProp.group);

        const ropeGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(0, 1, 0.5)
        ]);
        cableLine = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: 0xd4d8e0 }));
        dynamicPropsGroup.add(cableLine);

        ropeEndMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.015, 0.015, 0.26, 14),
          propMats.steel
        );
        ropeEndMesh.rotation.z = Math.PI * 0.5;
        dynamicPropsGroup.add(ropeEndMesh);
      }
    };

    const parseMaleBuffer = buf => {
      if (!buf || typeof THREE.GLTFLoader !== 'function') return;
      const loader = new THREE.GLTFLoader();
      loader.parse(buf.slice(0), '', gltf => {
        maleScene = gltf.scene;
        maleScene.updateMatrixWorld(true);

        const mapBones = {};
        const localQ = {};
        const localP = {};
        const worldQ = {};

        maleScene.traverse(o => {
          if (o.isBone) {
            mapBones[o.name] = o;
            localQ[o.name] = o.quaternion.clone();
            localP[o.name] = o.position.clone();
            const q = new THREE.Quaternion();
            o.getWorldQuaternion(q);
            worldQ[o.name] = q;
          }
          if (o.isMesh) {
            o.frustumCulled = false;
            o.castShadow = true;
            o.receiveShadow = true;
            // Preserve photoreal textures on hair, skin face, eyes & sneakers; inject yellow muscle shader on body/top/bottom
            if (o.material && /Wolf3D_Body|Wolf3D_Outfit_Top|Wolf3D_Outfit_Bottom/.test(o.material.name || o.name)) {
              o.material = enhanceMaleMuscleMaterial(o.material, muscleUniforms);
            }
          }
        });

        bones = mapBones;
        restLocalQ = localQ;
        restLocalP = localP;
        restWorldQ = worldQ;

        if (bones.LeftHand) {
          handSocketL = new THREE.Group();
          handSocketL.position.set(0.01, -0.075, 0.045);
          handSocketL.rotation.set(0, 0, Math.PI * 0.5);
          bones.LeftHand.add(handSocketL);
        }
        if (bones.RightHand) {
          handSocketR = new THREE.Group();
          handSocketR.position.set(-0.01, -0.075, 0.045);
          handSocketR.rotation.set(0, 0, Math.PI * 0.5);
          bones.RightHand.add(handSocketR);
        }

        scene.add(maleScene);
        rebuildExerciseProps();
      });
    };

    const ensureMaleModelLoaded = () => {
      if (maleScene || modelLoading) return;
      modelLoading = true;
      preloadExercise3D().then(buf => {
        modelLoading = false;
        if (buf) parseMaleBuffer(buf);
      });
    };

    // Resets entire male skeleton cleanly to neutral Ready Player Me rest pose
    const resetBonesToRest = () => {
      if (!bones) return;
      for (const name in bones) {
        bones[name].quaternion.copy(restLocalQ[name]);
        bones[name].position.copy(restLocalP[name]);
      }
      maleScene.position.set(0, 0, 0);
      maleScene.rotation.set(0, 0, 0);
      maleScene.updateMatrixWorld(true);
    };

    // Rotates any bone by world-space Euler delta around its own anatomical pivot
    const applyWorldDelta = (name, rx, ry, rz, parentDeltaQ) => {
      const b = bones[name];
      if (!b || !b.parent || !restWorldQ[name]) return new THREE.Quaternion();
      const localDelta = new THREE.Quaternion().setFromEuler(_eul.set(rx, ry, rz, 'YXZ'));
      const worldDelta = parentDeltaQ ? localDelta.multiply(parentDeltaQ) : localDelta;
      b.parent.getWorldQuaternion(_parentWQ);
      _targetWQ.copy(worldDelta).multiply(restWorldQ[name]);
      b.quaternion.copy(_parentWQ).invert().multiply(_targetWQ);
      b.updateMatrixWorld(true);
      return worldDelta;
    };

    const configureExercise = (exercise, isDetailView) => {
      currentKind = window.getExerciseDemoKind ? window.getExerciseDemoKind(exercise) : 'squat';
      currentDetailView = Boolean(isDetailView);
      activeAnimTime = 0;
      idleAnimTime = 0;
      lastFrameNow = performance.now();
      ensureMaleModelLoaded();
      rebuildExerciseProps();
    };

    const resizeIfNeeded = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(280, Math.round(rect.width || 390));
      const h = Math.max(280, Math.round(rect.height || 388));
      const nextAspect = w / h;
      if (canvas.width !== w || canvas.height !== h || Math.abs(lastAspect - nextAspect) > 0.001) {
        lastAspect = nextAspect;
        renderer.setSize(w, h, false);
        camera.aspect = nextAspect;
        camera.updateProjectionMatrix();
      }
    };

    const positionBeaconOnBone = (beacon, key, side) => {
      if (!bones) return;
      if (key === 'chest' && bones.Spine2) {
        bones.Spine2.getWorldPosition(tmpA);
        bones.Spine2.getWorldQuaternion(tmpQ);
        tmpOff.set(side * 0.088, 0.02, 0.125).applyQuaternion(tmpQ);
        beacon.position.copy(tmpA).add(tmpOff);
      } else if (key === 'abs' && bones.Spine) {
        bones.Spine.getWorldPosition(tmpA);
        bones.Spine.getWorldQuaternion(tmpQ);
        tmpOff.set(0, 0.03, 0.12).applyQuaternion(tmpQ);
        beacon.position.copy(tmpA).add(tmpOff);
      } else if (key === 'lats' && bones.Spine2) {
        bones.Spine2.getWorldPosition(tmpA);
        bones.Spine2.getWorldQuaternion(tmpQ);
        tmpOff.set(side * 0.105, -0.02, -0.13).applyQuaternion(tmpQ);
        beacon.position.copy(tmpA).add(tmpOff);
      } else if (key === 'delts') {
        const b = bones[side < 0 ? 'LeftArm' : 'RightArm'];
        if (b) {
          b.getWorldPosition(tmpA);
          b.getWorldQuaternion(tmpQ);
          tmpOff.set(side * -0.02, 0.01, 0.035).applyQuaternion(tmpQ);
          beacon.position.copy(tmpA).add(tmpOff);
        }
      } else if (key === 'biceps' || key === 'triceps') {
        const bArm = bones[side < 0 ? 'LeftArm' : 'RightArm'];
        const bFore = bones[side < 0 ? 'LeftForeArm' : 'RightForeArm'];
        if (bArm && bFore) {
          bArm.getWorldPosition(tmpA);
          bFore.getWorldPosition(tmpB);
          bArm.getWorldQuaternion(tmpQ);
          tmpOff.set(0, 0, key === 'biceps' ? 0.065 : -0.065).applyQuaternion(tmpQ);
          beacon.position.copy(tmpA).lerp(tmpB, 0.5).add(tmpOff);
        }
      } else if (key === 'quads' || key === 'hamstrings') {
        const bHip = bones[side < 0 ? 'LeftUpLeg' : 'RightUpLeg'];
        const bKnee = bones[side < 0 ? 'LeftLeg' : 'RightLeg'];
        if (bHip && bKnee) {
          bHip.getWorldPosition(tmpA);
          bKnee.getWorldPosition(tmpB);
          bHip.getWorldQuaternion(tmpQ);
          tmpOff.set(0, 0, key === 'quads' ? 0.08 : -0.08).applyQuaternion(tmpQ);
          beacon.position.copy(tmpA).lerp(tmpB, 0.48).add(tmpOff);
        }
      }
    };

    const animate = now => {
      if (!running) return;
      resizeIfNeeded();

      const dt = Math.min(0.05, Math.max(0, (now - lastFrameNow) / 1000));
      lastFrameNow = now;
      idleAnimTime += dt;

      const timerRunning = currentDetailView
        ? true
        : (typeof window.isExerciseTimerActive === 'function' ? window.isExerciseTimerActive() : false);

      if (timerRunning) {
        activeAnimTime += dt;
      }

      const elapsed = activeAnimTime;
      const repCycle = timerRunning ? (0.5 - 0.5 * Math.cos(elapsed * 2.15)) : 0.0;
      const orbit = Math.sin(idleAnimTime * 0.45) * 0.07;
      const breath = Math.sin(idleAnimTime * 1.9) * 0.015;

      let targetCamPos = new THREE.Vector3(1.90, 1.34, 4.18);
      let targetLookAt = new THREE.Vector3(0, 0.88, 0);
      let activeMuscles = ['quads'];
      let phaseLabel = timerRunning ? 'CONTROLLED TEMPO' : 'TAP ▶ TO START EXERCISE';
      let pressureCue = 'ACTIVE MUSCLE PRESSURE POINTS';

      if (bones && maleScene) {
        resetBonesToRest();

        // Natural A-pose adjustment + subtle breath
        let qHips = applyWorldDelta('Hips', 0, 0, 0, null);
        let qSp0 = applyWorldDelta('Spine', breath, 0, 0, qHips);
        let qSp1 = applyWorldDelta('Spine1', 0.01, 0, 0, qSp0);
        let qSp2 = applyWorldDelta('Spine2', -breath * 0.6, 0, 0, qSp1);

        let needsFloorGround = true;
        let floorTargetY = 0.020;
        let extraHopY = 0;

        if (currentKind === 'incline_press') {
          floorTargetY = 0.025;
          activeMuscles = ['chest', 'delts'];
          maleScene.rotation.y = Math.PI * 0.08;
          bones.Hips.position.set(0, 0.56, 0.16);
          qHips = applyWorldDelta('Hips', 0, 0, 0, null);
          qSp0 = applyWorldDelta('Spine', -0.34, 0, 0, qHips);
          qSp1 = applyWorldDelta('Spine1', -0.32, 0, 0, qSp0);
          qSp2 = applyWorldDelta('Spine2', -0.26, 0, 0, qSp1);
          applyWorldDelta('Head', 0.55, 0, 0, qSp2);

          const qThL = applyWorldDelta('LeftUpLeg', -1.42, 0, 0.08, qHips);
          const qThR = applyWorldDelta('RightUpLeg', -1.42, 0, -0.08, qHips);
          applyWorldDelta('LeftLeg', 1.40, 0, 0, qThL);
          applyWorldDelta('RightLeg', 1.40, 0, 0, qThR);

          const p = repCycle;
          const qArmL = applyWorldDelta('LeftArm', -0.95 - p * 0.45, 0, 0.15 + p * 0.30, qSp2);
          const qArmR = applyWorldDelta('RightArm', -0.95 - p * 0.45, 0, -0.15 - p * 0.30, qSp2);
          applyWorldDelta('LeftForeArm', -1.15 + p * 0.95, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -1.15 + p * 0.95, 0, 0, qArmR);

          targetCamPos.set(2.30, 1.32, 3.60);
          targetLookAt.set(0, 0.70, 0);
          if (timerRunning) phaseLabel = p > 0.6 ? 'PEAK CHEST & DELT PRESS' : 'CONTROLLED 45° DESCENT';
          pressureCue = 'UPPER CHEST & ANTERIOR DELTS';
        } else if (currentKind === 'squat') {
          activeMuscles = ['quads', 'hamstrings'];
          const d = repCycle;
          qSp0 = applyWorldDelta('Spine', d * 0.16, 0, 0, qHips);
          qSp1 = applyWorldDelta('Spine1', d * 0.12, 0, 0, qSp0);
          qSp2 = applyWorldDelta('Spine2', d * 0.08, 0, 0, qSp1);
          applyWorldDelta('Head', -d * 0.24, 0, 0, qSp2);

          const hipAng = -0.04 - d * 1.18;
          const kneeAng = 0.08 + d * 1.42;
          const qThL = applyWorldDelta('LeftUpLeg', hipAng, 0, 0.08, qHips);
          const qThR = applyWorldDelta('RightUpLeg', hipAng, 0, -0.08, qHips);
          const qKnL = applyWorldDelta('LeftLeg', kneeAng, 0, 0, qThL);
          const qKnR = applyWorldDelta('RightLeg', kneeAng, 0, 0, qThR);
          applyWorldDelta('LeftFoot', -(hipAng + kneeAng), 0, 0, qKnL);
          applyWorldDelta('RightFoot', -(hipAng + kneeAng), 0, 0, qKnR);

          const qArmL = applyWorldDelta('LeftArm', -0.15 - d * 1.15, 0, -0.25 + d * 0.12, qSp2);
          const qArmR = applyWorldDelta('RightArm', -0.15 - d * 1.15, 0, 0.25 - d * 0.12, qSp2);
          applyWorldDelta('LeftForeArm', -0.22 - d * 0.20, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -0.22 - d * 0.20, 0, 0, qArmR);

          if (timerRunning) phaseLabel = d > 0.65 ? 'PARALLEL DEPTH · DRIVE UP' : 'HIPS BACK · TORSO PROUD';
          pressureCue = 'QUADRICEPS & GLUTES LOAD';
        } else if (currentKind === 'bicep_curl') {
          activeMuscles = ['biceps', 'delts'];
          const c = repCycle;
          const qArmL = applyWorldDelta('LeftArm', -0.04, 0, -0.38, qSp2);
          const qArmR = applyWorldDelta('RightArm', -0.04, 0, 0.38, qSp2);
          const qForeL = applyWorldDelta('LeftForeArm', -0.32 - c * 1.62, 0, 0, qArmL);
          const qForeR = applyWorldDelta('RightForeArm', -0.32 - c * 1.62, 0, 0, qArmR);
          applyWorldDelta('LeftHand', 0, -1.25, 0, qForeL);
          applyWorldDelta('RightHand', 0, 1.25, 0, qForeR);

          if (timerRunning) phaseLabel = c > 0.65 ? 'PEAK BICEP SQUEEZE' : 'ELBOWS PINNED · LOWER SLOW';
          pressureCue = 'BICEPS PEAK & FRONT DELTS';
        } else if (currentKind === 'lateral_raise') {
          activeMuscles = ['delts'];
          const lift = repCycle;
          const qArmL = applyWorldDelta('LeftArm', -0.10, 0, -0.32 + lift * 1.32, qSp2);
          const qArmR = applyWorldDelta('RightArm', -0.10, 0, 0.32 - lift * 1.32, qSp2);
          applyWorldDelta('LeftForeArm', -0.20, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -0.20, 0, 0, qArmR);

          if (timerRunning) phaseLabel = lift > 0.65 ? 'HOLD AT SHOULDER HEIGHT' : 'LEAD WITH ELBOWS';
          pressureCue = 'LATERAL DELTOIDS & TRAPS';
        } else if (currentKind === 'plank') {
          needsFloorGround = false;
          activeMuscles = ['abs'];
          maleScene.rotation.y = Math.PI * 0.28;
          bones.Hips.position.set(0, 0.34 + breath * 0.5, 0.06);
          qHips = applyWorldDelta('Hips', 1.44, 0, 0, null);
          qSp0 = applyWorldDelta('Spine', 0, 0, 0, qHips);
          qSp2 = applyWorldDelta('Spine2', 0, 0, 0, qSp0);
          applyWorldDelta('Head', -0.78, 0, 0, qSp2);

          const qArmL = applyWorldDelta('LeftArm', -1.35, 0, -0.35, qSp2);
          const qArmR = applyWorldDelta('RightArm', -1.35, 0, 0.35, qSp2);
          applyWorldDelta('LeftForeArm', -1.42, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -1.42, 0, 0, qArmR);

          targetCamPos.set(2.55, 1.05, 3.18);
          targetLookAt.set(0, 0.25, 0);
          if (timerRunning) phaseLabel = 'ISOMETRIC CORE BRACE';
          pressureCue = 'RECTUS ABDOMINIS & CORE';
        } else if (currentKind === 'lat_row') {
          floorTargetY = 0.025;
          activeMuscles = ['lats', 'biceps'];
          bones.Hips.position.set(0, 0.54, -0.22);
          const p = repCycle;
          qSp0 = applyWorldDelta('Spine', 0.14 - p * 0.10, 0, 0, qHips);
          qSp2 = applyWorldDelta('Spine2', 0.08 - p * 0.06, 0, 0, qSp0);

          const qThL = applyWorldDelta('LeftUpLeg', -1.36, 0, 0.08, qHips);
          applyWorldDelta('LeftLeg', 1.36, 0, 0, qThL);
          const qThR = applyWorldDelta('RightUpLeg', 0.18, 0, -0.08, qHips);
          const qKnR = applyWorldDelta('RightLeg', 1.24, 0, 0, qThR);
          applyWorldDelta('RightFoot', -0.92, 0, 0, qKnR);

          const qArmL = applyWorldDelta('LeftArm', -1.12 + p * 0.88, 0, -0.25, qSp2);
          const qArmR = applyWorldDelta('RightArm', -1.12 + p * 0.88, 0, 0.25, qSp2);
          applyWorldDelta('LeftForeArm', -0.18 - p * 1.15, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -0.18 - p * 1.15, 0, 0, qArmR);

          targetCamPos.set(3.05, 1.48, 3.98);
          targetLookAt.set(0, 0.88, 0.18);
          if (timerRunning) phaseLabel = p > 0.65 ? 'SQUEEZE SHOULDER BLADES' : 'FULL LAT EXTENSION';
          pressureCue = 'LATISSIMUS DORSI & RHOMBOIDS';
        } else if (currentKind === 'tricep_pushdown') {
          activeMuscles = ['triceps'];
          bones.Hips.position.set(0, 1.02, 0.06);
          qSp0 = applyWorldDelta('Spine', 0.10, 0, 0, qHips);
          const pressDown = repCycle;
          const qArmL = applyWorldDelta('LeftArm', -0.14, 0, -0.35, qSp0);
          const qArmR = applyWorldDelta('RightArm', -0.14, 0, 0.35, qSp0);
          applyWorldDelta('LeftForeArm', -1.62 + pressDown * 1.38, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -1.62 + pressDown * 1.38, 0, 0, qArmR);

          targetCamPos.set(2.95, 1.50, 3.92);
          targetLookAt.set(0, 0.90, 0.22);
          if (timerRunning) phaseLabel = pressDown > 0.65 ? 'TRICEP LOCKOUT & FLARE' : 'KEEP ELBOWS PINNED';
          pressureCue = 'TRICEPS LONG & LATERAL HEAD';
        } else if (currentKind === 'sun_reach') {
          activeMuscles = ['delts', 'chest', 'lats'];
          const reach = timerRunning ? (0.5 - 0.5 * Math.cos(elapsed * 1.45)) : 0.0;
          qSp0 = applyWorldDelta('Spine', -reach * 0.08, 0, 0, qHips);
          qSp2 = applyWorldDelta('Spine2', -reach * 0.08, 0, 0, qSp0);
          applyWorldDelta('Head', -reach * 0.22, 0, 0, qSp2);
          const qArmL = applyWorldDelta('LeftArm', -reach * 0.20, 0, -0.30 + reach * 2.45, qSp2);
          const qArmR = applyWorldDelta('RightArm', -reach * 0.20, 0, 0.30 - reach * 2.45, qSp2);
          applyWorldDelta('LeftForeArm', -0.12, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -0.12, 0, 0, qArmR);

          targetCamPos.set(1.85, 1.40, 4.35);
          targetLookAt.set(0, 0.94, 0);
          if (timerRunning) phaseLabel = reach > 0.6 ? 'INHALE · OVERHEAD REACH' : 'EXHALE · RELAX SHOULDERS';
          pressureCue = 'SHOULDERS, CHEST & UPPER BACK';
        } else if (currentKind === 'jumping_jack') {
          activeMuscles = ['quads', 'delts', 'abs'];
          const jack = timerRunning ? (0.5 - 0.5 * Math.cos(elapsed * 4.4)) : 0.0;
          extraHopY = Math.sin(jack * Math.PI) * 0.075;
          const legOut = 0.04 + jack * 0.28;
          const qThL = applyWorldDelta('LeftUpLeg', -0.04, 0, legOut, qHips);
          const qThR = applyWorldDelta('RightUpLeg', -0.04, 0, -legOut, qHips);
          applyWorldDelta('LeftLeg', 0.08 + Math.sin(jack * Math.PI) * 0.16, 0, 0, qThL);
          applyWorldDelta('RightLeg', 0.08 + Math.sin(jack * Math.PI) * 0.16, 0, 0, qThR);

          applyWorldDelta('LeftArm', -0.06, 0, -0.32 + jack * 2.48, qSp2);
          applyWorldDelta('RightArm', -0.06, 0, 0.32 - jack * 2.48, qSp2);

          targetCamPos.set(1.68, 1.38, 4.48);
          targetLookAt.set(0, 0.92, 0);
          if (timerRunning) phaseLabel = jack > 0.65 ? 'OVERHEAD CLAP · SPRING LIGHT' : 'LAND SOFTLY ON BALLS OF FEET';
          pressureCue = 'CALVES, QUADS, CORE & DELTS';
        } else if (currentKind === 'russian_twist') {
          floorTargetY = 0.05;
          activeMuscles = ['abs'];
          const twist = timerRunning ? Math.sin(elapsed * 2.4) * 0.58 : 0.0;
          maleScene.rotation.y = Math.PI * 0.16;
          bones.Hips.position.set(0, 0.22, -0.06);
          qHips = applyWorldDelta('Hips', -0.18, 0, 0, null);
          qSp0 = applyWorldDelta('Spine', -0.22, twist * 0.55, 0, qHips);
          qSp1 = applyWorldDelta('Spine1', -0.18, twist * 0.45, 0, qSp0);
          applyWorldDelta('Head', 0.28, -twist * 0.35, 0, qSp1);

          const qThL = applyWorldDelta('LeftUpLeg', -1.72, 0, 0.06, qHips);
          const qThR = applyWorldDelta('RightUpLeg', -1.72, 0, -0.06, qHips);
          applyWorldDelta('LeftLeg', 0.92, 0, 0, qThL);
          applyWorldDelta('RightLeg', 0.92, 0, 0, qThR);

          const qArmL = applyWorldDelta('LeftArm', -0.62, 0.20, -0.28, qSp1);
          const qArmR = applyWorldDelta('RightArm', -0.62, -0.20, 0.28, qSp1);
          applyWorldDelta('LeftForeArm', -1.10, 0, 0, qArmL);
          applyWorldDelta('RightForeArm', -1.10, 0, 0, qArmR);

          targetCamPos.set(2.15, 1.15, 3.08);
          targetLookAt.set(0, 0.38, 0.08);
          if (timerRunning) phaseLabel = Math.abs(twist) > 0.3 ? 'ROTATE OBLIQUES · V-SIT HOLD' : 'CHEST PROUD · CORE BRACED';
          pressureCue = 'OBLIQUES & RECTUS ABDOMINIS';
        } else if (currentKind === 'hamstring_fold') {
          activeMuscles = ['hamstrings', 'lats'];
          const fold = timerRunning ? (0.5 - 0.5 * Math.cos(elapsed * 1.45)) : 0.0;
          qSp0 = applyWorldDelta('Spine', 0.04 + fold * 0.62, 0, 0, qHips);
          qSp1 = applyWorldDelta('Spine1', fold * 0.50, 0, 0, qSp0);
          qSp2 = applyWorldDelta('Spine2', fold * 0.36, 0, 0, qSp1);
          applyWorldDelta('Head', fold * 0.20, 0, 0, qSp2);

          const hipAng = -0.04 - fold * 0.10;
          const kneeAng = 0.08 + fold * 0.12;
          const qThL = applyWorldDelta('LeftUpLeg', hipAng, 0, 0.04, qHips);
          const qThR = applyWorldDelta('RightUpLeg', hipAng, 0, -0.04, qHips);
          applyWorldDelta('LeftLeg', kneeAng, 0, 0, qThL);
          applyWorldDelta('RightLeg', kneeAng, 0, 0, qThR);

          applyWorldDelta('LeftArm', -fold * 0.90, 0, -0.35, qSp2);
          applyWorldDelta('RightArm', -fold * 0.90, 0, 0.35, qSp2);

          if (timerRunning) phaseLabel = fold > 0.6 ? 'DEEP HAMSTRING RELEASE' : 'ARTICULATE UP SLOWLY';
          pressureCue = 'HAMSTRINGS & LUMBAR SPINE';
        } else {
          // Conventional Barbell Deadlift
          activeMuscles = ['hamstrings', 'lats'];
          const hinge = repCycle;
          qSp0 = applyWorldDelta('Spine', hinge * 0.40, 0, 0, qHips);
          qSp1 = applyWorldDelta('Spine1', hinge * 0.30, 0, 0, qSp0);
          qSp2 = applyWorldDelta('Spine2', hinge * 0.22, 0, 0, qSp1);
          applyWorldDelta('Head', -hinge * 0.42, 0, 0, qSp2);

          const hipAng = -0.04 - hinge * 0.36;
          const kneeAng = 0.08 + hinge * 0.32;
          const qThL = applyWorldDelta('LeftUpLeg', hipAng, 0, 0.05, qHips);
          const qThR = applyWorldDelta('RightUpLeg', hipAng, 0, -0.05, qHips);
          const qKnL = applyWorldDelta('LeftLeg', kneeAng, 0, 0, qThL);
          const qKnR = applyWorldDelta('RightLeg', kneeAng, 0, 0, qThR);
          applyWorldDelta('LeftFoot', -(hipAng + kneeAng), 0, 0, qKnL);
          applyWorldDelta('RightFoot', -(hipAng + kneeAng), 0, 0, qKnR);

          applyWorldDelta('LeftArm', -hinge * 0.85, 0, -0.32, qSp2);
          applyWorldDelta('RightArm', -hinge * 0.85, 0, 0.32, qSp2);

          if (timerRunning) phaseLabel = hinge > 0.65 ? 'HINGE HIPS · BARBELL MIDFOOT' : 'DRIVE THROUGH FLOOR';
          pressureCue = 'HAMSTRINGS, GLUTES & ERECTORS';
        }

        // Ground shoes flush on the dark charcoal exercise mat
        maleScene.updateMatrixWorld(true);
        if (needsFloorGround && bones.LeftToeBase && bones.RightToeBase && bones.LeftFoot && bones.RightFoot) {
          const lToe = new THREE.Vector3(); bones.LeftToeBase.getWorldPosition(lToe);
          const rToe = new THREE.Vector3(); bones.RightToeBase.getWorldPosition(rToe);
          const lFoot = new THREE.Vector3(); bones.LeftFoot.getWorldPosition(lFoot);
          const rFoot = new THREE.Vector3(); bones.RightFoot.getWorldPosition(rFoot);
          const lowestY = Math.min(lToe.y, rToe.y, lFoot.y - 0.12, rFoot.y - 0.12);
          maleScene.position.y = (floorTargetY - lowestY) + extraHopY;
          maleScene.updateMatrixWorld(true);
        }

        const glowPulse = timerRunning ? (0.55 + repCycle * 0.68) : (0.38 + 0.14 * Math.sin(idleAnimTime * 2.2));
        const mask = {
          chest: activeMuscles.includes('chest') ? 1 : 0,
          abs: activeMuscles.includes('abs') ? 1 : 0,
          lats: activeMuscles.includes('lats') ? 1 : 0,
          delts: activeMuscles.includes('delts') ? 1 : 0,
          biceps: activeMuscles.includes('biceps') ? 1 : 0,
          triceps: activeMuscles.includes('triceps') ? 1 : 0,
          quads: activeMuscles.includes('quads') ? 1 : 0,
          hamstrings: activeMuscles.includes('hamstrings') ? 1 : 0
        };
        muscleUniforms.uActiveA.value.set(mask.chest, mask.abs, mask.lats, mask.delts);
        muscleUniforms.uActiveB.value.set(mask.biceps, mask.triceps, mask.quads, mask.hamstrings);
        muscleUniforms.uPulse.value = glowPulse;

        const rippleCycle = ((timerRunning ? elapsed : idleAnimTime * 0.45) * 1.18) % 1.0;
        const rippleCycle2 = ((timerRunning ? elapsed : idleAnimTime * 0.45) * 1.18 + 0.5) % 1.0;

        for (let i = 0; i < pressureBeacons.length; i++) {
          const b = pressureBeacons[i];
          const isOn = activeMuscles.includes(b.userData.muscleKey);
          b.visible = isOn;
          if (!isOn) continue;

          positionBeaconOnBone(b, b.userData.muscleKey, b.userData.side);
          b.lookAt(camera.position);
          const { core, ringA, ringB } = b.userData;
          const intensity = timerRunning ? repCycle : 0.25;
          core.scale.setScalar(0.95 + intensity * 0.48);
          core.material.opacity = timerRunning ? (0.82 + intensity * 0.18) : 0.65;

          ringA.scale.setScalar(0.75 + rippleCycle * 1.85);
          ringA.material.opacity = (1.0 - rippleCycle) * (timerRunning ? (0.58 + intensity * 0.40) : 0.35);

          ringB.scale.setScalar(0.75 + rippleCycle2 * 1.85);
          ringB.material.opacity = (1.0 - rippleCycle2) * (timerRunning ? (0.48 + intensity * 0.35) : 0.28);
        }

        if (sharedBarbell && handSocketL && handSocketR) {
          handSocketL.getWorldPosition(handlePosL);
          handSocketR.getWorldPosition(handlePosR);
          sharedBarbell.position.copy(handlePosL).lerp(handlePosR, 0.5);
          const spanDir = handlePosR.clone().sub(handlePosL);
          if (spanDir.lengthSq() > 0.0001) {
            sharedBarbell.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), spanDir.normalize());
          }
        }

        if (cableLine && ropeEndMesh && cableProp && handSocketL && handSocketR) {
          handSocketL.getWorldPosition(handlePosL);
          handSocketR.getWorldPosition(handlePosR);
          const gripMid = handlePosL.clone().lerp(handlePosR, 0.5);
          ropeEndMesh.position.copy(gripMid);

          cableStart.copy(cableProp.anchorLocal).applyMatrix4(cableProp.group.matrixWorld);
          const posArr = cableLine.geometry.attributes.position.array;
          posArr[0] = cableStart.x;
          posArr[1] = cableStart.y;
          posArr[2] = cableStart.z;
          posArr[3] = gripMid.x;
          posArr[4] = gripMid.y;
          posArr[5] = gripMid.z;
          cableLine.geometry.attributes.position.needsUpdate = true;
        }
      } else {
        for (let i = 0; i < pressureBeacons.length; i++) pressureBeacons[i].visible = false;
      }

      if (motes) {
        const mp = motes.geometry.attributes.position;
        for (let i = 0; i < mp.count; i++) {
          let ny = mp.getY(i) + 0.0014;
          if (ny > 1.92) ny = 0.04;
          mp.setY(i, ny);
        }
        mp.needsUpdate = true;
      }

      const rotY = orbit;
      const rx = targetCamPos.x * Math.cos(rotY) - targetCamPos.z * Math.sin(rotY);
      const rz = targetCamPos.x * Math.sin(rotY) + targetCamPos.z * Math.cos(rotY);
      camera.position.set(rx, targetCamPos.y, rz);
      camera.lookAt(targetLookAt);

      const badgeEl = !currentDetailView ? document.getElementById('playerDemoBadge') : null;
      const badgeTextEl = !currentDetailView ? document.getElementById('playerDemoBadgeText') : null;
      const detailCueEl = currentDetailView ? document.getElementById('detailDemoCue') : null;
      const detailCueTextEl = currentDetailView ? document.getElementById('detailDemoCueText') : null;

      if (badgeTextEl && badgeEl) {
        badgeEl.style.display = 'inline-flex';
        if (badgeTextEl.textContent !== phaseLabel) badgeTextEl.textContent = phaseLabel;
      }
      if (detailCueTextEl && detailCueEl) {
        detailCueEl.style.display = 'inline-flex';
        if (detailCueTextEl.textContent !== pressureCue) detailCueTextEl.textContent = pressureCue;
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    const start = (exercise, isDetailView) => {
      configureExercise(exercise, isDetailView);
      if (!running) {
        running = true;
        rafId = requestAnimationFrame(animate);
      }
    };

    const pause = () => {
      running = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      const pBadge = document.getElementById('playerDemoBadge');
      const dCue = document.getElementById('detailDemoCue');
      if (!currentDetailView && pBadge) pBadge.style.display = 'none';
      if (currentDetailView && dCue) dCue.style.display = 'none';
    };

    const ctrl = { start, pause };
    controllers.set(canvas, ctrl);
    return ctrl;
  }

  function startExercise3D(canvas, exercise, isDetailView) {
    if (typeof THREE === 'undefined' || !canvas) return null;
    const ctrl = ensureCanvasController(canvas);
    if (!ctrl) return null;
    ctrl.start(exercise, isDetailView);
    return ctrl;
  }

  window.preloadExercise3D = preloadExercise3D;
  window.startExercise3D = startExercise3D;
  window.stopExercise3D = stopExercise3D;
})();
