/* =====================================================================
   FIVE PUNCH!! — block 3D arena (Three.js r160)
   ---------------------------------------------------------------------
   A voxel / block-built boxing venue: a full blue ring with red and blue
   corner posts, four ropes and a centre logo, a packed stadium of block
   spectators behind it, moving spotlights, a striped referee, and two
   articulated block boxers whose left and right arms are driven
   separately so the L / R punch choice is visible in 3D.

   The game logic stays in the page; this module only reads the current
   match and replay state through window.FPG and draws it.
   ===================================================================== */
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE) { window.FP3D = { ready: false, error: 'three-missing' }; return; }

  var V3 = THREE.Vector3;
  var TAU = Math.PI * 2;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var smooth = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  var easeOut = function (x) { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); };
  var rnd = function (i, s) { var x = Math.sin(i * 127.1 + (s || 1) * 311.7) * 43758.5453; return x - Math.floor(x); };
  var pick = function (arr, i, s) { return arr[i % arr.length]; };

  /* ---------------- materials / geometry ---------------- */
  var MATS = {};
  function mat(color, opts) {
    opts = opts || {};
    var key = color + '|' + (opts.r != null ? opts.r : '') + '|' + (opts.m || '') + '|' + (opts.e || '') + '|' +
      (opts.ei != null ? opts.ei : '') + '|' + (opts.t ? 1 : 0) + '|' + (opts.o != null ? opts.o : '') + '|' + (opts.side || '');
    if (MATS[key]) return MATS[key];
    var m = new THREE.MeshStandardMaterial({
      color: color,
      roughness: opts.r != null ? opts.r : 0.62,
      metalness: opts.m != null ? opts.m : 0.02,
      flatShading: false
    });
    if (opts.e) { m.emissive = new THREE.Color(opts.e); m.emissiveIntensity = opts.ei != null ? opts.ei : 0.6; }
    if (opts.t) { m.transparent = true; m.opacity = opts.o != null ? opts.o : 0.5; }
    if (opts.side) m.side = opts.side;
    if (opts.dw === false) m.depthWrite = false;
    if (opts.map) m.map = opts.map;
    MATS[key] = m;
    return m;
  }
  var GEOS = {};
  function boxGeo(w, h, d) {
    var k = w + ',' + h + ',' + d;
    if (!GEOS[k]) GEOS[k] = new THREE.BoxGeometry(w, h, d);
    return GEOS[k];
  }
  function block(w, h, d, color, opts) {
    opts = opts || {};
    var m = new THREE.Mesh(boxGeo(w, h, d), opts.mat || mat(color, opts));
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.recv === true;
    return m;
  }
  function at(obj, x, y, z) { obj.position.set(x, y, z); return obj; }
  function add(parent, obj) { parent.add(obj); return obj; }

  function canvasTex(w, h, draw, repeat) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  }

  /* ---------------- venue ---------------- */
  var RING = 4.25;               // half-size of the ring (rope line)
  var RING_TOP = 0;              // canvas surface
  var crowdColors = ['#c94a3f', '#3f6fc9', '#3f9c62', '#c9a13f', '#8b5ac9', '#c95f9c', '#42a7ad', '#d2d6e2', '#7a4b32', '#3d4152'];

  function buildRing(scene) {
    var g = new THREE.Group();

    // arena floor around the ring
    var floorTex = canvasTex(512, 512, function (c, w, h) {
      c.fillStyle = '#0a0f1a'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#111a2a'; c.lineWidth = 2;
      for (var i = 0; i <= 8; i++) {
        var p = i * w / 8;
        c.beginPath(); c.moveTo(p, 0); c.lineTo(p, h); c.stroke();
        c.beginPath(); c.moveTo(0, p); c.lineTo(w, p); c.stroke();
      }
    }, [8, 8]);
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), new THREE.MeshStandardMaterial({
      map: floorTex, color: '#26324a', roughness: 0.94, metalness: 0.05
    }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.55; floor.receiveShadow = true;
    g.add(floor);

    // ring platform sides (apron)
    var apronSide = TexSafe('FIVE PUNCH!!', '#0e2a57', '#f3d089');
    function TexSafe(text, bg, fg) {
      return canvasTex(1024, 160, function (c, w, h) {
        var grd = c.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, bg); grd.addColorStop(1, '#08152b');
        c.fillStyle = grd; c.fillRect(0, 0, w, h);
        c.fillStyle = fg; c.font = 'italic 900 84px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(text + '   ' + text, w / 2, h / 2 + 4);
        c.fillStyle = '#ffffff22'; c.fillRect(0, 0, w, 6);
      });
    }
    var apronMat = new THREE.MeshStandardMaterial({ map: apronSide, roughness: 0.8 });
    var aprons = [
      [8.9, 0.62, 0.24, 0, -0.25, RING + 0.12, 0],
      [8.9, 0.62, 0.24, 0, -0.25, -RING - 0.12, Math.PI],
      [0.24, 0.62, 8.9, RING + 0.12, -0.25, 0, Math.PI / 2],
      [0.24, 0.62, 8.9, -RING - 0.12, -0.25, 0, -Math.PI / 2]
    ];
    aprons.forEach(function (a) {
      var m = block(a[0], a[1], a[2], '#0b1f3f');
      m.material = apronMat;
      m.position.set(a[3], a[4], a[5]); m.rotation.y = a[6];
      m.castShadow = false;
      g.add(m);
    });

    // Brushed aluminium entrance arch and floor lighting.
    const gate=new THREE.Group();g.add(gate);gate.position.set(0,0,-8.3);
    for(const side of [-1,1]){
      add(gate,at(block(.36,3.6,.52,'#26364b'),side*1.63,1.28,0));
      add(gate,at(block(.075,3.45,.08,'#8ae7ff',{e:'#38acff',ei:2}),side*1.43,1.28,.27));
      add(gate,at(block(.08,.04,3.7,'#f4b44d',{e:'#ef9331',ei:1.5}),side*1.2,-.49,1.85));
    }
    add(gate,at(block(3.62,.33,.56,'#45516b'),0,3.06,0));
    // the canvas mat with centre logo
    var matTex = canvasTex(1024, 1024, function (c, w, h) {
      var grd = c.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#3a74cf'); grd.addColorStop(0.55, '#2b5db4'); grd.addColorStop(1, '#224b96');
      c.fillStyle = grd; c.fillRect(0, 0, w, h);
      // cloth sheen
      for (var i = 0; i < 160; i++) {
        c.fillStyle = 'rgba(255,255,255,' + (0.008 + rnd(i, 3) * 0.02) + ')';
        c.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 30 + rnd(i, 4) * 160, 2);
      }
      c.strokeStyle = '#eef4ff'; c.lineWidth = 10; c.strokeRect(26, 26, w - 52, h - 52);
      c.strokeStyle = '#9dc0ff'; c.lineWidth = 3; c.strokeRect(44, 44, w - 88, h - 88);
      // corner blocks
      [['#d23b45', 70, 70], ['#2f6fe0', w - 70, 70], ['#d23b45', 70, h - 70], ['#2f6fe0', w - 70, h - 70]].forEach(function (q) {
        c.fillStyle = q[0]; c.fillRect(q[1] - 26, q[2] - 26, 52, 52);
        c.fillStyle = '#ffffff55'; c.fillRect(q[1] - 26, q[2] - 26, 52, 8);
      });
    });
    var matTop = new THREE.Mesh(new THREE.BoxGeometry(RING * 2 + 0.4, 0.34, RING * 2 + 0.4),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.86, metalness: 0.02 }));
    matTop.position.y = -0.17; matTop.receiveShadow = true;
    g.add(matTop);
    // centre logo on its own plane: readable from the front, no UV mirroring
    var logoTex = canvasTex(1024, 1024, function (c, w, h) {
      c.clearRect(0, 0, w, h);
      c.beginPath(); c.arc(w / 2, h / 2, 470, 0, TAU);
      c.fillStyle = 'rgba(10,26,60,.34)'; c.fill();
      c.lineWidth = 26; c.strokeStyle = '#eef4ff'; c.beginPath(); c.arc(w / 2, h / 2, 448, 0, TAU); c.stroke();
      c.lineWidth = 16; c.strokeStyle = '#d23b45'; c.beginPath(); c.arc(w / 2, h / 2, 408, 0, TAU); c.stroke();
      c.lineWidth = 16; c.strokeStyle = '#e8b54a'; c.beginPath(); c.arc(w / 2, h / 2, 380, 0, TAU); c.stroke();
      c.save(); c.translate(w / 2, h / 2);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'italic 900 132px system-ui,sans-serif';
      c.fillStyle = '#0b1c3c'; c.fillText('FIVE PUNCH!!', 8, 18);
      c.fillStyle = '#ffe09a'; c.fillText('FIVE PUNCH!!', 0, 0);
      c.font = '900 76px system-ui,sans-serif'; c.fillStyle = '#eef6ff';
      c.fillText('★ ★ ★ ★ ★', 0, 120);
      c.restore();
    });
    var logo = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3.7), new THREE.MeshBasicMaterial({
      map: logoTex, transparent: true, depthWrite: false
    }));
    logo.rotation.x = -Math.PI / 2; logo.position.set(0, 0.012, 1.6); logo.renderOrder = 1;
    g.add(logo);
    // skirt under the mat
    var skirt = block(RING * 2 + 0.5, 0.5, RING * 2 + 0.5, '#0a1730');
    skirt.position.y = -0.55; skirt.castShadow = false; g.add(skirt);

    // corner posts (red near-left / blue near-right)
    var posts = [
      [-RING, RING, '#d53440'], [RING, RING, '#2f6fe0'],
      [-RING, -RING, '#d53440'], [RING, -RING, '#2f6fe0']
    ];
    posts.forEach(function (p) {
      var post = block(0.2, 1.72, 0.2, '#c9d3e2', { m: 0.25, r: 0.4 });
      post.position.set(p[0], 0.52, p[1]); g.add(post);
      var pad = new THREE.Mesh(new THREE.CapsuleGeometry(.166,1.16,4,12),mat(p[2],{r:.5}));
      pad.position.set(p[0], 0.5, p[1]); g.add(pad);
      var cap = block(0.3, 0.16, 0.3, '#e9eef7', { r: 0.35 });
      cap.position.set(p[0], 1.42, p[1]); g.add(cap);
      var base = block(0.5, 0.12, 0.5, '#cfd8e6', { r: 0.4 });
      base.position.set(p[0], -0.36, p[1]); g.add(base);
    });

    // four ropes on every side (red / white / blue / white)
    var ropeCols = ['#d63541', '#f4f1ea', '#2f6fe0', '#f4f1ea'];
    var heights = [0.36, 0.66, 0.96, 1.26];
    var ropeMat = {};
    ropeCols.forEach(function (c) { ropeMat[c] = mat(c, { r: 0.45, m: 0.08 }); });
    function rope(x1,z1,x2,z2,y,c){
      const path=new THREE.QuadraticBezierCurve3(new V3(x1,y,z1),new V3((x1+x2)/2,y-.09,(z1+z2)/2),new V3(x2,y,z2));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(path,12,.037,8,false),ropeMat[c]));
    }
    for (var r = 0; r < heights.length; r++) {
      var y = heights[r], c = ropeCols[r];
      rope(-RING + 0.1, RING, RING - 0.1, RING, y, c);
      rope(-RING + 0.1, -RING, RING - 0.1, -RING, y, c);
      rope(-RING, -RING + 0.1, -RING, RING - 0.1, y, c);
      rope(RING, -RING + 0.1, RING, RING - 0.1, y, c);
    }

    // steps at the back corners
    [[-3.1, -RING - 0.6], [3.1, -RING - 0.6]].forEach(function (s, i) {
      for (var k = 0; k < 2; k++) {
        var st = block(1.5, 0.22, 0.7, i ? '#25344d' : '#25344d');
        st.position.set(s[0], -0.44 + k * 0.22, s[1] + k * 0.55); g.add(st);
      }
    });

    scene.add(g);
    return g;
  }

  function buildStands(scene) {
    var group = new THREE.Group();
    var standMat = mat('#0d1526', { r: 0.95 });
    var tierMat = mat('#111c31', { r: 0.9 });
    var bodies = [], heads = [], arms = [], colors = [], skins = [];
    var seat = 0;
    var skinTones = ['#f0c9a2', '#dca877', '#b97a4d', '#8d5a36', '#f6d6b6', '#c4915f'];
    var shirtTones = crowdColors;

    function spectator(x, y, z, i, faceYaw) {
      var s = 0.9 + rnd(i, 5) * 0.3;
      var lean = (rnd(i, 6) - 0.5) * 0.16;
      bodies.push({ x: x, y: y + 0.21 * s, z: z, sx: s, sz: s, ry: faceYaw + lean });
      heads.push({ x: x, y: y + 0.55 * s, z: z, sx: s, sz: s, ry: faceYaw + lean });
      if (rnd(i, 7) > 0.62) arms.push({ x: x, y: y + 0.44 * s, z: z, sx: s, sz: s, ry: faceYaw + lean });
      colors.push(pick(shirtTones, Math.floor(rnd(i, 8) * shirtTones.length), i));
      skins.push(pick(skinTones, Math.floor(rnd(i, 9) * skinTones.length), i));
    }

    // back stand: nine rising tiers
    for (var t = 0; t < 10; t++) {
      var y = 0.15 + t * 0.7, z = -8.4 - t * 1.05;
      var plat = block(30, 0.5, 1.1, '#0c1424', { cast: false });
      plat.position.set(0, y - 0.25, z); group.add(plat);
      // rails / edge highlight
      var edge = block(30, 0.06, 0.06, t % 2 ? '#1b2c4a' : '#16243c', { cast: false });
      edge.position.set(0, y, z + 0.55); group.add(edge);
      for (var x = -14.5; x <= 14.5; x += 0.62) {
        if (Math.abs(x) < 0.85) continue;                  // centre aisle
        if (rnd(t * 100 + x * 10, 3) < 0.14) continue;      // empty seats
        spectator(x + (rnd(t * 37 + x * 3, 4) - 0.5) * 0.16, y, z + (rnd(t + x, 2) - 0.5) * 0.34, seat++, Math.PI);
      }
      // aisle light strips
      var lc = t % 2 ? '#ff3344' : '#2f6fe0';
      var strip = block(0.16, 0.1, 1.0, lc, { e: lc, ei: 1.4, cast: false });
      strip.position.set(-0.62, y + 0.02, z); group.add(strip);
      var strip2 = strip.clone(); strip2.position.x = 0.62; group.add(strip2);
    }

    // side stands
    for (var side = -1; side <= 1; side += 2) {
      for (var s = 0; s < 8; s++) {
        var sy = 0.15 + s * 0.7, sx = side * (8.3 + s * 1.05);
        var sp = block(1.1, 0.5, 14, '#0c1424', { cast: false });
        sp.position.set(sx, sy - 0.25, -1.6); group.add(sp);
        for (var zz = -10.2; zz <= 5.2; zz += 0.62) {
          if (rnd(s * 100 + zz * 7, 12) < 0.18) continue;
          spectator(sx + (rnd(s + zz, 13) - 0.5) * 0.3, sy, zz, seat++, side > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
      }
    }

    // instanced crowd (bodies / heads / raised arms)
    function instanced(geo, list, colorList, scaleY) {
      var im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 }), list.length);
      var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new V3();
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        e.set(0, b.ry, 0); q.setFromEuler(e);
        sc.set(b.sx, b.sx * (scaleY || 1), b.sz);
        m4.compose(new V3(b.x, b.y, b.z), q, sc);
        im.setMatrixAt(i, m4);
        if (colorList) im.setColorAt(i, new THREE.Color(colorList[i]));
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = false;
      group.add(im);
      return im;
    }
    instanced(new THREE.SphereGeometry(1,7,4).scale(.17,.225,.135), bodies, colors);
    instanced(new THREE.SphereGeometry(1,7,4).scale(.122,.15,.118), heads, skins);
    instanced(new THREE.CapsuleGeometry(.045,.4,2,6).rotateZ(Math.PI/2), arms, colors.map(function () { return '#e9d7c4'; }));

    // camera flashes in the crowd: each one blinks on its own beat, so the
    // stands twinkle instead of holding a field of white dots (they used to
    // read as falling snow)
    var flashGeo = new THREE.BufferGeometry();
    var FLASH_N = 90;
    var fp = new Float32Array(FLASH_N * 3), fc = new Float32Array(FLASH_N * 3);
    var flashSeedArr = new Float32Array(FLASH_N), flashLife = new Float32Array(FLASH_N);
    function reseedFlash(i) {
      var a = rnd(i * 7 + flashLife[i] * 13, 21), b = rnd(i * 3 + flashLife[i] * 17, 22);
      var sideLane = a > .72;
      fp[i * 3] = sideLane ? (a > .86 ? 9.6 : -9.6) + (b - .5) * .6 : (b - .5) * 26;
      fp[i * 3 + 1] = 0.6 + rnd(i + flashLife[i] * 5, 24) * 7.0;
      fp[i * 3 + 2] = sideLane ? -3 - a * 9 : -8.6 - rnd(i + flashLife[i], 23) * 9.2;
      flashSeedArr[i] = .6 + rnd(i * 11 + flashLife[i] * 3, 25) * 4.2;
    }
    for (var f = 0; f < FLASH_N; f++) {
      flashLife[f] = rnd(f, 26); reseedFlash(f);
      fc[f * 3] = fc[f * 3 + 1] = fc[f * 3 + 2] = 0;
    }
    flashGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    flashGeo.setAttribute('color', new THREE.BufferAttribute(fc, 3));
    var flashTex = canvasTex(64, 64, function (c, w, h) {
      var gd = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gd.addColorStop(0, '#ffffff'); gd.addColorStop(0.3, '#ffffffbb'); gd.addColorStop(1, '#ffffff00');
      c.fillStyle = gd; c.fillRect(0, 0, w, h);
    });
    var flashes = new THREE.Points(flashGeo, new THREE.PointsMaterial({
      map: flashTex, size: 0.34, transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
    }));
    group.add(flashes);
    group.userData.flashes = flashes;
    group.userData.flashState = { pos: fp, col: fc, seed: flashSeedArr, life: flashLife, n: FLASH_N, reseed: reseedFlash };

    // back wall with the venue name
    var wallTex = canvasTex(1024, 512, function (c, w, h) {
      var gd = c.createLinearGradient(0, 0, 0, h);
      gd.addColorStop(0, '#070b16'); gd.addColorStop(0.5, '#0b1428'); gd.addColorStop(1, '#050810');
      c.fillStyle = gd; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#1b2b4a'; c.lineWidth = 4; c.strokeRect(20, 20, w - 40, h - 40);
      c.fillStyle = '#ffe6a6'; c.font = 'italic 900 72px system-ui,sans-serif'; c.textAlign = 'center';
      c.fillText('FIVE PUNCH!!', w / 2, 250);
      c.fillStyle = '#5f7fb4'; c.font = '800 30px system-ui,sans-serif';
      c.fillText('A R E N A', w / 2, 300);
    });
    var wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 1 }));
    wall.position.set(0, 5.0, -20.5); group.add(wall);

    group.userData.screen=wallTex;
    scene.add(group);
    return group;
  }

  function buildLights(scene) {
    var group = new THREE.Group();
    var hemi = new THREE.HemisphereLight(0xbfd6ff, 0x1a2135, 1.05);
    scene.add(hemi);
    scene.add(new THREE.AmbientLight(0x4d5f82, 0.55));

    var key = new THREE.DirectionalLight(0xfff1d6, 2.5);
    key.position.set(4, 12, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -8; key.shadow.camera.right = 8;
    key.shadow.camera.top = 9; key.shadow.camera.bottom = -4;
    key.shadow.camera.near = 1; key.shadow.camera.far = 30;
    key.shadow.bias = -0.0012;
    scene.add(key);

    var rimB = new THREE.DirectionalLight(0x3f7bff, 1.2); rimB.position.set(-6, 6, -6); scene.add(rimB);
    var rimR = new THREE.DirectionalLight(0xff5a49, 0.7); rimR.position.set(7, 5, -5); scene.add(rimR);

    // truss
    var trussMat = mat('#2b3444', { m: 0.4, r: 0.5 });
    for (var b = 0; b < 2; b++) {
      var beam = new THREE.Mesh(new THREE.BoxGeometry(26, 0.22, 0.22), trussMat);
      beam.position.set(0, 8.6, -4.4 - b * 2.4); group.add(beam);
      var beam2 = beam.clone(); beam2.position.y = 8.95; group.add(beam2);
    }
    for (var v = -6; v <= 6; v++) {
      var x = v * 2;
      var lamp = block(0.34, 0.26, 0.34, '#20262f', { m: 0.5, r: 0.4 });
      lamp.position.set(x, 8.78, -5.6); group.add(lamp);
      var lens = new THREE.Mesh(new THREE.CircleGeometry(0.15, 10), mat('#fff6dd', { e: '#fff2c8', ei: 3 }));
      lens.position.set(x, 8.64, -5.43); lens.rotation.x = Math.PI / 2; group.add(lens);
      // volumetric beam
      var cone = new THREE.Mesh(new THREE.ConeGeometry(1.9 + (v % 2) * 0.5, 9.2, 14, 1, true), new THREE.MeshBasicMaterial({
        color: v % 3 === 0 ? '#ffd9a0' : '#a8ccff', transparent: true, opacity: 0.055,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      }));
      cone.position.set(x * 1.02, 4.2, -4.4 + (v % 2) * 0.6);
      cone.rotation.x = 0.12; cone.rotation.z = -x * 0.008;
      group.add(cone);
      cone.userData.beam = true;
    }
    scene.add(group);
    return group;
  }

  /* ---------------- referee ---------------- */
  // Pack rigid pieces attached to the same joint into one draw call. Every
  // joint still moves independently. Cache by appearance for rematches.
  const rigBuffers=new Map();
  const rigSurface=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.56,metalness:.025});
  function batchRig(root,key){
    const joints=[];
    root.traverse(o=>{if(o.isGroup)joints.push(o)});
    joints.forEach((joint,index)=>{
      const parts=joint.children.filter(o=>o.isMesh);
      if(!parts.length)return;
      const cacheKey=key+'-'+index;
      let mesh=rigBuffers.get(cacheKey);
      if(!mesh){
        const points=[],normals=[],colors=[],indices=[];
        for(const part of parts){
          if(!part.visible)continue;
          part.updateMatrix();
          const pos=part.geometry.attributes.position,nor=part.geometry.attributes.normal;
          const nm=new THREE.Matrix3().getNormalMatrix(part.matrix);
          const v=new V3(),offset=points.length/3;
          for(let i=0;i<pos.count;i++){
            v.fromBufferAttribute(pos,i).applyMatrix4(part.matrix);points.push(v.x,v.y,v.z);
            v.fromBufferAttribute(nor,i).applyNormalMatrix(nm);normals.push(v.x,v.y,v.z);
            const c=part.material.color;colors.push(c.r,c.g,c.b);
          }
          const order=part.geometry.index;
          for(let i=0;i<(order?order.count:pos.count);i++)indices.push(offset+(order?order.getX(i):i));
        }
        mesh=new THREE.BufferGeometry();
        for(const [name,values] of [['position',points],['normal',normals],['color',colors]])mesh.setAttribute(name,new THREE.Float32BufferAttribute(values,3));
        mesh.setIndex(indices);rigBuffers.set(cacheKey,mesh);
      }
      for(const part of parts)joint.remove(part);
      const display=new THREE.Mesh(mesh,rigSurface);display.castShadow=true;joint.add(display);
    });
    return root;
  }

  function buildReferee(scene) {
    const official=buildFighter('gold','#e1ac85',true), u=official.userData;
    const uniform=mat('#ebf2f5'), pants=mat('#202b36');
    official.traverse(o=>{
      if(!o.isMesh)return;
      if(['Pectoral','Rib cage','Upper arm','Deltoid','Abdominal muscle','Abdominal wall'].includes(o.name))o.material=uniform;
      if(['Quadriceps','Calf','Satin trunks','Shorts leg','Laced shoe','Waistband'].includes(o.name))o.material=pants;
      if(['Leather cuff','Tied hair','Lacing'].includes(o.name))o.visible=false;
    });
    for(const arm of Object.values(u.arms)){
      arm.glove.scale.setScalar(.65);arm.mark.visible=false;
      arm.sh=arm.shoulder;arm.el=arm.elbow;
    }
    for(const side of [-1,1])form(u.chest,'Bow tie','#192536',side*.035,.205,.161,.041,.026,.013,side*.25);
    official.position.set(0,0,-.32);official.scale.setScalar(.92);batchRig(official,'official');scene.add(official);return official;
  }

  /* ---------------- fighters ---------------- */
  var SPECS = {
    red: {
      skin: '#e0a070', hair: '#231a14', trunks: '#d92f3a', trim: '#ffffff', boot: '#cf2b35',
      accent: '#ff5b3a', headband: '#e02b36', style: 'spiky', scale: 1.0, offense: 1.0
    },
    speed: {
      skin: '#f2c093', hair: '#1f63c9', trunks: '#2457c9', trim: '#ffe14d', boot: '#2b60d8',
      accent: '#5fd0ff', headband: '#ffd94a', style: 'flat', scale: 0.98
    },
    power: {
      skin: '#a86b45', hair: '#141414', trunks: '#1f9c55', trim: '#ffffff', boot: '#1a8a4b',
      accent: '#37d07a', headband: '#ffffff', style: 'buzz', scale: 1.1
    },
    gold: {
      skin: '#dca676', hair: '#1b1712', trunks: '#e2a92b', trim: '#241808', boot: '#d9a227',
      accent: '#ffd24a', headband: '#ffd24a', style: 'pony', scale: 1.02
    }
  };

  function faceTexture(spec, id) {
    return canvasTex(256, 256, function (c, w, h) {
      c.fillStyle = spec.skin; c.fillRect(0, 0, w, h);
      // subtle cheek shading
      var gd = c.createLinearGradient(0, 0, 0, h); gd.addColorStop(0, 'rgba(255,255,255,.10)'); gd.addColorStop(1, 'rgba(0,0,0,.10)');
      c.fillStyle = gd; c.fillRect(0, 0, w, h);
      var eyeY = 112, ex = 66;
      // brows
      c.strokeStyle = id === 'power' ? '#241812' : '#2a1d16'; c.lineWidth = 13; c.lineCap = 'round';
      c.beginPath();
      if (id === 'power') {
        c.moveTo(96 - ex, eyeY - 42); c.lineTo(96 - ex + 46, eyeY - 26);
        c.moveTo(160 + ex - 46, eyeY - 26); c.lineTo(160 + ex, eyeY - 42);
      } else {
        c.moveTo(96 - ex, eyeY - 30); c.lineTo(96 - ex + 44, eyeY - 36);
        c.moveTo(160 + ex - 44, eyeY - 36); c.lineTo(160 + ex, eyeY - 30);
      }
      c.stroke();
      // eyes
      [-1, 1].forEach(function (s) {
        var x = 128 + s * 34;
        c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(x, eyeY, 20, 14, 0, 0, TAU); c.fill();
        c.fillStyle = id === 'gold' ? '#7a5b1f' : '#241d18'; c.beginPath(); c.arc(x + s * 2, eyeY + 1, 8, 0, TAU); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x + s * 2 + 3, eyeY - 3, 2.6, 0, TAU); c.fill();
      });
      // nose + mouth
      c.strokeStyle = 'rgba(80,40,20,.55)'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(128, eyeY + 12); c.lineTo(122, eyeY + 40); c.lineTo(134, eyeY + 42); c.stroke();
      c.lineWidth = 8; c.strokeStyle = '#5a2a22';
      c.beginPath();
      if (id === 'power') { c.moveTo(100, 196); c.lineTo(156, 196); }
      else if (id === 'gold') { c.moveTo(102, 192); c.quadraticCurveTo(128, 205, 154, 188); }
      else { c.moveTo(104, 194); c.quadraticCurveTo(128, 206, 152, 194); }
      c.stroke();
      // jaw shadow
      c.fillStyle = 'rgba(0,0,0,.06)'; c.fillRect(0, 214, w, 42);
    });
  }

  function markerSprite(text, color) {
    var tex = canvasTex(128, 128, function (c, w, h) {
      c.fillStyle = color; c.beginPath();
      var r = 26; c.moveTo(r, 4); c.lineTo(w - r, 4); c.quadraticCurveTo(w - 4, 4, w - 4, r);
      c.lineTo(w - 4, h - r); c.quadraticCurveTo(w - 4, h - 4, w - r, h - 4);
      c.lineTo(r, h - 4); c.quadraticCurveTo(4, h - 4, 4, h - r); c.lineTo(4, r); c.quadraticCurveTo(4, 4, r, 4);
      c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.stroke();
      c.fillStyle = '#ffffff'; c.font = '900 76px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, w / 2, h / 2 + 4);
    });
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    sp.scale.set(0.2, 0.2, 1);
    sp.visible = false;
    sp.renderOrder = 20;
    sp.userData = { letter: text, color: color };
    return sp;
  }

  // Cross sections are specified at anatomical landmarks (height, half width,
  // depth, forward offset). Adjacent rings share vertices for smooth normals.
  function sculpt(parent, name, rows, color, x=0, y=0, z=0) {
    const positions=[], faces=[], sides=24;
    for (const [height,width,depth,offset=0] of rows) {
      for(let i=0;i<sides;i++) {
        const a=i*2*Math.PI/sides;
        positions.push(width*Math.cos(a),height,offset+depth*Math.sin(a));
      }
    }
    for(let j=1;j<rows.length;j++) for(let i=0;i<sides;i++){
      const a=(j-1)*sides+i,b=(j-1)*sides+(i+1)%sides;
      faces.push(a,a+sides,b,b,a+sides,b+sides);
    }
    for(let i=1;i<sides-1;i++){
      const top=(rows.length-1)*sides;
      faces.push(0,i,i+1,top,top+i+1,top+i);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(faces);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,mat(color)); mesh.name=name;
    parent.add(at(mesh,x,y,z));return mesh;
  }
  const detailGeo=new THREE.SphereGeometry(1,16,12);
  function form(parent,name,color,x,y,z,w,h,d,tilt=0) {
    const mesh=new THREE.Mesh(detailGeo,mat(color)); mesh.name=name;
    mesh.scale.set(w,h,d);mesh.rotation.z=tilt;
    parent.add(at(mesh,x,y,z));return mesh;
  }
  function joint(parent,name,x,y,z){
    const g=new THREE.Group();g.name=name;parent.add(at(g,x,y,z));return g;
  }
  function buildFighter(id,gloveHex,editable=false){
    const spec=SPECS[id]||SPECS.red, skin=spec.skin;
    const bulk={red:1,speed:.86,power:1.18,gold:.96}[id]||1;
    const root=new THREE.Group();root.name=id;root.scale.setScalar(spec.scale);
    const fall=joint(root,'Motion',0,0,0), hips=joint(fall,'Pelvis',0,.92,0);
    const spine=joint(hips,'Spine',0,.17,0),chest=joint(spine,'Thorax',0,.27,0);
    sculpt(spine,'Abdominal wall',[[-.21,.24,.16],[0,.23,.16],[.14,.255,.175],[.30,.31,.19],[.39,.32,.17]],skin).scale.x=bulk;
    sculpt(chest,'Rib cage',[[-.19,.26,.17],[-.09,.31,.185],[.03,.365,.205],[.14,.39,.20],[.22,.34,.16],[.29,.17,.12]],skin).scale.x=bulk;
    for(const s of [-1,1]){
      form(chest,'Pectoral',skin,s*.165*bulk,.095,.146,.19*bulk,.107,.075,s*.12);
      for(let j=0;j<3;j++)form(spine,'Abdominal muscle',skin,s*.077,.018+j*.075,.145+j*.012,.087,.047,.035);
    }
    sculpt(hips,'Satin trunks',[[-.15,.32,.205],[-.08,.325,.215],[.08,.288,.206],[.14,.255,.184]],spec.trunks);
    sculpt(hips,'Waistband',[[.085,.292,.212],[.15,.262,.189]],spec.trim);
    const neck=joint(chest,'Neck',0,.245,0);
    sculpt(neck,'Neck muscles',[[0,.14,.12],[.10,.113,.109],[.19,.124,.118]],skin);
    const head=joint(neck,'Head',0,.26,0);
    sculpt(head,'Jaw cheeks and skull',[[-.17,.064,.09,.03],[-.14,.116,.117,.025],[-.09,.148,.14],[-.014,.166,.151],[.065,.169,.151],[.15,.151,.133],[.20,.092,.093],[.214,.016,.025]],skin).scale.x=bulk*.2+.8;
    const eyes=joint(head,'Eyelids',0,.028,0);
    for(const s of [-1,1]){
      form(head,'Ear',skin,s*.163,-.003,-.015,.033,.057,.025);
      form(eyes,'Eye','#f7e6d7',s*.069,0,.136,.045,.017,.014,-s*.13);
      form(eyes,'Iris',spec.hair,s*.066,-.002,.149,.013,.014,.006);
      form(head,'Brow',spec.hair,s*.069,.055,.14,.054,.012,.012,s*.19);
    }
    form(head,'Nose',skin,0,-.004,.151,.028,.058,.036);
    form(head,'Lower lip','#ad7063',0,-.084,.14,.049,.009,.012);
    sculpt(head,'Hairline',[[.074,.167,.151],[.12,.174,.159],[.177,.153,.148],[.214,.109,.113],[.231,.024,.036]],spec.hair);
    if(id==='red'||id==='speed')for(let i=0;i<7;i++)form(head,'Swept lock',spec.hair,(i-3)*.038,.185,.056,.042,id==='red'?.088:.06,.087,-.32+i*.055);
    if(id==='gold')form(head,'Tied hair',spec.hair,0,.007,-.157,.078,.155,.07,-.23);
    if(id==='power')sculpt(head,'Beard',[[-.176,.061,.09,.03],[-.146,.121,.129,.02],[-.099,.151,.145]],spec.hair);
    const arms={},legs={};
    /* The model faces +z, so its own LEFT is local +x and its own RIGHT is
       local -x (mirror-image, as seen from the camera in front). Getting this
       backwards makes L throw the right hand on both sides of the ring, which
       is what the "L / R reversed" report was. */
    for(const s of [-1,1]){
      const side=s>0?'L':'R';
      const shoulder=joint(chest,side+' Shoulder',s*.365*bulk,.166,0);
      form(shoulder,'Deltoid',skin,0,-.027,0,.135*bulk,.139,.14);
      sculpt(shoulder,'Upper arm',[[-.455,.075,.073],[-.38,.081,.083],[-.27,.111,.118,.015],[-.17,.123,.126,.018],[-.07,.102,.105],[0,.079,.086]],skin).scale.x=bulk;
      const elbow=joint(shoulder,side+' Elbow',0,-.44,0);
      sculpt(elbow,'Forearm',[[-.366,.062,.065],[-.29,.071,.074],[-.155,.10,.10],[-.08,.102,.10],[.028,.072,.076]],skin);
      const glove=joint(elbow,side+' Wrist',0,-.47,0);
      sculpt(glove,'Leather cuff',[[.046,.106,.10],[.136,.104,.092],[.169,.09,.083]],spec.trim);
      form(glove,'Knuckle padding',gloveHex,0,-.022,.019,.143,.16,.154);
      form(glove,'Glove thumb',gloveHex,-s*.10,.008,.086,.067,.102,.069,-s*.31);
      const mark=markerSprite(side,side==='L'?'#247fe5':'#d24b44');glove.add(at(mark,0,.235,.04));
      arms[side]={shoulder,elbow,glove,mark,side:s,upper:.44,fore:.47};
      const hip=joint(fall,side+' Hip',s*.161,.9,0);
      sculpt(hip,'Quadriceps',[[-.445,.077,.085],[-.34,.101,.111],[-.21,.129,.143],[-.07,.139,.152],[.03,.123,.124]],skin);
      sculpt(hip,'Shorts leg',[[-.225,.144,.158],[-.175,.151,.165],[.025,.15,.16]],spec.trunks);
      const knee=joint(hip,side+' Knee',0,-.42,0);
      sculpt(knee,'Calf',[[-.34,.062,.07],[-.22,.082,.085,-.014],[-.13,.10,.104,-.019],[.025,.075,.084]],skin);
      const ankle=joint(knee,side+' Ankle',0,-.33,0);
      sculpt(ankle,'Laced shoe',[[-.135,.101,.167,.059],[-.111,.107,.173,.064],[-.065,.103,.159,.052],[.004,.087,.11,.008],[.111,.079,.083]],spec.boot);
      sculpt(ankle,'Rubber sole',[[-.145,.101,.169,.059],[-.12,.107,.176,.062]],spec.trim);
      for(let i=0;i<3;i++)form(ankle,'Lacing',spec.trim,0,-.033+i*.034,.116-i*.009,.059,.007,.011);
      legs[side]={hip,knee,ankle,side:s};
    }
    // shoulder pads ride on the clavicle group so a shrug lifts them naturally
    arms.L.shrug=joint(chest,'L Clavicle',0,0,0);
    arms.R.shrug=joint(chest,'R Clavicle',0,0,0);
    arms.L.shrug.add(arms.L.shoulder); arms.L.shoulder.position.set(.365*bulk,.166,0);
    arms.R.shrug.add(arms.R.shoulder); arms.R.shoulder.position.set(-.365*bulk,.166,0);
    arms.L.shrugBase=arms.L.shrug.position.clone();
    arms.R.shrugBase=arms.R.shrug.position.clone();
    root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    root.userData={eyes,spec,hips,spine,chest,neck,fall,head,arms,legs,id,gloveHex};return editable?root:batchRig(root,id+gloveHex);
  }
  /* ---------------- poses ---------------- */
  var REST = new V3(0, -1, 0), TMPDIR = new V3();
  function deg(d) { return d * Math.PI / 180; }
  var lerp = function (a, b, k) { return a + (b - a) * k; };
  var easeIn3 = function (x) { x = clamp(x, 0, 1); return x * x * x; };
  var easeOut3 = function (x) { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 2.4); };
  var easeInOut3 = function (x) { x = clamp(x, 0, 1); return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
  var easeBack = function (x, s) { x = clamp(x, 0, 1); s = s == null ? 1.2 : s; return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };

  /* Arm poses are directions, not Euler angles: elev = degrees above the
     horizontal, azim = degrees from straight ahead toward the fighter's own
     left, bend = elbow fold, roll = forearm twist, snap = wrist tilt.
     Everything is mirrored by the hand's `side` sign, so the same table drives
     an orthodox jab on either side of the ring. */
  var GUARD = {
    L: { elev: -47, azim: 11, bend: -152, roll: 0, snap: 0, cock: 0 },
    R: { elev: -47, azim: -11, bend: -152, roll: 0, snap: 0, cock: 0 }
  };
  function armPose(a, d) {
    var e = deg(d.elev || 0), z = deg(d.azim || 0);
    TMPDIR.set(Math.sin(z) * Math.cos(e), Math.sin(e), Math.cos(z) * Math.cos(e));
    a.shoulder.quaternion.setFromUnitVectors(REST, TMPDIR.normalize());
    a.elbow.rotation.set(deg(d.bend || 0), 0, 0);
    a.glove.rotation.set(deg(d.cock || 0), deg(d.roll || 0), deg(d.snap || 0));
  }
  function mixArm(base, over, k) {
    return {
      elev: lerp(base.elev || 0, over.elev || 0, k),
      azim: lerp(base.azim || 0, over.azim || 0, k),
      bend: lerp(base.bend || 0, over.bend || 0, k),
      roll: lerp(base.roll || 0, over.roll || 0, k),
      snap: lerp(base.snap || 0, over.snap || 0, k),
      cock: lerp(base.cock || 0, over.cock || 0, k)
    };
  }
  function A(elev, azim, bend, roll, snap, cock) {
    return { elev: elev, azim: azim, bend: bend, roll: roll || 0, snap: snap || 0, cock: cock || 0 };
  }

  /* Punch shape: five key poses per punch (guard → coil → drive → hit →
     follow) plus the body channels that drive them. The body leads and the
     arm trails (see ARM_LAG), which is what makes the strike read as a whip
     instead of a sliding limb. */
  var ARM_LAG = 0.045;
  function punchShape(id, side, idx) {
    var sg = side === 'L' ? 1 : -1;          // +1: the hand on the fighter's left
    var coil, drive, hit, follow, body, special = idx === 4;
    if (idx === 0) {                          // jab — fastest, lead hand
      coil = A(-74, 30 * sg, -158, 0, 0);
      drive = A(-14, 14 * sg, -84, 0, 0);
      hit = A(11, 5 * sg, -7, 0, 0);
      follow = A(9, 4 * sg, -5, 0, 0);
      body = { hip: .10 * -sg, spine: .07 * -sg, chest: .10 * -sg, lean: .05, dip: .035, step: .30, sway: .02 * sg, head: -.03, headYaw: .02 * -sg };
    } else if (idx === 1) {                   // straight — driving cross
      coil = A(-64, 34 * sg, -162, 0, 0);
      drive = A(-12, 10 * sg, -80, 0, 0);
      hit = A(16, -1 * sg, -6, 0, 0);
      follow = A(16, -3 * sg, -4, 0, 0);
      body = { hip: .34 * -sg, spine: .26 * -sg, chest: .34 * -sg, lean: .13, dip: .05, step: .34, sway: .03 * sg, head: -.05, headYaw: .05 * -sg };
    } else if (idx === 2) {                   // hook — horizontal arc
      coil = A(-40, 44 * sg, -120, 0, 0);
      drive = A(-14, 34 * sg, -78, -14 * sg, 0);
      hit = A(2, -14 * sg, -72, -30 * sg, 10 * sg);
      follow = A(0, -30 * sg, -78, -34 * sg, 12 * sg);
      body = { hip: .40 * -sg, spine: .30 * -sg, chest: .38 * -sg, lean: .06, dip: .04, step: .28, sway: .03 * sg, head: -.04, headYaw: .06 * -sg };
    } else if (idx === 3) {                   // uppercut — dig from below
      coil = A(-88, 26 * sg, -150, 0, 0);
      drive = A(-58, 14 * sg, -108, 0, 0);
      hit = A(8, 8 * sg, -76, 0, 0);
      follow = A(22, 6 * sg, -66, 0, 0);
      body = { hip: .22 * -sg, spine: .18 * -sg, chest: .24 * -sg, lean: -.02, dip: .03, rise: .05, step: .24, sway: .02 * sg, head: .04, headYaw: .03 * -sg };
    } else if (id === 'red') {                // RISING UPPER
      coil = A(-92, 24 * sg, -152, 0, 0);
      drive = A(-40, 12 * sg, -96, 0, 0);
      hit = A(24, 6 * sg, -52, 0, 0);
      follow = A(32, 4 * sg, -44, 0, 0);
      body = { hip: .30 * -sg, spine: .24 * -sg, chest: .32 * -sg, lean: -.14, dip: .02, rise: .16, step: .26, sway: .02 * sg, head: .10, headYaw: 0 };
    } else if (id === 'speed') {              // SONIC FLASH RUSH
      coil = A(-70, 30 * sg, -156, 0, 0);
      drive = A(-30, 12 * sg, -92, 0, 0);
      hit = A(10, 2 * sg, -12, 0, 0);
      follow = A(10, 0, -10, 0, 0);
      body = { hip: .34 * -sg, spine: .26 * -sg, chest: .34 * -sg, lean: .11, dip: .05, step: .32, sway: .03 * sg, head: -.05, headYaw: .04 * -sg };
    } else if (id === 'power') {              // METEOR SMASH
      coil = A(-86, 40 * sg, -140, 0, 0);
      drive = A(-30, 26 * sg, -96, 0, 0);
      hit = A(2, -8 * sg, -26, -12 * sg, 0);
      follow = A(-4, -18 * sg, -34, -16 * sg, 4 * sg);
      body = { hip: .44 * -sg, spine: .34 * -sg, chest: .42 * -sg, lean: .22, dip: .07, step: .30, sway: .04 * sg, head: .02, headYaw: .05 * -sg };
    } else {                                  // GOLDEN CROSS
      coil = A(-54, 46 * sg, -150, 0, 0);
      drive = A(-20, 22 * sg, -76, 0, 0);
      hit = A(14, -12 * sg, -10, -20 * sg, 0);
      follow = A(12, -26 * sg, -18, -26 * sg, 6 * sg);
      body = { hip: .58 * -sg, spine: .44 * -sg, chest: .52 * -sg, lean: .16, dip: .05, step: .34, sway: .04 * sg, head: -.06, headYaw: .08 * -sg };
    }
    return { coil: coil, drive: drive, hit: hit, follow: follow, body: body, lead: side === 'L', special: special };
  }

  /* Sample the arm at phase p for a punch shape (0 = guard, .34 ≈ contact). */
  function punchArm(k, p) {
    if (p < .12) return mixArm(GUARD[k.side], k.coil, easeOut3(p / .12));
    if (p < .27) return mixArm(k.coil, k.drive, easeIn3((p - .12) / .15));
    if (p < .34) return mixArm(k.drive, k.hit, easeOut3((p - .27) / .07));
    if (p < .48) return mixArm(k.hit, k.follow, easeOut3((p - .34) / .14));
    if (p < .82) return mixArm(k.follow, GUARD[k.side], easeInOut3((p - .48) / .34));
    return Object.assign({}, GUARD[k.side]);
  }
  function punchBody(k, p) {
    var b = k.body, o = { hip: 0, spine: 0, chest: 0, lean: 0, dip: 0, rise: 0, step: 0, sway: 0, head: 0, headYaw: 0 };
    var w = p < .12 ? -0.35 * easeOut3(p / .12)             // small counter-rotation in the coil
      : p < .27 ? lerp(-0.35, 0.30, easeIn3((p - .12) / .15))
      : p < .34 ? lerp(0.30, 1.0, easeOut3((p - .27) / .07))
      : p < .48 ? lerp(1.0, 1.12, easeOut3((p - .34) / .14))
      : p < .82 ? lerp(1.12, 0, easeInOut3((p - .48) / .34))
      : 0;
    for (var key in o) o[key] = (b[key] || 0) * w;
    return o;
  }
  /* Kept for the test hook: the hit pose of a punch. */
  function punchTarget(id, side, idx) {
    var k = punchShape(id, side, idx); k.side = side;
    return { arm: k.hit, twist: k.body.chest, lean: k.body.lean, rise: k.body.rise || 0, step: k.body.step };
  }

  function stanceLegs(f) {
    var L = f.userData.legs;
    L.L.hip.rotation.x = -0.16;
    L.R.hip.rotation.x = 0.16;
    L.L.knee.rotation.x = 0.12;
    L.R.knee.rotation.x = 0.1;
    L.L.hip.rotation.z = 0.06;
    L.R.hip.rotation.z = -0.06;
  }

  function applyPose(f, p) {
    var u = f.userData;
    u.fall.position.set(p.x || 0, p.y || 0, p.z || 0);
    u.fall.rotation.set(p.tilt || 0, p.yaw || 0, p.roll || 0);
    u.hips.position.set(p.sway || 0, 0.90 + (p.bob || 0) - (p.dip || 0), p.hipZ || 0);
    u.hips.rotation.set(p.lean || 0, p.hipTwist || 0, p.hipRoll || 0);
    u.spine.rotation.y = p.spineTwist || 0;
    u.spine.rotation.x = (p.lean || 0) * .35;
    u.chest.rotation.y = p.chestTwist || 0;
    u.chest.rotation.x = (p.lean || 0) * .3;
    var br = p.breath || 0;
    u.chest.scale.set(1 + br * .012, 1 + br * .008, 1 + br * .014);
    u.neck.rotation.x = p.neckPitch || 0;
    // keep the eyes on the opponent: the head takes back most of the body twist
    u.head.rotation.set(p.headPitch || 0, (p.headYaw || 0) - ((p.hipTwist || 0) + (p.spineTwist || 0) + (p.chestTwist || 0)) * 0.78, p.headRoll || 0);
    var blink = .14 + .86 * clamp(Math.abs(((performance.now() / 1000 + (u.id === 'red' ? 0 : 1.1)) % 3.9) - .12) / .085, 0, 1);
    u.eyes.scale.y = blink * (1 - .55 * clamp(p.squint || 0, 0, 1));
    armPose(u.arms.L, p.L || GUARD.L);
    armPose(u.arms.R, p.R || GUARD.R);
    u.arms.L.shrug.position.y = u.arms.L.shrugBase.y + (p.shrugL || 0) * .035;
    u.arms.R.shrug.position.y = u.arms.R.shrugBase.y + (p.shrugR || 0) * .035;
    stanceLegs(f);
    u.legs.L.hip.rotation.x += p.legL || 0;
    u.legs.R.hip.rotation.x += p.legR || 0;
    u.legs.L.knee.rotation.x += p.kneeL || 0;
    u.legs.R.knee.rotation.x += p.kneeR || 0;
    u.legs.L.ankle.rotation.x = p.heelL || 0;
    u.legs.R.ankle.rotation.x = p.heelR || 0;
    u.legs.R.hip.rotation.y = p.pivot || 0;
  }

  /* ---------------- effects ---------------- */
  function makeGlowTex() {
    return canvasTex(128, 128, function (c, w, h) {
      var gd = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gd.addColorStop(0, '#ffffff'); gd.addColorStop(0.25, '#ffffffdd'); gd.addColorStop(0.55, '#ffffff55'); gd.addColorStop(1, '#ffffff00');
      c.fillStyle = gd; c.fillRect(0, 0, w, h);
    });
  }
  function makeStarTex() {
    return canvasTex(128, 128, function (c, w, h) {
      c.translate(w / 2, h / 2);
      c.fillStyle = '#ffffff';
      for (var i = 0; i < 8; i++) {
        c.rotate(TAU / 8);
        c.beginPath(); c.moveTo(0, -6); c.lineTo(6, 0); c.lineTo(0, 64); c.lineTo(-6, 0); c.closePath(); c.fill();
      }
      var gd = c.createRadialGradient(0, 0, 0, 0, 0, 26);
      gd.addColorStop(0, '#ffffff'); gd.addColorStop(1, '#ffffff00');
      c.fillStyle = gd; c.beginPath(); c.arc(0, 0, 26, 0, TAU); c.fill();
    });
  }

  function Fx(scene) {
    this.scene = scene;
    this.pool = [];
    this.glow = makeGlowTex();
    this.star = makeStarTex();
    for (var i = 0; i < 80; i++) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: i % 3 === 0 ? this.star : this.glow, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0
      }));
      sp.visible = false; sp.userData = { life: 0 };
      scene.add(sp); this.pool.push(sp);
    }
    this.rings = [];
    for (var j = 0; j < 10; j++) {
      var ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.75, 28), new THREE.MeshBasicMaterial({
        color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      ring.visible = false; scene.add(ring); this.rings.push(ring);
    }
  }
  Fx.prototype.spawn = function (x, y, z, color, size, life, star, vel) {
    var sp = this.pool.find(function (s) { return !s.visible; });
    if (!sp) return null;
    sp.visible = true;
    sp.position.set(x, y, z);
    sp.material.color.set(color);
    sp.material.map = star ? this.star : this.glow;
    sp.material.opacity = 1;
    sp.material.needsUpdate = true;
    sp.scale.set(size, size, 1);
    sp.userData = { life: life, max: life, size: size, vx: (vel && vel.x) || 0, vy: (vel && vel.y) || 0, vz: (vel && vel.z) || 0, grow: 0 };
    return sp;
  };
  Fx.prototype.burst = function (x, y, z, color, n, power, star) {
    for (var i = 0; i < n; i++) {
      var a = rnd(i, 31) * TAU, e = (rnd(i, 32) - 0.35) * 1.4;
      var sp = this.spawn(x, y, z, color, 0.12 + rnd(i, 33) * 0.16, 0.35 + rnd(i, 34) * 0.4, star && i % 2 === 0, {
        x: Math.cos(a) * power * (0.4 + rnd(i, 35)), y: e * power * 0.8, z: Math.sin(a) * 0.4 * power
      });
      if (sp) sp.userData.grow = 1.2;
    }
  };
  Fx.prototype.ring = function (x, y, z, color, size, life) {
    var r = this.rings.find(function (o) { return !o.visible; });
    if (!r) return;
    r.visible = true; r.position.set(x, y, z);
    r.material.color.set(color); r.material.opacity = 0.75;
    r.scale.setScalar(size * 0.15);
    r.userData = { life: life, max: life, size: size };
    r.lookAt(CAM.position);
  };
  Fx.prototype.update = function (dt) {
    for (var i = 0; i < this.pool.length; i++) {
      var sp = this.pool[i];
      if (!sp.visible) continue;
      var u = sp.userData;
      u.life -= dt;
      if (u.life <= 0) { sp.visible = false; continue; }
      var k = 1 - u.life / u.max;
      sp.position.x += u.vx * dt; sp.position.y += u.vy * dt; sp.position.z += u.vz * dt;
      u.vy -= 1.2 * dt;
      sp.material.opacity = Math.max(0, 1 - k) * 0.95;
      var s = u.size * (1 + k * (u.grow || 0.8));
      sp.scale.set(s, s, 1);
    }
    for (var j = 0; j < this.rings.length; j++) {
      var r = this.rings[j];
      if (!r.visible) continue;
      var q = r.userData;
      q.life -= dt;
      if (q.life <= 0) { r.visible = false; continue; }
      var k2 = 1 - q.life / q.max;
      r.scale.setScalar(q.size * (0.2 + k2 * 1.5));
      r.material.opacity = (1 - k2) * 0.7;
      r.lookAt(CAM.position);
    }
  };

  /* ---------------- global scene ---------------- */
  var scene, renderer, CAM, keyLight, venue, stands, referee, leftF, rightF, fx;
  var ready = false, frames = 0;
  var camPos = new V3(0, 2.0, 5.1), camLook = new V3(0, 1.6, 0.1), camFov = 74;
  var wantPos = new V3(0, 2.0, 5.1), wantLook = new V3(0, 1.6, 0.1), wantFov = 74;
  var flashSeed = 0;

  function init() {
    var canvas = document.getElementById('canvas');
    if (!canvas) { window.FP3D.error = 'no-canvas'; return; }
    try {
      // ?capture=1 keeps the drawing buffer so screenshot tools never catch a cleared canvas
      var keepBuffer = /[?&]capture=1/.test(location.search);
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: keepBuffer });
    } catch (e) { window.FP3D.error = 'webgl'; return; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
    canvas.addEventListener('webglcontextrestored',()=>{resize();renderMode=null;});
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#050810');
    scene.fog = new THREE.Fog(0x050810, 18, 42);

    CAM = new THREE.PerspectiveCamera(60, 1, 0.1, 120);
    CAM.position.copy(camPos);
    CAM.lookAt(camLook);

    buildLights(scene);
    venue = buildRing(scene);
    stands = buildStands(scene);
    venue.userData.screen = stands.userData.screen;
    referee = buildReferee(scene);
    fx = new Fx(scene);

    leftF = buildFighter('red', '#e33942');
    rightF = buildFighter('gold', '#e4ae30');
    scene.add(leftF); scene.add(rightF);

    resize();
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentNode || canvas);

    ready = true;
    window.FP3D.ready = true;
    requestAnimationFrame(frame);
  }

  function resize() {
    if (!renderer) return;
    var el = renderer.domElement, host = el.parentNode;
    var w = Math.max(1, (host.clientWidth || el.clientWidth || 320));
    var h = Math.max(1, (host.clientHeight || el.clientHeight || 400));
    renderer.setSize(w, h, false);
    CAM.aspect = w / h;
    CAM.updateProjectionMatrix();
  }

  function setFighters(m) {
    if (!m || !m.__3d) return;
    var lf = m.__3d.left, rf = m.__3d.right;
    if (lf === leftF.userData.id && rf === rightF.userData.id && leftF.userData.gloveHex===m.__3d.leftGlove && rightF.userData.gloveHex===m.__3d.rightGlove) return;
    if (lf !== leftF.userData.id || leftF.userData.gloveHex!==m.__3d.leftGlove) {
      scene.remove(leftF);
      leftF = buildFighter(lf, m.__3d.leftGlove);
      scene.add(leftF);
    }
    if (rf !== rightF.userData.id || rightF.userData.gloveHex!==m.__3d.rightGlove) {
      scene.remove(rightF);
      rightF = buildFighter(rf, m.__3d.rightGlove);
      scene.add(rightF);
    }
  }

  /* ---------- per-frame pose ---------- */
  function state() {
    var G = window.FPG;
    if (!G) return null;
    var m = G.match;
    var v = G.visual || { kind: 'idle', t: 0, d: 1 };
    return { G: G, m: m, v: v, now: performance.now() };
  }

  /* ---------------- choreography ---------------- */
  var BASE_L = { x: -0.85, z: 0.92 }, BASE_R = { x: 0.85, z: 0.92 };

  /* Idle / guard: breathing, a slow weight shift, the boxing bounce, guard
     hands that float instead of being welded in place, and eyes on the other
     fighter. Every fighter runs it at a different phase so they never move as
     one block. */
  function idlePose(t, ph, base, yaw, dir) {
    var breath = Math.sin(t * 1.85 + ph);
    var shift = Math.sin(t * 0.58 + ph * 1.7);
    var bounce = Math.abs(Math.sin(t * 2.5 + ph));
    var twitch = Math.sin(t * 1.1 + ph * 2.3);
    return {
      x: base.x, y: 0, z: base.z, yaw: yaw,
      bob: -0.018 + 0.018 * bounce,
      sway: shift * 0.032,
      dip: 0.035 + 0.008 * (1 - bounce),
      hipTwist: -shift * 0.055,
      spineTwist: -shift * 0.02,
      chestTwist: -shift * 0.035,
      lean: 0.055,
      hipRoll: shift * 0.025,
      breath: breath,
      headPitch: -0.02 + 0.018 * twitch,
      headYaw: dir * 0.10 + shift * 0.05,
      headRoll: shift * 0.035,
      L: {
        elev: GUARD.L.elev + Math.sin(t * 1.5 + ph) * 1.8,
        azim: GUARD.L.azim + Math.cos(t * 1.2 + ph) * 2.0,
        bend: GUARD.L.bend + Math.sin(t * 1.05 + ph) * 3.5
      },
      R: {
        elev: GUARD.R.elev + Math.sin(t * 1.5 + ph + 1.9) * 1.8,
        azim: GUARD.R.azim + Math.cos(t * 1.2 + ph + 1.9) * 2.0,
        bend: GUARD.R.bend + Math.sin(t * 1.05 + ph + 1.9) * 3.5
      },
      shrugL: 0.18 + breath * 0.12,
      shrugR: 0.18 + breath * 0.12,
      heelL: 0.0, heelR: Math.max(0, Math.sin(t * 2.5 + ph)) * 0.09,
      squint: 0
    };
  }

  function applyHitReaction(def, side, dir, k, p) {
    if (k <= 0) return;
    var wob = Math.sin((p - .36) * 32) * Math.exp(-(p - .36) * 7) * k;
    def.headPitch -= .30 * k + .10 * wob;
    def.headRoll += -dir * .26 * k;
    def.headYaw += dir * .20 * k;
    def.chestTwist += dir * .22 * k;
    def.spineTwist += dir * .12 * k;
    def.lean -= .11 * k;
    def.dip += .035 * k;
    def.x -= dir * .11 * k;
    def.z += .05 * k;
    def.sway += -dir * .04 * k;
    def.squint = k;
    // the guard breaks on a clean hit: both gloves drop away from the face so the
    // punch reads as landing instead of being blocked by the defender's own glove
    def[side] = mixArm(def[side], A(-72, side === 'L' ? -58 : 58, -52), k * .95);
    var other = side === 'L' ? 'R' : 'L';
    def[other] = mixArm(def[other], A(-78, other === 'L' ? 30 : -30, -74), k * .9);
    def.kneeR += .12 * k;
  }

  function applyGuardReaction(def, side, dir, k) {
    if (k <= 0) return;
    def.L = mixArm(def.L, A(-30, 34, -156), k);
    def.R = mixArm(def.R, A(-30, -34, -156), k);
    def.dip += .04 * k; def.lean += .03 * k;
    def.x -= dir * .06 * k; def.z += .03 * k;
    def.shrugL += .5 * k; def.shrugR += .5 * k;
    def.headPitch += .05 * k;
  }

  function applyDodge(def, side, dir, k) {
    if (k <= 0) return;
    def.lean -= .12 * k;
    def.sway += -dir * .16 * k;
    def.hipRoll += dir * .18 * k;
    def.headYaw += dir * .26 * k;
    def.headRoll += -dir * .12 * k;
    def.headPitch += .06 * k;
    def.dip += .05 * k;
    def.x -= dir * .07 * k;
    def.kneeL += .10 * k; def.kneeR += .10 * k;
    def.L = mixArm(def.L, A(-44, 20, -150), k * .5);
    def.R = mixArm(def.R, A(-44, -20, -150), k * .5);
  }

  function applyVictory(win, p, dir) {
    var c = easeOut3(clamp(p / .45, 0, 1));
    var pump = Math.sin(clamp((p - .35) / .5, 0, 1) * Math.PI * 3);
    var hop = Math.max(0, Math.sin(clamp((p - .2) / .45, 0, 1) * Math.PI * 2));
    win.yaw -= dir * .22 * c;                 // square up to the camera
    win.bob = 0.05 * hop * (1 - c * .4) - .01;
    win.lean = -0.10 * c + 0.02;
    win.dip = .02;
    win.shrugL = 1.0 * c; win.shrugR = 1.0 * c;
    win.headPitch = .16 * c;
    win.headYaw = 0;
    win.sway = dir * .02 * c;
    win.L = mixArm(win.L, A(74 + pump * 7, 40, -32), c);
    win.R = mixArm(win.R, A(74 - pump * 7, -40, -32), c);
    win.heelL = Math.max(0, hop) * .2;
    win.squint = 0;
  }

  function applyKO(lose, p, dir) {
    var f = clamp((p - .05) / .40, 0, 1);
    var ang = -1.46 * (f * f);
    lose.tilt = ang;
    lose.roll = dir * .12 * f;
    lose.x -= dir * .30 * f;
    lose.z += .10 * f;
    lose.y = 0.02 + (p > .45 ? Math.exp(-(p - .45) * 14) * .10 * Math.abs(Math.sin((p - .45) * 26)) : 0);
    lose.yaw += dir * .18 * f;
    lose.bob = 0; lose.lean = .05 * f;
    lose.headPitch = .22 * f + .10 * Math.sin((p - .42) * 18) * (p > .42 ? 1 : 0);
    lose.headRoll = dir * .4 * f;
    lose.squint = 1;
    var flop = clamp((p - .30) / .30, 0, 1);
    lose.L = mixArm(lose.L, A(-24, 74, -26), flop);
    lose.R = mixArm(lose.R, A(-24, -74, -26), flop);
    lose.heelL = .1 * f; lose.heelR = .1 * f;
    lose.kneeL = .55 * clamp((p - .2) / .3, 0, 1);
    lose.kneeR = .35 * clamp((p - .2) / .3, 0, 1);
    lose.legL = -.25 * f; lose.legR = -.12 * f;
  }

  function applyIntroWalk(pose, k, side, dir) {
    var stride = Math.sin(k * Math.PI * 7) * (1 - k * .85);
    pose.x = lerp(dir * -3.6, pose.x, k);
    pose.z = lerp(pose.z + .5, pose.z, k);
    pose.legL = stride * .42;
    pose.legR = -stride * .42;
    pose.kneeL = Math.max(0, stride) * .25;
    pose.kneeR = Math.max(0, -stride) * .25;
    pose.heelL = Math.max(0, -stride) * .18;
    pose.heelR = Math.max(0, stride) * .18;
    pose.bob = Math.abs(Math.sin(k * Math.PI * 7)) * .035 * (1 - k);
    pose.sway = stride * .03;
    pose.hipTwist = stride * .07;
    pose.L = mixArm(pose.L, A(-54, 24, -150), .5 + .5 * Math.sin(k * Math.PI * 7));
    pose.R = mixArm(pose.R, A(-62, -24, -146), .5 - .5 * Math.sin(k * Math.PI * 7));
  }

  function poseBoxers(st, dt) {
    var m = st.m, v = st.v;
    var G = st.G;
    var p0 = clamp(((st.now - (v.t || 0)) / 1000) / (v.d || 1), 0, 1);
    var t = st.now / 1000;
    var p = p0;

    var leftId = 'red', rightId = 'gold', lg = '#e33942', rg = '#e4ae30';
    if (m) {
      leftId = G.roster[m.player].id; rightId = G.roster[m.cpu].id;
      lg = G.palette[m.color][2]; rg = G.palette[m.cpuColor][2];
      m.__3d = { left: leftId, right: rightId, leftGlove: lg, rightGlove: rg };
      setFighters(m);
      if (venue && venue.userData.screen) {
        const key = leftId + ' / ' + rightId + '   •   R' + m.round;
        if (venue.userData.caption !== key) {
          const tex = venue.userData.screen, c = tex.image.getContext('2d');
          c.fillStyle = '#0b1729'; c.fillRect(0, 275, 1024, 110);
          c.fillStyle = '#9cdfff'; c.font = 'bold 49px system-ui'; c.textAlign = 'center';
          const names = { red: 'BLAZE', speed: 'LIGHTNING', power: 'TITAN', gold: 'VIPER' };
          c.fillText(names[leftId] + '   /   ' + names[rightId] + '     R' + m.round, 512, 349);
          tex.needsUpdate = true; venue.userData.caption = key;
        }
      }
    }

    var poseL = idlePose(t, 0, BASE_L, 0.9, 1);
    var poseR = idlePose(t, 2.6, BASE_R, -0.9, -1);
    var attackSide = -1, ko = false, strike = 0, hitP = 0;

    leftF.userData.arms.L.mark.visible = false; leftF.userData.arms.R.mark.visible = false;
    rightF.userData.arms.L.mark.visible = false; rightF.userData.arms.R.mark.visible = false;

    if (m && v.kind === 'intro') {
      var k = smooth(clamp(p / 0.85, 0, 1));
      applyIntroWalk(poseL, k, 0, 1);
      applyIntroWalk(poseR, k, 1, -1);
      poseL.headYaw = lerp(-0.1, 0.10, k); poseR.headYaw = lerp(0.1, -0.10, k);
      if (p > .85) {
        var settle = smooth((p - .85) / .15);
        poseL.bob += Math.abs(Math.sin((p - .85) * 28)) * .03 * (1 - settle);
        poseR.bob += Math.abs(Math.sin((p - .85) * 28 + 1)) * .03 * (1 - settle);
      }
    } else if (m && v.kind === 'punch') {
      attackSide = v.attack;
      var isLeft = attackSide === 0;
      var side = v.side === 'R' ? 'R' : 'L';
      var other = side === 'L' ? 'R' : 'L';
      var atkId = isLeft ? leftId : rightId;
      var cs = punchShape(atkId, side, clamp(v.idx | 0, 0, 4));
      cs.side = side;
      var atk = isLeft ? poseL : poseR;
      var def = isLeft ? poseR : poseL;
      var dir = isLeft ? 1 : -1;

      // The strike itself always takes a second, so the contact frame lands
      // with the page's impact sound even on a 1.5 s special clip.
      var punchDur = Math.min(v.d || 1, 1.0);
      p0 = clamp(((st.now - (v.t || 0)) / 1000) / punchDur, 0, 1);
      // hit stop: the strike hangs on the contact frame, then the tail plays out
      var frozenFrac = clamp((v.hsMs || 0) / 1000 / punchDur, 0, .22);
      var contactP = .38;
      p = p0 <= contactP ? p0 : p0 - Math.min(frozenFrac, p0 - contactP);

      var armPhase = Math.max(0, p - ARM_LAG);
      var arm = punchArm(cs, armPhase);
      if (v.idx === 4 && atkId === 'speed') {      // three-snap flurry
        var q = clamp((p - .22) / .34, 0, 1);
        if (q > 0 && q < 1) {
          var snap = Math.abs(Math.sin(q * Math.PI * 3));
          arm = mixArm(GUARD[side], cs.hit, snap);
        }
      }
      atk[side] = arm;
      var cover = easeInOut3(clamp((p - .05) / .20, 0, 1)) * (1 - easeInOut3(clamp((p - .62) / .30, 0, 1)));
      atk[other] = mixArm(GUARD[other], A(-46, other === 'L' ? 8 : -8, -158), cover * .85);

      // kinetic chain: hips → spine → chest → shoulder, arm trailing (see ARM_LAG)
      var bd = punchBody(cs, p);
      var bdSpine = punchBody(cs, Math.max(0, p - .015));
      var bdChest = punchBody(cs, Math.max(0, p - .03));
      atk.hipTwist += bd.hip;
      atk.spineTwist += bdSpine.spine;
      atk.chestTwist += bdChest.chest;
      atk.lean += bdChest.lean;
      atk.dip += bdChest.dip;
      atk.y += bdChest.rise;
      atk.sway += dir * bd.hip * .06;
      atk.x += dir * bd.step * .92;
      atk.z += bd.step * .38;
      atk.headPitch += bdChest.head;
      atk.headYaw += bdChest.headYaw;
      atk.shrugL += (side === 'L' ? 1 : .2) * Math.min(1, cover + .4);
      atk.shrugR += (side === 'R' ? 1 : .2) * Math.min(1, cover + .4);
      atk.heelR = Math.max(atk.heelR, .42 * clamp((p - .10) / .22, 0, 1));
      atk.kneeR += .10 * clamp((p - .10) / .22, 0, 1);
      atk.kneeL += .16 * clamp((p - .10) / .22, 0, 1) * (1 - clamp((p - .6) / .3, 0, 1));
      atk.squint = .35 * clamp((p - .2) / .2, 0, 1) * (1 - clamp((p - .7) / .3, 0, 1));

      // defender
      var reactIn = clamp((p - .34) / .07, 0, 1);
      var reactOut = 1 - easeInOut3(clamp((p - .58) / .32, 0, 1));
      var kHit = v.hit ? easeOut3(reactIn) * reactOut : 0;
      var kGuard = (!v.hit && v.idx % 2 === 0) ? easeOut3(clamp((p - .34) / .07, 0, 1)) * reactOut : 0;
      var kDodge = (!v.hit && v.idx % 2 === 1) ? easeOut3(clamp((p - .34) / .08, 0, 1)) * reactOut : 0;
      applyHitReaction(def, side, dir, kHit, p);
      applyGuardReaction(def, side, dir, kGuard);
      applyDodge(def, side, dir, kDodge);
      hitP = kHit;

      // on a miss the defender rides the punch and counters half a beat later
      if (kDodge > 0) {
        var rollout = clamp((p - .46) / .2, 0, 1);
        def[side] = mixArm(def[side], A(-40, side === 'L' ? 30 : -30, -120), rollout * .5);
      }

      strike = clamp(Math.min((p - .20) / .05, (.44 - p) / .04), 0, 1);
      var mark = (isLeft ? leftF : rightF).userData.arms[side].mark;
      mark.visible = strike > .05;
      mark.scale.setScalar(0.16 + 0.04 * strike);
    } else if (m && v.kind === 'end') {
      var w = v.winner;
      if (v.ko) {
        ko = true;
        var lose = w === 0 ? poseR : poseL;
        var winF = w === 0 ? poseL : poseR;
        applyKO(lose, p, w === 0 ? -1 : 1);
        applyVictory(winF, p, w === 0 ? 1 : -1);
        winF.headPitch = lerp(.16, .30, clamp((p - .5) / .3, 0, 1));  // looks down at the KO
      } else {
        applyVictory(w === 0 ? poseL : poseR, p, w === 0 ? 1 : -1);
        var loss = w === 0 ? poseR : poseL;
        var dd = w === 0 ? -1 : 1;
        var slump = smooth(clamp((p - .25) / .5, 0, 1));
        loss.headPitch = .42 * slump; loss.lean = .20 * slump;
        loss.L = mixArm(loss.L, A(-64, 20, -60), slump);
        loss.R = mixArm(loss.R, A(-64, -20, -60), slump);
        loss.dip = .05 * slump; loss.squint = .6 * slump;
        loss.z += .06 * slump; loss.headYaw += dd * .12 * slump;
      }
    } else if (m && v.kind === 'break') {
      var sep = smooth(clamp(p / .55, 0, 1));
      poseL.x = lerp(poseL.x, BASE_L.x - .30, sep);
      poseR.x = lerp(poseR.x, BASE_R.x + .30, sep);
      poseL.L = mixArm(poseL.L, A(-72, 26, -128), sep);
      poseR.L = mixArm(poseR.L, A(-72, 26, -128), sep);
      poseL.R = mixArm(poseL.R, A(-72, -26, -128), sep);
      poseR.R = mixArm(poseR.R, A(-72, -26, -128), sep);
      poseL.breath = Math.sin(t * 4.2) * 1.6; poseR.breath = Math.sin(t * 4.0 + 1) * 1.6;
      poseL.bob += Math.sin(t * 3) * .012; poseR.bob += Math.sin(t * 3 + 1) * .012;
    } else if (m && v.kind === 'idle' && m.phase === 'select') {
      poseL.bob += Math.sin(t * 3.1) * .014;
      poseR.bob += Math.sin(t * 3.1 + 1.1) * .014;
    }

    applyPose(leftF, poseL);
    applyPose(rightF, poseR);

    // glove-to-chin reach, so a landed punch actually touches
    if (m && v.kind === 'punch') {
      var isL = v.attack === 0;
      var sSide = v.side === 'R' ? 'R' : 'L';
      var attacker = isL ? leftF : rightF, defender = isL ? rightF : leftF;
      var mix = smooth(clamp((p - .26) / .10, 0, 1)) * (1 - smooth(clamp((p - .46) / .16, 0, 1)));
      if (mix > 0 && (!v.hit || hitP > 0)) {
        var armRef = attacker.userData.arms[sSide];
        var target = new V3();
        (v.hit ? defender.userData.head : defender.userData.arms[sSide].glove).getWorldPosition(target);
        if (v.hit) target.y -= .11;
        target.x -= (isL ? .10 : -.10);
        reachContact(attacker, armRef, target, mix * (v.hit ? 1 : .8), .16);
      }
    }

    if (referee) {
      referee.userData.fall.position.set(0, 0, 0);
      referee.userData.fall.rotation.set(0, 0.10 * Math.sin(t * 0.7), 0);
      var ru = referee.userData;
      var baseRx = .22 * Math.sin(t * .42);
      if (m && v.kind === 'intro') baseRx = (1 - smooth(p)) * 1.3;
      if (m && v.kind === 'break') baseRx = .05;
      referee.position.x = lerp(referee.position.x, baseRx, .12);
      var winnerF = null;
      if (m && v.kind === 'end') winnerF = v.winner === 0 ? leftF : rightF;
      if (winnerF) {
        var wrist = new V3();
        winnerF.userData.arms[v.winner === 0 ? 'R' : 'L'].glove.getWorldPosition(wrist);
        wrist.y += .02;
        var rw = smooth(clamp((p - .10) / .35, 0, 1));
        reachContact(referee, ru.arms[v.winner === 0 ? 'L' : 'R'], wrist, rw, .18);
        referee.position.x = lerp(referee.position.x, (v.winner === 0 ? .45 : -.45), .1);
        referee.position.z = lerp(referee.position.z, -.05, .1);
      } else {
        referee.position.z = lerp(referee.position.z, 0, .1);
      }
      if (!(winnerF)) { ru.arms.L.sh.rotation.z = 0.18; ru.arms.R.sh.rotation.z = -0.18; }
      ru.arms.L.el.rotation.x = -.18; ru.arms.R.el.rotation.x = -.18;
      ru.arms.L.glove.rotation.set(0, 0, 0); ru.arms.R.glove.rotation.set(0, 0, 0);
      if (m && v.kind === 'intro') { ru.arms.L.sh.rotation.z = -1.15 * (1 - smooth(p)); ru.arms.R.sh.rotation.z = 1.15 * (1 - smooth(p)); }
      if (m && v.kind === 'break') { ru.arms.L.sh.rotation.z = -1.5; ru.arms.R.sh.rotation.z = 1.5; }
      if (m && v.kind === 'end' && v.ko) {
        ru.hips.rotation.x = .3;
        ru.kneeL = .5; ru.kneeR = .5;
        var cnt = Math.sin(p * 9 * Math.PI) * .5 + .5;
        ru.arms.R.sh.rotation.x = -1.5 + cnt * .6;
        ru.arms.R.sh.rotation.z = .3;
        ru.headPitch = .35;
      } else { ru.hips.rotation.x = 0; ru.kneeL = 0; ru.kneeR = 0; ru.headPitch = 0; }
      ru.hips.position.y = 0.9 + Math.sin(t * 1.3) * 0.012;
    }
    return { p: p, attackSide: attackSide, ko: ko, strike: strike };
  }

  function reachContact(f,arm,target,weight,maxShift){
    const origin=arm.shoulder.getWorldPosition(new V3()), axis=target.clone().sub(origin);
    const length=axis.length(), reach=.90*f.scale.x;
    if(length<.001)return;
    axis.normalize();
    /* Only a small body shift is allowed: the fighters are placed so the arm
       already reaches. Without the cap the whole body slides into the
       opponent and the two models interpenetrate. */
    if(length>reach)f.userData.fall.position.addScaledVector(axis,Math.min((length-reach)*weight,maxShift==null?.22:maxShift)/f.scale.x);
    const parent=arm.shoulder.parent;
    const goal=parent.worldToLocal(target.clone()).sub(arm.shoulder.position);
    const d=clamp(goal.length(),.10,.905);
    goal.normalize();
    const pole=new V3(arm.side*.9,-1,-.22);
    pole.addScaledVector(goal,-pole.dot(goal)).normalize();
    const along=(.44*.44-.47*.47+d*d)/(2*d);
    const upper=goal.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,.44*.44-along*along)));
    const fore=goal.clone().multiplyScalar(d).sub(upper).normalize();
    const shoulderQ=new THREE.Quaternion().setFromUnitVectors(REST,upper.normalize());
    const elbowQ=new THREE.Quaternion().setFromUnitVectors(REST,fore.applyQuaternion(shoulderQ.clone().invert()));
    arm.shoulder.quaternion.slerp(shoulderQ,weight);arm.elbow.quaternion.slerp(elbowQ,weight);
  }

  function punchTrail(st, p) {
    var v = st.v;
    if (!v || v.kind !== 'punch') return;
    if (p < 0.17 || p > 0.60) return;
    var isLeft = v.attack === 0;
    var f = isLeft ? leftF : rightF;
    var side = v.side === 'R' ? 'R' : 'L';
    var glove = f.userData.arms[side].glove;
    var pos = new V3(); glove.getWorldPosition(pos);
    var id = f.userData.id;
    // the smear takes the hand's colour (L blue / R red) so the chosen hand
    // stays obvious even after the fist has blurred across the frame
    var col = side === 'L' ? '#79c6ff' : '#ff8f78';
    var tint = ({ red: '#ff7a55', speed: '#c9f4ff', power: '#ffb861', gold: '#ffe58a' }[id]) || '#ffffff';
    var grow = v.idx === 4 ? 0.9 : 0.7;
    var sp = fx.spawn(pos.x, pos.y, pos.z, col, (v.idx === 4 ? 0.34 : 0.24) * grow, 0.17, false);
    if (sp) { sp.userData.grow = 0.1; sp.userData.vy = 0.06; }
    var sp2 = fx.spawn(pos.x, pos.y - 0.03, pos.z, tint, 0.13 * grow, 0.12, false);
    if (sp2) { sp2.userData.grow = 0.2; sp2.userData.vy = 0.02; }
    if (v.idx === 4 && id === 'speed') {
      var other = side === 'L' ? 'R' : 'L';
      var g2 = f.userData.arms[other].glove; var p2 = new V3(); g2.getWorldPosition(p2);
      fx.spawn(p2.x, p2.y, p2.z, '#ffffff', 0.3, 0.14, false);
    }
  }

  /* Sweat flies off the head on a clean hit; a puff of dust comes off the mat
     when the attacker plants the lead foot. */
  function strikeSpray(st, p) {
    var v = st.v;
    if (!v || v.kind !== 'punch') return;
    var isLeft = v.attack === 0;
    var f = isLeft ? leftF : rightF, def = isLeft ? rightF : leftF;
    if (v.hit && p > .38 && p < .52 && lastSpray.t !== v.t) {
      lastSpray.t = v.t;
      var head = new V3(); def.userData.head.getWorldPosition(head);
      for (var i = 0; i < 7; i++) {
        var a = rnd(i, 61) * TAU, up = .6 + rnd(i, 62) * 1.3;
        fx.spawn(head.x + (rnd(i, 63) - .5) * .16, head.y + .12, head.z + .1, '#e8f6ff',
          .035 + rnd(i, 64) * .05, .45 + rnd(i, 65) * .25, false,
          { x: Math.cos(a) * 1.4, y: up, z: .3 + Math.sin(a) * .4 });
      }
    }
    if (p > .24 && p < .30 && lastDust.t !== v.t) {
      lastDust.t = v.t;
      var foot = new V3();
      f.userData.legs.L.ankle.getWorldPosition(foot);
      for (var j = 0; j < 3; j++) {
        fx.spawn(foot.x + (rnd(j, 66) - .5) * .2, foot.y + .04, foot.z + (rnd(j, 67) - .5) * .2,
          '#93a9c8', .09 + rnd(j, 68) * .06, .34, false,
          { x: (rnd(j, 69) - .5) * .5, y: .18, z: .2 });
      }
    }
  }
  var lastSpray = { t: -1 }, lastDust = { t: -1 };

  function spawnImpact(st, p) {
    var v = st.v;
    if (!v || v.kind !== 'punch') return;
    var cur = { t: v.t, idx: v.idx, side: v.side, attack: v.attack, hit: v.hit };
    if (cur.t === lastImpact.t) return;
    if (p < 0.38 || p > 0.86) return;
    lastImpact.t = cur.t;
    var isLeft = v.attack === 0;
    var attacker = isLeft ? leftF : rightF;
    var defender = isLeft ? rightF : leftF;
    var glove = attacker.userData.arms[v.side === 'R' ? 'R' : 'L'].glove;
    var head = defender.userData.head;
    var a = new V3(), b = new V3();
    glove.getWorldPosition(a); head.getWorldPosition(b);
    var pos = a.clone().lerp(b, v.hit ? 0.55 : 0.25);
    if (!v.hit) { pos.y += 0.08; }
    var id = attacker.userData.id;
    var color = v.hit ? ({ red: '#ff6a3a', speed: '#bfefff', power: '#ffb03a', gold: '#ffe07a' }[id] || '#ffd9a0') : '#bfe9ff';
    var special = v.idx === 4;
    if (v.hit) {
      fx.spawn(pos.x, pos.y, pos.z, color, special ? 0.8 : 0.6, special ? 0.5 : 0.3, true);
      fx.ring(pos.x, pos.y, pos.z, color, special ? 0.95 : 0.55, special ? 0.5 : 0.35);
      fx.burst(pos.x, pos.y, pos.z, color, special ? 14 : 10, special ? 1.0 : 0.7, true);
    } else {
      fx.spawn(pos.x, pos.y + 0.06, pos.z, '#bfe9ff', 0.35, 0.25, false);
      fx.burst(pos.x, pos.y + 0.06, pos.z, '#bfe9ff', 6, 0.9, false);
    }
    if (special && v.hit) {
      if (id === 'red') {
        for (var i = 0; i < 5; i++) fx.spawn(pos.x + (rnd(i, 4) - 0.5) * 0.5, pos.y - 0.2 - i * 0.18, pos.z + 0.2, '#ff7a3d', 0.8, 0.5 + i * 0.06, false, { x: 0, y: 1.6, z: 0 });
        fx.ring(pos.x, pos.y - 0.4, pos.z, '#ff5b3a', 1.4, 0.7);
      } else if (id === 'speed') {
        for (var j = 0; j < 4; j++) fx.ring(pos.x, pos.y, pos.z + j * 0.05, '#bfefff', 0.9, 0.35 + j * 0.04);
        fx.burst(pos.x, pos.y, pos.z, '#ffffff', 26, 3.2, true);
      } else if (id === 'power') {
        fx.ring(pos.x, pos.y - 0.3, pos.z, '#ffb03a', 1.7, 0.8);
        fx.burst(pos.x, pos.y, pos.z, '#ffcf7a', 30, 3.4, true);
        fx.spawn(pos.x, 0.2, pos.z + 0.3, '#ffe3b3', 2.6, 0.6, false);
      } else {
        fx.spawn(pos.x, pos.y, pos.z, '#ffe07a', 2.4, 0.5, true);
        fx.burst(pos.x, pos.y, pos.z, '#ffe07a', 32, 3.2, true);
        fx.ring(pos.x, pos.y, pos.z, '#fff6c8', 1.4, 0.6);
      }
    }
  }

  function cameraFor(st, p) {
    var v = st.v, m = st.m;
    var t = performance.now();
    wantPos.set(0, 2.0, 5.1);
    wantLook.set(0, 1.6, 0.1);
    wantFov = 74;
    if (m && v.kind === 'intro') {
      var k = smooth(p / 0.9);
      wantPos.set(0, 2.5 - 0.5 * k, 7.9 - 2.8 * k);
      wantLook.set(0, 1.85 - 0.25 * k, 0.1);
    } else if (m && v.kind === 'punch') {
      var side = v.attack === 0 ? -1 : 1;
      var punchK = clamp((p - .10) / .22, 0, 1) * (1 - clamp((p - .70) / .25, 0, 1));
      wantPos.set(side * (0.18 + 0.18 * punchK), 1.95 - .04 * punchK, 5.05 - 0.30 * punchK);
      wantLook.set(side * 0.10, 1.56, 0.30);
      wantFov = 73 - 2 * punchK;
      if (v.idx === 4) { wantPos.set(side * 0.34, 1.86, 4.05); wantFov = 64; }
    } else if (m && v.kind === 'end') {
      wantPos.set(0, 1.8, 4.5);
      wantLook.set(0, 1.3, 0.4);
      wantFov = 74;
    } else if (m && v.kind === 'break') {
      wantPos.set(0, 2.15, 5.6);
    }
    if(st.G && st.G.motion==='reduce'){wantPos.set(0,1.95,4.8);wantLook.set(0,1.46,.4);wantFov=74;}
    // shake / zoom from the replay
    var shake = 0;
    if (st.G?.motion!=='reduce' && v.shakeUntil > t) shake = (v.shakeMag || 0) * (1 - (t - v.shakeFrom) / 240) * 0.03;
    if (st.G?.motion!=='reduce' && v.zoomUntil > t) {
      var zk = (v.zoomMag || 0) * (1 - (t - v.zoomFrom) / 300);
      wantPos.z -= zk * 10; wantFov -= zk * 22;
    }
    // Preserve horizontal framing on tall/narrow phone viewports.
    var fit = Math.max(1, 0.86 / Math.max(0.28, CAM.aspect));
    wantPos.z = wantLook.z + (wantPos.z - wantLook.z) * fit;
    camPos.lerp(wantPos, 0.16);
    camLook.lerp(wantLook, 0.16);
    camFov += (wantFov - camFov) * 0.12;
    var sx = (rnd(flashSeed++, 9) - 0.5) * shake, sy = (rnd(flashSeed++, 4) - 0.5) * shake;
    CAM.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
    CAM.fov = camFov;
    CAM.lookAt(camLook);
    CAM.updateProjectionMatrix();
  }

  var lastImpact = { t: -1 };
  var lastGameKey = '';

  var renderMode,ratioCeiling=1.5,sampleStart=0,sampleFrames=0;
  function frame() {
    requestAnimationFrame(frame);
    if (!ready || paused) return;
    if(document.hidden || renderer.getContext().isContextLost())return;
    frames++;
    var st = state();
    var gameVisible = st && st.G.screen === 'game' && document.body.dataset.screen === 'game';
    if (frozenVisual) {
      if (gameVisible) { fx.update(0.016); animateCrowd(); renderer.render(scene, CAM); }
      return;
    }
    if (gameVisible) {
      const mode=st.G.quality||'standard', now=performance.now();
      if(mode!==renderMode){renderMode=mode;ratioCeiling={high:2,standard:1.5,low:1}[mode]||1.5;renderer.setPixelRatio(Math.min(devicePixelRatio,ratioCeiling));renderer.shadowMap.enabled=mode!=='low';sampleStart=now;sampleFrames=0;}
      if(++sampleFrames>=45){const mean=(now-sampleStart)/sampleFrames,r=renderer.getPixelRatio();
        if(mean>35 && r>.65)renderer.setPixelRatio(Math.max(.65,r-.15));
        else if(mean<18 && r<Math.min(devicePixelRatio,ratioCeiling))renderer.setPixelRatio(Math.min(devicePixelRatio,ratioCeiling,r+.1));
        sampleStart=now;sampleFrames=0;
      }
      if (st.m) {
        var pInfo = poseBoxers(st, 0.016);
        punchTrail(st, pInfo.p);
        strikeSpray(st, pInfo.p);
        spawnImpact(st, pInfo.p);
        cameraFor(st, pInfo.p);
      } else {
        cameraFor({ v: { kind: 'idle' }, m: null }, 0);
        poseIdleScene();
      }
      if (st.v && st.v.kind === 'punch' && st.v.idx === 4) footFlash(st);
      fx.update(0.016);
      animateCrowd();
      renderer.render(scene, CAM);
    } else {
      renderPreviewIfNeeded();
    }
  }

  var footFlash = function () {};
  function poseIdleScene() {
    // menu background isn't shown; keep the boxers in a light stance
  }

  function animateCrowd() {
    var t = performance.now() / 1000;
    scene.traverse(function (o) {
      if (o.userData && o.userData.beam) o.material.opacity = 0.045 + 0.02 * Math.abs(Math.sin(t * 0.7 + o.position.x));
    });
    // camera flashes: each one fires on its own countdown, then fades fast
    var st = stands && stands.userData.flashState;
    if (st) {
      var col = st.col, pos = st.pos;
      for (var i = 0; i < st.n; i++) {
        st.life[i] -= 0.016;
        var v = 0;
        if (st.life[i] <= 0) {
          st.reseed(i);
          st.life[i] = st.seed[i];
        }
        var since = st.seed[i] - st.life[i];
        if (since < 0.18) v = 1 - since / 0.18;
        col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.02;
      }
      stands.userData.flashes.geometry.attributes.color.needsUpdate = true;
      stands.userData.flashes.geometry.attributes.position.needsUpdate = true;
    }
  }

  /* ---------------- 3D menu preview ---------------- */
  var pv = { renderer: null, scene: null, cam: null, fighter: null, id: null, color: null, canvas: null };
  function initPreview(canvas) {
    pv.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    pv.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    pv.renderer.outputColorSpace = THREE.SRGBColorSpace;
    pv.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    pv.renderer.toneMappingExposure = 1.15;
    pv.scene = new THREE.Scene();
    pv.cam = new THREE.PerspectiveCamera(38, canvas.width / canvas.height, 0.1, 30);
    pv.cam.position.set(1.35, 1.75, 4.4);
    pv.cam.lookAt(0, 1.05, 0);
    pv.scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x223047, 1.5));
    var d = new THREE.DirectionalLight(0xffe9c8, 2.2); d.position.set(2, 4, 3); pv.scene.add(d);
    var b = new THREE.DirectionalLight(0x4b8dff, 1.1); b.position.set(-3, 2, -2); pv.scene.add(b);
    var ring = new THREE.Mesh(new THREE.CircleGeometry(0.85, 24), new THREE.MeshStandardMaterial({ color: '#1b3f7a', roughness: 0.9 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.001; pv.scene.add(ring);
    pv.canvas = canvas;
  }
  function previewShow(fighterId, colorIdx) {
    var canvas = document.getElementById('preview');
    if (!canvas) return;
    if (!pv.renderer || pv.canvas !== canvas) { try { initPreview(canvas); } catch (e) { return; } }
    if (pv.id !== fighterId || pv.color !== colorIdx) {
      if (pv.fighter) pv.scene.remove(pv.fighter);
      var G = window.FPG;
      var hex = G ? G.palette[colorIdx][2] : '#e33942';
      pv.fighter = buildFighter(fighterId, hex);
      applyPose(pv.fighter, {
        x: 0, y: 0.02, z: 0, yaw: 0.18, bob: 0,
        L: Object.assign({}, GUARD.L), R: Object.assign({}, GUARD.R),
        twist: 0.05, lean: 0.04, head: -0.03, headYaw: 0.1
      });
      pv.scene.add(pv.fighter);
      pv.id = fighterId; pv.color = colorIdx;
      if (pv.renderer) pv.renderer.render(pv.scene, pv.cam);
    }
  }
  var previewDirty = true;
  function renderPreviewIfNeeded() {
    var G = window.FPG;
    if (!G) return;
    var menuOn = document.getElementById('menu') && document.getElementById('menu').classList.contains('on');
    if (!menuOn) return;
    if (pv.id !== G.roster[G.player].id || pv.color !== G.color || previewDirty) {
      previewShow(G.roster[G.player].id, G.color);
      previewDirty = false;
    }
  }

  /* ---------------- boot ---------------- */
  window.FP3D = {
    ready: false,
    error: null,
    stats: function () {
      return {
        ready: ready, frames: frames, error: window.FP3D.error,
        lost: renderer ? renderer.getContext().isContextLost() : true,
        drawCalls: renderer ? renderer.info.render.calls : 0,
        triangles: renderer ? renderer.info.render.triangles : 0,
        spectators: venue ? 1 : 0
      };
    },
    preview: function (canvas, fighterId, colorIdx) { previewDirty = true; previewShow(fighterId, colorIdx); },
    /* test hook: pose one boxer for a synthetic punch and report glove world positions */
    probe: function (side, idx, p, fighterId, gloveHex) {
      if (!ready) return null;
      var id = fighterId || 'red';
      var probeF = buildFighter(id, gloveHex || '#e33942');
      scene.add(probeF);
      var cs = punchShape(id, side, clamp(idx | 0, 0, 4)); cs.side = side;
      var pose = idlePose(0, 0, { x: BASE_L.x, z: BASE_L.z }, 0.9, 1);
      pose[side] = punchArm(cs, Math.max(0, p - ARM_LAG));
      var bd = punchBody(cs, p);
      pose.hipTwist += bd.hip; pose.chestTwist += bd.chest; pose.lean += bd.lean;
      pose.dip += bd.dip; pose.y += bd.rise || 0;
      pose.x += bd.step * .80; pose.z += bd.step * .42;
      applyPose(probeF, pose);
      scene.updateMatrixWorld(true);
      var out = {};
      ['L', 'R'].forEach(function (s) {
        var v = new V3();
        probeF.userData.arms[s].glove.getWorldPosition(v);
        out[s] = [v.x, v.y, v.z];
      });
      scene.remove(probeF);
      return out;
    },
    /* test hook: draw a frozen replay pose so a screenshot is deterministic */
    freeze: function (v) {
      frozenVisual = v;
      if (v) {
        var st = { G: window.FPG, m: window.FPG.match, v: v, now: performance.now() };
        st.v.t = st.now - ((v.__p || 0.46) * 1000 * (v.d || 1));
        var info = poseBoxers(st, 0.016);
        for (var i = 0; i < 24; i++) cameraFor(st, info.p);   // let the camera settle
        spawnImpact(st, info.p);
        fx.update(0.016);
        renderer.render(scene, CAM);
      }
    },
    unfreeze: function () { frozenVisual = null; },
    render: function () { if (ready && renderer) renderer.render(scene, CAM); },
    /* test/service hook: stop the animation loop (logic keeps running) */
    pause: function () { paused = true; },
    resume: function () { paused = false; },
    cam: function () { return { pos: CAM.position.toArray(), look: camLook.toArray(), fov: CAM.fov, aspect: CAM.aspect }; },
    /* test hook: which local side each labelled arm sits on, and where the
       gloves/head are in the world. Guards the "L is the left hand" rule. */
    anatomy: function () {
      if (!ready) return null;
      scene.updateMatrixWorld(true);
      function limb(f) {
        var out = { id: f.userData.id };
        ['L', 'R'].forEach(function (s) {
          var arm = f.userData.arms[s], v = new V3(), e2 = new V3(), sh = new V3();
          arm.glove.getWorldPosition(v);
          arm.elbow.getWorldPosition(e2);
          arm.shoulder.getWorldPosition(sh);
          var mk = new V3(); arm.mark.getWorldPosition(mk);
          out[s] = { localX: arm.shoulder.position.x, x: v.x, y: v.y, z: v.z, letter: arm.mark.userData.letter,
            elbow: [e2.x, e2.y, e2.z], shoulder: [sh.x, sh.y, sh.z],
            markVisible: arm.mark.visible, mark: [mk.x, mk.y, mk.z], gloveHex: f.userData.gloveHex };
        });
        var h = new V3(); f.userData.head.getWorldPosition(h);
        out.head = { x: h.x, y: h.y, z: h.z };
        out.rootX = f.position.x;
        return out;
      }
      return { left: limb(leftF), right: limb(rightF) };
    },

  };
  var frozenVisual = null, paused = false;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
