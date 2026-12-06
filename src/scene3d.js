/* =====================================================================
   FIVE PUNCH!! — block 3D arena (Three.js r160)
   ---------------------------------------------------------------------
   A voxel / block-built boxing venue: a full blue ring with red and blue
   corner posts, four ropes and a centre logo, a packed stadium of block
   spectators behind it and moving spotlights. The two boxers are real
   skinned characters (src/boxer.js, Grab3D CC0) whose left and right arms
   are driven separately so the L / R punch choice is visible in 3D.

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
      grd.addColorStop(0, '#3d7bda'); grd.addColorStop(0.55, '#2d61bb'); grd.addColorStop(1, '#224d9c');
      c.fillStyle = grd; c.fillRect(0, 0, w, h);
      // cloth sheen
      for (var i = 0; i < 160; i++) {
        c.fillStyle = 'rgba(255,255,255,' + (0.008 + rnd(i, 3) * 0.02) + ')';
        c.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 30 + rnd(i, 4) * 160, 2);
      }
      // woven canvas: fine warp and weft, readable only up close
      c.fillStyle = 'rgba(12,26,60,.055)';
      for (var q = 0; q < w; q += 6) c.fillRect(q, 0, 1.4, h);
      c.fillStyle = 'rgba(255,255,255,.035)';
      for (var q2 = 0; q2 < h; q2 += 6) c.fillRect(0, q2, w, 1.2);
      // the canvas is lit from above: brighter middle, darker toward the ropes
      var vg = c.createRadialGradient(w / 2, h / 2, w * 0.10, w / 2, h / 2, w * 0.66);
      vg.addColorStop(0, 'rgba(255,255,255,.10)'); vg.addColorStop(0.55, 'rgba(255,255,255,.02)');
      vg.addColorStop(1, 'rgba(2,8,26,.26)');
      c.fillStyle = vg; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#eef4ff'; c.lineWidth = 10; c.strokeRect(26, 26, w - 52, h - 52);
      c.strokeStyle = '#9dc0ff'; c.lineWidth = 3; c.strokeRect(44, 44, w - 88, h - 88);
      // corner blocks
      [['#d23b45', 70, 70], ['#2f6fe0', w - 70, 70], ['#d23b45', 70, h - 70], ['#2f6fe0', w - 70, h - 70]].forEach(function (q) {
        c.fillStyle = q[0]; c.fillRect(q[1] - 26, q[2] - 26, 52, 52);
        c.fillStyle = '#ffffff55'; c.fillRect(q[1] - 26, q[2] - 26, 52, 8);
      });
    });
    var matTop = new THREE.Mesh(new THREE.BoxGeometry(RING * 2 + 0.4, 0.34, RING * 2 + 0.4),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.80, metalness: 0.04 }));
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

    // corner posts (red near-left / blue near-right) with proper cushions:
    // a padded sleeve on the post, white stitching bands and a strap
    var posts = [
      [-RING, RING, '#d53440'], [RING, RING, '#2f6fe0'],
      [-RING, -RING, '#d53440'], [RING, -RING, '#2f6fe0']
    ];
    posts.forEach(function (p) {
      var post = block(0.2, 1.72, 0.2, '#c9d3e2', { m: 0.25, r: 0.4 });
      post.position.set(p[0], 0.52, p[1]); g.add(post);
      var pad = new THREE.Mesh(new THREE.CapsuleGeometry(.205, 1.02, 8, 16), mat(p[2], { r: .52, m: .02 }));
      pad.position.set(p[0], 0.56, p[1]); pad.scale.set(1, 1, 1); g.add(pad);
      // stitching bands, so the cushion reads as padded fabric and not a pole
      [0.30, 0.82].forEach(function (by) {
        var band = new THREE.Mesh(new THREE.TorusGeometry(.208, .016, 6, 18), mat('#f4f6fa', { r: .5 }));
        band.rotation.x = Math.PI / 2; band.position.set(p[0], by, p[1]); g.add(band);
      });
      var cap = block(0.3, 0.16, 0.3, '#e9eef7', { r: 0.35 });
      cap.position.set(p[0], 1.42, p[1]); g.add(cap);
      // a small light under the cap: the corner glow on the canvas
      var led = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), mat('#ffe9b8', { e: '#ffd489', ei: 2.2 }));
      led.position.set(p[0], 1.32, p[1]); g.add(led);
      var base = block(0.5, 0.12, 0.5, '#cfd8e6', { r: 0.4 });
      base.position.set(p[0], -0.36, p[1]); g.add(base);
      // turnbuckle the ropes are tied to
      var buckle = block(0.16, 0.10, 0.16, '#b9c4d4', { m: .5, r: .35 });
      buckle.position.set(p[0], 0.80, p[1]); g.add(buckle);
    });

    // Four ropes on the rear and sides; the camera-facing +Z edge is open.
    var ropeCols = ['#d63541', '#f4f1ea', '#2f6fe0', '#f4f1ea'];
    var heights = [0.36, 0.66, 0.96, 1.26];
    var ropeMat = {};
    ropeCols.forEach(function (c) { ropeMat[c] = mat(c, { r: 0.45, m: 0.08 }); });
    function rope(x1,z1,x2,z2,y,c){
      const path=new THREE.QuadraticBezierCurve3(new V3(x1,y,z1),new V3((x1+x2)/2,y-.045,(z1+z2)/2),new V3(x2,y,z2));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(path,18,.042,8,false),ropeMat[c]));
    }
    for (var r = 0; r < heights.length; r++) {
      var y = heights[r], c = ropeCols[r];
      // Near (+Z) ropes intentionally omitted to keep both boxers visible.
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

  /* ---------------- ceiling truss + light rig ----------------
     The beams hang over the ring with two rows of lamps, and each lamp drops a
     soft translucent shaft onto the canvas. The shafts are plain additive
     cones (no post-processing), so the cost is a handful of transparent
     triangles that a phone draws in well under a millisecond. */
  function buildCeiling(scene) {
    var g = new THREE.Group();
    var steel = mat('#2b3444', { m: .55, r: .45 });

    var braceTex = canvasTex(256, 64, function (c, w, h) {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = '#39445a'; c.lineWidth = 7; c.lineCap = 'round';
      for (var i = 0; i < 2; i++) {
        var x0 = i * w / 2;
        c.beginPath(); c.moveTo(x0 + 3, 4); c.lineTo(x0 + w / 2 - 3, h - 4); c.stroke();
        c.beginPath(); c.moveTo(x0 + w / 2 - 3, 4); c.lineTo(x0 + 3, h - 4); c.stroke();
      }
      c.fillStyle = '#39445a'; c.fillRect(0, 2, w, 5); c.fillRect(0, h - 7, w, 5);
    }, [10, 1]);
    var latticeMat = new THREE.MeshBasicMaterial({ map: braceTex, transparent: true, opacity: 0.92,
      side: THREE.DoubleSide, depthWrite: false });

    var beamZ = [-4.6, 0.0, 4.6];
    beamZ.forEach(function (z) {
      [7.42, 8.05].forEach(function (y) {
        var chord = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.09, 0.09), steel);
        chord.position.set(0, y, z); g.add(chord);
      });
      var web = new THREE.Mesh(new THREE.PlaneGeometry(19.5, 0.63), latticeMat);
      web.position.set(0, 7.74, z); g.add(web);
    });
    // cross beams join the three rows
    [-9.2, -3.1, 3.1, 9.2].forEach(function (x) {
      var cross = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 9.2), steel);
      cross.position.set(x, 8.05, 0); g.add(cross);
    });

    // lamp fixtures over the ring + their shafts
    var lampPts = [[-2.5, -2.0], [2.5, -2.0], [-2.5, 2.2], [2.5, 2.2]];
    lampPts.forEach(function (pt, i) {
      var x = pt[0], z = pt[1];
      var yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 8), steel);
      yoke.position.set(x, 7.30, z); g.add(yoke);
      var body = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.40, 0.52, 14, 1, true), mat('#1b2029', { m: .5, r: .4 }));
      body.position.set(x, 7.02, z); g.add(body);
      var lens = new THREE.Mesh(new THREE.CircleGeometry(0.29, 16), new THREE.MeshBasicMaterial({ color: '#fff3d0' }));
      lens.rotation.x = Math.PI / 2; lens.position.set(x, 6.76, z); g.add(lens);
      // the shaft: wide at the canvas, narrow at the lamp
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 1.55, 6.7, 18, 1, true), new THREE.MeshBasicMaterial({
        color: '#ffe9bc', transparent: true, opacity: 0.040, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide
      }));
      shaft.position.set(x, 3.4, z);
      shaft.userData.beam = true;
      shaft.userData.baseOpacity = 0.042;
      g.add(shaft);
      // pool of light where the shaft meets the canvas
      var pool = new THREE.Mesh(new THREE.CircleGeometry(1.2, 24), new THREE.MeshBasicMaterial({
        color: '#ffe7b0', transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.006, z);
      g.add(pool);
    });
    scene.add(g);
    g.userData.ceiling = true;
    return g;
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
  /* The stance itself is defined once, in boxer.js, together with the feet:
     the home preview and the thumbnails use the same numbers, so the fighter a
     player picks is the fighter that steps into the ring. */
  var GUARD = (window.FPBOXER && window.FPBOXER.stance) || {
    L: { elev: -68, azim: -6, bend: -34, armTwist: 6, roll: 0, snap: 0, cock: 0 },
    R: { elev: -80, azim: 26, bend: -115, armTwist: -15, roll: 0, snap: 0, cock: 0 }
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
      armTwist: lerp(base.armTwist || 0, over.armTwist || 0, k),
      roll: lerp(base.roll || 0, over.roll || 0, k),
      snap: lerp(base.snap || 0, over.snap || 0, k),
      cock: lerp(base.cock || 0, over.cock || 0, k)
    };
  }
  function A(elev, azim, bend, roll, snap, cock) {
    return { elev: elev, azim: azim, bend: bend, roll: roll || 0, snap: snap || 0, cock: cock || 0 };
  }
  /* The tightest guard: a few degrees lower, elbows squeezed toward the
     centre line, forearm folded a little harder — the gloves close over the
     chin. Used for a blocked punch, a slip and the cover hand of a punch. */
  function tightGuard(side) {
    var g = GUARD[side];
    return A(g.elev - 3, (g.azim || 0) * 1.2, (g.bend || 0) - 6);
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

  /* The boxers are skinned: every pose the choreography produces is handed to
     the rig, which turns the arm directions and body channels into bone
     rotations and keeps both feet planted. */
  function buildFighter(id, gloveHex) {
    if (!(window.FPBOXER && window.FPBOXER.ready())) return null;
    return window.FPBOXER.build(id, gloveHex);
  }
  function applyPose(f, p) {
    if (!f || !f.userData || !f.userData.ready) return;
    window.FPBOXER.applyPose(f, p);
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
  var scene, renderer, CAM, keyLight, venue, stands, leftF, rightF, fx, refF;
  var ready = false, frames = 0;
  var camPos = new V3(0, 1.78, 3.62), camLook = new V3(0, 1.38, 0.10), camFov = 65;
  var wantPos = new V3(0, 1.78, 3.62), wantLook = new V3(0, 1.38, 0.10), wantFov = 65;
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
    buildCeiling(scene);
    venue = buildRing(scene);
    stands = buildStands(scene);
    venue.userData.screen = stands.userData.screen;
    fx = new Fx(scene);

    resize();
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentNode || canvas);

    /* the boxers are a real skinned GLB: the ring goes up first, they walk in
       as soon as the model is decoded (Draco + WebP, about 1 MB) */
    window.FPBOXER.load(function (g, err) {
      if (err) { window.FP3D.error = 'model'; }
      leftF = buildFighter('red', '#e33942');
      rightF = buildFighter('gold', '#e4ae30');
      if (leftF) scene.add(leftF);
      if (rightF) scene.add(rightF);
      /* the third man: same rig, striped shirt, no gloves */
      try { refF = window.FPBOXER.buildCrew ? window.FPBOXER.buildCrew() : null; } catch (e) { refF = null; }
      if (refF) scene.add(refF);
      pv.id = null; pv.fighter = null;
      ready = true;
      window.FP3D.ready = true;
      /* the home grid and the preview show this same model, not 2D art */
      setTimeout(makeThumbs, 30);
      requestAnimationFrame(frame);
    });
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
      if (leftF) scene.remove(leftF);
      leftF = buildFighter(lf, m.__3d.leftGlove);
      if (leftF) scene.add(leftF);
    }
    if (rf !== rightF.userData.id || rightF.userData.gloveHex!==m.__3d.rightGlove) {
      if (rightF) scene.remove(rightF);
      rightF = buildFighter(rf, m.__3d.rightGlove);
      if (rightF) scene.add(rightF);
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

  /* ---------------- choreography ----------------
     The two fighters stand a long step apart (1.80 m), the distance in the
     reference photo: each man's lead foot on the centre circle and his rear
     foot outside it. The air between them is what makes the guard read as two
     separate silhouettes with both arms visible; the punch closes it by
     stepping in, and the contact reach only aims, it never walks him through
     the other man. Every pose below is built on these two spots, so the whole
     exchange moves with them. */
  var BASE_L = { x: -0.90, z: 0.84 }, BASE_R = { x: 0.90, z: 0.84 };
  /* The guard faces the other man, but only so far: square him up completely
     and his chest turns away from the camera, the near arm hides the far one
     and every punch shows his back. At ~49 degrees off the camera axis both
     fighters read as facing each other while the chest, both shoulders and
     both gloves stay in view — the stance in the reference photo. The head
     turns the rest of the way, eyes on the other man. */
  var GUARD_YAW = 0.85;
  /* Fallback step for a punch with no baked take to carry it (the clip owns
     the lunge when it plays). Lead hand leans in, rear hand travels further. */
  var LUNGE = { L: 0.28, R: 0.30 };
  /* A few degrees of pivot as each hand fires, both toward the camera: the
     chest stays open instead of turning its back into shot. */
  var TURN = { L: -0.10, R: -0.10 };
  /* how far the head turns off the chest line to keep the eyes on the other
     man when the body is opened toward the camera */
  var HEAD_TURN = 0.26;
  /* How far the body travels from the guard spot toward the other man by the
     contact frame; a take that already lunges this far needs no help from the
     step. With the guard opened to 1.80 m this is most of a stride — the man
     steps in to land, and the contact reach tops up whatever his own arm
     length still leaves short. */
  var STEP_IN = 0.62;
  /* How much of the glove reaches past the wrist bone: aim the wrist at the
     chin and the fist's own length would pass through the face, so the aim is
     held back by this much. */
  var GLOVE_STANDOFF = 0.24;
  /* How deep a head runs around its bone, used by the face-gap probe. */
  var HEAD_R = 0.105;
  /* The closest the two bodies may come at a contact frame, in metres of air
     between the nearest pair of joints (head / chest / hips, each treated as
     the ball its build implies). A punch may close the distance until the
     glove's leather reaches the chin, but never until the men are inside one
     another — that is the fault this whole pass exists to remove. */
  var BODY_CLEAR = 0.02;
  /* The knocked-out body still sits a hair under the canvas once the standing
     crouch is off (measured with FP3D.ground), so it gets this much clearance
     to lie on the mat rather than in it. */
  var KO_LIFT = 0.008;
  /* How far each build's shoulder/back settles under the canvas once the
     knockdown take comes to rest (measured with FP3D.ground on the settled
     body). The heavyweight needs a real lift; the other three a whisker. */
  var KO_SINK = { red: 0, speed: 0, gold: 0, power: 0.076 };

  /* Idle / guard: breathing, a slow weight shift, the boxing bounce, guard
     hands that float instead of being welded in place, and eyes on the other
     fighter. Every fighter runs it at a different phase so they never move as
     one block. */
  function idlePose(t, ph, base, yaw, dir) {
    var breath = Math.sin(t * 1.85 + ph);
    var shift = Math.sin(t * 0.58 + ph * 1.7);
    var bounce = Math.abs(Math.sin(t * 2.2 + ph));     // small boxing step / knee pump
    var weave = Math.sin(t * 0.62 + ph * 1.3);         // slow slip: head and shoulders roll
    var twitch = Math.sin(t * 1.1 + ph * 2.3);
    return {
      x: base.x, y: 0, z: base.z, yaw: yaw,
      bob: -0.012 + 0.016 * bounce,
      sway: shift * 0.026 + weave * 0.016,
      dip: 0.060 + 0.010 * (1 - bounce),               // knees bent, weight down
      hipTwist: -shift * 0.05,
      spineTwist: -shift * 0.02,
      chestTwist: -shift * 0.03 + weave * 0.015,
      lean: 0.10,
      hipRoll: shift * 0.030,
      breath: breath,
      headPitch: 0.055 + 0.018 * twitch,               // chin down
      headYaw: dir * HEAD_TURN + shift * 0.04,
      headRoll: weave * 0.055,
      L: {
        elev: GUARD.L.elev + Math.sin(t * 1.5 + ph) * 1.4,
        azim: GUARD.L.azim + Math.cos(t * 1.2 + ph) * 1.6,
        bend: GUARD.L.bend + Math.sin(t * 1.05 + ph) * 2.8,
        armTwist: (GUARD.L.armTwist || 0) + Math.sin(t * 0.9 + ph) * 1.0
      },
      R: {
        elev: GUARD.R.elev + Math.sin(t * 1.5 + ph + 1.9) * 1.4,
        azim: GUARD.R.azim + Math.cos(t * 1.2 + ph + 1.9) * 1.6,
        bend: GUARD.R.bend + Math.sin(t * 1.05 + ph + 1.9) * 2.8,
        armTwist: (GUARD.R.armTwist || 0) + Math.sin(t * 0.9 + ph + 1.9) * 1.0
      },
      shrugL: 0.10 + breath * 0.035,
      shrugR: 0.10 + breath * 0.035,
      heelL: 0.0, heelR: Math.max(0, Math.sin(t * 2.2 + ph)) * 0.06,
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
    /* the hit rocks him back, away from the punch: leaning into it would put
       his chest where the glove already is */
    def.x += dir * .11 * k;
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
    // gloves clamp together in front of the face, elbows squeeze to the ribs
    def.L = mixArm(def.L, tightGuard('L'), k);
    def.R = mixArm(def.R, tightGuard('R'), k);
    def.dip += .04 * k; def.lean += .03 * k;
    def.x -= dir * .06 * k; def.z += .03 * k;
    def.shrugL += .07 * k; def.shrugR += .07 * k;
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
    def.L = mixArm(def.L, tightGuard('L'), k * .5);
    def.R = mixArm(def.R, tightGuard('R'), k * .5);
  }

  function applyVictory(win, p, dir) {
    var c = easeOut3(clamp(p / .45, 0, 1));
    var pump = Math.sin(clamp((p - .35) / .5, 0, 1) * Math.PI * 3);
    var hop = Math.max(0, Math.sin(clamp((p - .2) / .45, 0, 1) * Math.PI * 2));
    win.yaw -= dir * .22 * c;                 // square up to the camera
    win.bob = 0.05 * hop * (1 - c * .4) - .01;
    win.lean = -0.10 * c + 0.02;
    win.dip = .02;
    win.shrugL = .16 * c; win.shrugR = .16 * c;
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

    var poseL = idlePose(t, 0, BASE_L, GUARD_YAW, 1);
    var poseR = idlePose(t, 2.6, BASE_R, -GUARD_YAW, -1);
    var attackSide = -1, ko = false, strike = 0, hitP = 0;

    if (!leftF || !rightF) return { p: 0, attackSide: -1, ko: false, strike: 0 };
    leftF.userData.arms.L.mark.visible = false; leftF.userData.arms.R.mark.visible = false;
    rightF.userData.arms.L.mark.visible = false; rightF.userData.arms.R.mark.visible = false;
    /* a held KO / victory clip belongs to the result screen; release it as
       soon as the scene moves on so nobody starts the next round on the mat */
    if (!m || v.kind !== 'end') {
      [leftF, rightF].forEach(function (f) {
        var u = f && f.userData;
        if (u && u.current && u.current.__hold) window.FPBOXER.stop(f, 0.2);
      });
    }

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

      // hand the punch to the Mixamo layer: the clip's contact frame is lined
      // up with the choreography's contact at p = .38
      var atkF = isLeft ? leftF : rightF;
      var clipRole = v.idx === 0 ? 'jab_' + side : v.idx === 1 ? 'straight_' + side
        : v.idx === 2 ? 'hook_' + side : v.idx === 3 ? 'upper_' + side : 'special_LR';
      // only the quick jab exists for the left hand alone: the right-hand jab
      // is the same clip played mirrored (AnimationMixer tracks mirrored at
      // build time by boxer.js)
      var clipMirror = v.idx === 0 && side === 'R';
      if (clipMirror) clipRole = 'jab_L';
      if (window.FPBOXER && window.FPBOXER.hasClip && window.FPBOXER.hasClip(clipRole)) {
        var clipKey = 'punch' + (v.t || 0) + (clipMirror ? 'm' : '');
        if (atkF.userData.__clipKey !== clipKey) {
          atkF.userData.__clipKey = clipKey;
          window.FPBOXER.play(atkF, clipRole, { alignTo: 0.38 * punchDur, mirror: clipMirror });
        }
      }

      /* The defender's own Mixamo layer. A landed punch gets a graded hit
         reaction — light head snap on the jab, a hard one on the straight and
         the hook, an uppercut to the face under the rising punches and a fold
         of the body under the heavyweight's smash — started early enough that
         the take's own impact beat lands on the glove's arrival at p = .38.
         A defence that read the hand right sets the guard (block) or slips
         (dodge) from the start of the punch, so its deepest beat is on the
         same frame. */
      var defF = isLeft ? rightF : leftF;
      var reactRole = null, guardRole = null;
      if (v.hit) {
        if (v.idx === 3) reactRole = 'hit_face';
        else if (v.idx === 4) reactRole = atkId === 'power' ? 'hit_body' : (atkId === 'red' ? 'hit_face' : 'hit_head_hard');
        else if (v.idx === 2 || v.idx === 1) reactRole = 'hit_head_hard';
        else reactRole = 'hit_head';
      } else {
        guardRole = v.idx % 2 === 0 ? 'block' : 'dodge';
      }
      if (defF && window.FPBOXER && window.FPBOXER.clipMeta) {
        var du = defF.userData;
        if (reactRole && window.FPBOXER.hasClip(reactRole)) {
          var rm = window.FPBOXER.clipMeta(reactRole);
          var rKey = 'rx' + (v.t || 0);
          var lead = Math.max(0, (rm.contact - rm.start) / (rm.rate || 1));
          /* p0 is the punch's progress (0..1), the lead is in seconds: the
             reaction has to start `lead` seconds before the glove lands, and
             the glove lands 0.38 * punchDur seconds into the punch */
          if (du.__clipKey !== rKey && p0 >= Math.max(0, contactP - lead / punchDur)) {
            du.__clipKey = rKey;
            window.FPBOXER.play(defF, reactRole, { mirror: side === 'R', rate: 1 });
          }
        } else if (guardRole && window.FPBOXER.hasClip(guardRole)) {
          var gKey = 'gd' + (v.t || 0);
          if (du.__clipKey !== gKey) {
            du.__clipKey = gKey;
            window.FPBOXER.play(defF, guardRole, { alignTo: contactP * punchDur, mirror: side === 'R' });
          }
        }
      }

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
      atk[other] = mixArm(GUARD[other], tightGuard(other), cover * .85);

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
      // Close part of the guard gap smoothly at impact; the contact IK plays
      // out the last few centimetres. A baked take carries its own lunge in
      // the hips (30-47 cm), so when one is playing the analytic step only
      // adds a token shift — otherwise the two adds up and he walks through
      // the other man.
      var closeGap = smooth(clamp((p - .16) / .22, 0, 1)) * (1 - smooth(clamp((p - .46) / .30, 0, 1)));
      var clipStep = window.FPBOXER && window.FPBOXER.hasClip && window.FPBOXER.hasClip(clipRole);
      var stepIn = clipStep
        ? Math.max(0.02, STEP_IN - (window.FPBOXER.clipLunge ? window.FPBOXER.clipLunge(clipRole) : 0))
        : bd.step * .72 + (LUNGE[side] || .20);
      atk.x += dir * (bd.step * .12 + stepIn * closeGap);
      // Rear hand: the torso turns over the planted foot so the far shoulder
      // comes through the punch; lead hand: a small counter-turn keeps the
      // chest open to the camera instead of square-on.
      atk.yaw += dir * TURN[side] * closeGap;
      atk.z += bd.step * .38;
      atk.headPitch += bdChest.head;
      atk.headYaw += bdChest.headYaw;
      atk.shrugL += (side === 'L' ? .10 : .03) * Math.min(1, cover + .4);
      atk.shrugR += (side === 'R' ? .10 : .03) * Math.min(1, cover + .4);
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
      mark.scale.setScalar(19 + 5 * strike);
    } else if (m && v.kind === 'end') {
      var w = v.winner;
      if (!v.__burst) { v.__burst = true; flashBurst(v.ko ? 2400 : 1500); }
      if (v.ko) {
        ko = true;
        var lose = w === 0 ? poseR : poseL;
        var winF = w === 0 ? poseL : poseR;
        var loseF = w === 0 ? rightF : leftF;
        var winObj = w === 0 ? leftF : rightF;
        var koKey = 'ko' + (v.t || 0);
        var koClip = false;
        if (window.FPBOXER && window.FPBOXER.hasClip && window.FPBOXER.hasClip('knockdown')
            && loseF.userData.__clipKey !== koKey) {
          loseF.userData.__clipKey = koKey;
          koClip = window.FPBOXER.play(loseF, 'knockdown', { rate: 1.35, hold: true });
        }
        if (koClip) {
          // the clip carries the fall; keep the ground move small so it does
          // not double up with the baked hips motion
          var fk = clamp((p - .05) / .40, 0, 1);
          lose.x -= (w === 0 ? -1 : 1) * .16 * fk;
          lose.z += .05 * fk;
          lose.tilt = 0; lose.roll = 0;
          lose.squint = 1;
          /* he is not crouching any more, and the baked hips settle lower than
             the canvas: without this the whole body lay buried in the mat with
             only a sliver of shoulder above it. The standing crouch fades out
             and the body is lifted as the fall comes down (not at the bell, so
             he does not pop up before he drops), and he comes to rest ON the
             canvas. */
          var koK = smooth(clamp((p - .10) / .75, 0, 1));
          lose.dip *= (1 - koK);
          lose.y += KO_LIFT * koK;
          lose.y += (KO_SINK[loseF.userData.id] || 0) * koK;
        } else {
          applyKO(lose, p, w === 0 ? -1 : 1);
        }
        // the winner celebrates with the Mixamo take, then keeps the
        // celebration idling until the result screen takes over
        var vicKey = 'vic' + (v.t || 0);
        var winU = winObj.userData;
        if (window.FPBOXER && window.FPBOXER.hasClip && window.FPBOXER.hasClip('victory')) {
          if (winU.__clipKey !== vicKey) {
            winU.__clipKey = vicKey;
            window.FPBOXER.play(winObj, 'victory', { hold: true, rate: 1.0 });
          } else if (winU.current && winU.clipDef && winU.clipDef.role === 'victory'
                     && winU.current.time >= winU.clipDef.duration - 0.03
                     && window.FPBOXER.hasClip('victory_idle')) {
            window.FPBOXER.play(winObj, 'victory_idle', { loop: true, hold: true, fadeIn: 0.22 });
          }
          winF.headPitch = 0.06;
          winF.squint = 0;
        } else {
          applyVictory(winF, p, w === 0 ? 1 : -1);
          winF.headPitch = lerp(.16, .30, clamp((p - .5) / .3, 0, 1));  // looks down at the KO
        }
      } else {
        var vicKey2 = 'vic' + (v.t || 0);
        var winF2 = w === 0 ? poseL : poseR;
        var winObj = w === 0 ? leftF : rightF;
        if (window.FPBOXER && window.FPBOXER.hasClip && window.FPBOXER.hasClip('victory')) {
          var wu2 = winObj.userData;
          if (wu2.__clipKey !== vicKey2) {
            wu2.__clipKey = vicKey2;
            window.FPBOXER.play(winObj, 'victory', { hold: true, rate: 1.0 });
          } else if (wu2.current && wu2.clipDef && wu2.clipDef.role === 'victory'
                     && wu2.current.time >= wu2.clipDef.duration - 0.03
                     && window.FPBOXER.hasClip('victory_idle')) {
            window.FPBOXER.play(winObj, 'victory_idle', { loop: true, hold: true, fadeIn: 0.22 });
          }
          winF2.headPitch = 0.06;
        } else {
          applyVictory(winF2, p, w === 0 ? 1 : -1);
        }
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
    if (m && v.kind === 'punch') contactReach(v, p);

    refereePose(st, { p: p });

    return { p: p, attackSide: attackSide, ko: ko, strike: strike };
  }

  /* Glove-to-chin reach at the contact beat: aim the punching arm at the
     defender's chin (or his glove, on a blocked punch) and let the whole body
     shift the last few centimetres. Called from the pose pass and again from
     the still hook, so a screenshot lands where play does. */
  function contactReach(v, p) {
    var isL = v.attack === 0;
    var sSide = v.side === 'R' ? 'R' : 'L';
    var attacker = isL ? leftF : rightF, defender = isL ? rightF : leftF;
    if (!attacker || !defender) return;
    /* The aim ramps in with the step rather than starting on the impact
       frame: the last half metre used to arrive in a single frame, which read
       as a teleport across the ring instead of a man stepping into the punch. */
    var mix = smooth(clamp((p - .20) / .16, 0, 1)) * (1 - smooth(clamp((p - .50) / .18, 0, 1)));
    if (mix <= 0) return;
    var armRef = attacker.userData.arms[sSide];
    var target = new V3();
    (v.hit ? defender.userData.head : defender.userData.arms[sSide].glove).getWorldPosition(target);
    if (v.hit) target.y -= .11;
    target.x -= (isL ? .10 : -.10);
    /* The fist sits this far past the wrist bone (gloveGeometry: the ball is
       centred 0.166 m up the hand with a 0.11 m radius). Aim the wrist at the
       chin and the whole glove passes through the face; hold it back by the
       fist's own length along the line the arm comes in on and the glove's
       leading edge just meets the chin and the guard in front of it. */
    var sh = new V3();
    attacker.userData.arms[sSide].shoulder.getWorldPosition(sh);
    var aim = target.clone().sub(sh);
    var aimLen = aim.length() || 1;
    target.addScaledVector(aim, -GLOVE_STANDOFF / aimLen);
    /* How far he may still walk in: as far as the glove needs, but never so
       far that the two bodies meet. Measured from the spot the choreography
       gave him, before the reach has moved him. */
    if (window.FPBOXER && window.FPBOXER.resetReach) window.FPBOXER.resetReach(attacker);
    var room = bodyClearance(attacker, defender) - BODY_CLEAR - 0.01;
    var maxShift = clamp(room, 0, 0.95);
    var face = null;
    if (v.hit) {
      var hp = new V3(); defender.userData.head.getWorldPosition(hp);
      hp.y -= .11;
      face = { point: hp, radius: (defender.userData.headR || HEAD_R) };
    }
    reachContact(attacker, armRef, target, mix * (v.hit ? 1 : .8), maxShift, face);
  }

  /* ---------------- the third man in the ring ----------------
     Same Grab3D rig in a striped shirt and black trousers, standing on the far
     side of the ring where he is behind both fighters from the camera. He
     watches the exchange and steps in for the count, or puts the winner's arm
     up on a decision. The legs are driven by the pose channels (legFree) so he
     can walk instead of sliding with both feet planted. */
  var REF_HOME = { x: 0, z: -2.55 };
  var refSpot = { x: REF_HOME.x, z: REF_HOME.z };

  function refereePose(st, info) {
    if (!refF) return;
    var v = st.v || {}, t = st.now / 1000, p = info.p || 0;
    var pose = {
      x: refSpot.x, y: 0, z: refSpot.z, yaw: 0, bob: 0, dip: 0.035, lean: 0.03, sway: 0,
      L: { elev: -66, azim: -24, bend: -72, armTwist: 8 },
      R: { elev: -66, azim: 24, bend: -72, armTwist: -8 },
      headPitch: 0.12, headYaw: 0, shrugL: .04, shrugR: .04, legFree: false
    };
    var walk = 0, count = 0, raiseK = 0, raiseSide = 0;

    if (v.kind === 'punch') {
      // following the exchange: head and shoulders turn to the man throwing
      var att = v.attack === 0 ? -1 : 1;
      pose.headYaw = att * 0.34;
      pose.headPitch = 0.13;
      pose.sway = att * 0.018;
      pose.lean = 0.03 + 0.02 * Math.sin(t * 2.1);
    } else if (v.kind === 'intro') {
      pose.headYaw = 0.16 * Math.sin(t * 1.3);
      pose.headPitch = 0.06;
    } else if (v.kind === 'end') {
      var winSide = v.winner === 1 ? 1 : -1;       // screen-right fighter = +1
      if (v.ko) {
        var loseObj = v.winner === 1 ? leftF : rightF;
        var lp = loseObj && loseObj.userData && loseObj.userData.motion.position;
        var k = smooth(clamp((p - 0.02) / 0.38, 0, 1));
        refSpot.x = lerp(REF_HOME.x, (lp ? lp.x : 0) * 0.9, k);
        refSpot.z = lerp(REF_HOME.z, (lp ? lp.z : 0.9) - 1.05, k);
        walk = (1 - k) * clamp(p / 0.12, 0, 1);
        var bendK = smooth(clamp((p - 0.40) / 0.22, 0, 1));
        pose.lean = 0.03 + 0.40 * bendK;
        pose.dip = 0.035 + 0.10 * bendK;
        pose.headPitch = 0.12 + 0.46 * bendK;
        pose.headYaw = 0;
        count = smooth(clamp((p - 0.46) / 0.12, 0, 1));
      } else {
        var k2 = smooth(clamp((p - 0.06) / 0.36, 0, 1));
        refSpot.x = lerp(REF_HOME.x, winSide * 0.42, k2);
        refSpot.z = lerp(REF_HOME.z, 0.05, k2);
        walk = (1 - k2) * clamp(p / 0.12, 0, 1);
        raiseK = smooth(clamp((p - 0.42) / 0.26, 0, 1));
        raiseSide = winSide;
        pose.headYaw = winSide * 0.30 * raiseK;
        pose.headPitch = 0.02;
      }
    } else {
      refSpot.x = lerp(refSpot.x, REF_HOME.x, 0.05);
      refSpot.z = lerp(refSpot.z, REF_HOME.z, 0.05);
      pose.headYaw = 0.10 * Math.sin(t * 0.9);
    }
    pose.x = refSpot.x; pose.z = refSpot.z;

    /* walk cycle: the legs are free of the foot IK while he moves */
    if (walk > 0.02) {
      var stride = Math.sin(t * 8.4) * walk;
      pose.legFree = true;
      pose.legL = stride * 0.5; pose.legR = -stride * 0.5;
      pose.kneeL = Math.max(0, stride) * 0.32; pose.kneeR = Math.max(0, -stride) * 0.32;
      pose.heelL = Math.max(0, -stride) * 0.12; pose.heelR = Math.max(0, stride) * 0.12;
      pose.bob = Math.abs(stride) * 0.035;
      pose.hipTwist = stride * 0.08;
      pose.L = mixArm(pose.L, A(-58, 26, -40), 0.5 + 0.5 * stride);
      pose.R = mixArm(pose.R, A(-58, -26, -40), 0.5 - 0.5 * stride);
    }
    /* 10-count: the left hand braces on the knee, the right chops down */
    if (count > 0.02) {
      var chop = Math.abs(Math.sin(t * 5.4));
      pose.L = mixArm(pose.L, A(-78, -14, -30), count);
      pose.R = mixArm(pose.R, A(lerp(-44, 6, chop), -12, lerp(-10, -40, chop)), count);
    }
    /* decision: the arm on the winner's side goes up */
    if (raiseK > 0.02) {
      var armSide = raiseSide < 0 ? 'R' : 'L';   // his right hand is on screen-left
      pose[armSide] = mixArm(pose[armSide], A(58, armSide === 'L' ? 22 : -22, -16), raiseK);
      if (armSide === 'L') pose.R = mixArm(pose.R, A(-72, -22, -54), raiseK * 0.6);
      else pose.L = mixArm(pose.L, A(-72, 22, -54), raiseK * 0.6);
    }

    applyPose(refF, pose);
  }

  function bodyClearance(attacker, defender) {
    var a = attacker.userData, d = defender.userData;
    if (!a || !d || !a.ready || !d.ready) return 9;
    var keys = ['head', 'chest', 'hips'], A = {}, B = {}, v = new V3();
    keys.forEach(function (k) {
      if (a[k]) { a[k].getWorldPosition(v); A[k] = { x: v.x, y: v.y, z: v.z, r: (a.bodyR && a.bodyR[k]) || 0.15 }; }
      if (d[k]) { d[k].getWorldPosition(v); B[k] = { x: v.x, y: v.y, z: v.z, r: (d.bodyR && d.bodyR[k]) || 0.15 }; }
    });
    var best = 9;
    keys.forEach(function (k) {
      keys.forEach(function (l) {
        if (!A[k] || !B[l]) return;
        var gap = Math.hypot(A[k].x - B[l].x, A[k].y - B[l].y, A[k].z - B[l].z) - A[k].r - B[l].r;
        if (gap < best) best = gap;
      });
    });
    return best;
  }

  function reachContact(f, arm, target, weight, maxShift, face) {
    if (!f || !f.userData || !f.userData.ready) return;
    window.FPBOXER.reach(f, arm, target, weight, maxShift, face);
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
    wantPos.set(0, 1.78, 3.62);
    wantLook.set(0, 1.38, 0.10);
    wantFov = 65;
    if (m && v.kind === 'intro') {
      var k = smooth(p / 0.9);
      wantPos.set(0, 2.25 - 0.45 * k, 6.5 - 2.7 * k);
      wantLook.set(0, 1.68 - 0.28 * k, 0.1);
    } else if (m && v.kind === 'punch') {
      /* Stay back far enough to keep BOTH men in frame: closing in on the
         thrower's shoulder turned his back into the picture and hid the hand
         the player is meant to read. The swing toward his side is kept small. */
      var side = v.attack === 0 ? -1 : 1;
      var punchK = clamp((p - .10) / .22, 0, 1) * (1 - clamp((p - .70) / .25, 0, 1));
      wantPos.set(side * (0.08 + 0.10 * punchK), 1.76 - .02 * punchK, 3.86 - 0.06 * punchK);
      wantLook.set(side * 0.02, 1.34, 0.20);
      wantFov = 63 - 1 * punchK;
      if (v.idx === 4) { wantPos.set(side * 0.14, 1.70, 3.52); wantFov = 60; }
    } else if (m && v.kind === 'end') {
      wantPos.set(0, 1.60, 3.38);
      wantLook.set(0, 1.14, 0.30);
      wantFov = 65;
    } else if (m && v.kind === 'break') {
      wantPos.set(0, 1.93, 4.12);
    }
    if(st.G && st.G.motion==='reduce'){wantPos.set(0,1.95,4.8);wantLook.set(0,1.46,.4);wantFov=74;}
    // shake / zoom from the replay
    var shake = 0;
    if (st.G?.motion!=='reduce' && v.shakeUntil > t) shake = (v.shakeMag || 0) * (1 - (t - v.shakeFrom) / 240) * 0.03;
    if (st.G?.motion!=='reduce' && v.zoomUntil > t) {
      var zk = (v.zoomMag || 0) * (1 - (t - v.zoomFrom) / 300);
      wantPos.z -= zk * 10; wantFov -= zk * 22;
    }
    /* Preserve horizontal framing on tall/narrow phone viewports — but only
       as far as the two fighters need: the old 0.86 constant pulled the camera
       so far back on a phone that the boxers shrank to a quarter of the frame
       and the punches looked like they were swung through empty air. */
    var fit = clamp(0.58 / Math.max(0.28, CAM.aspect), 1, 1.38);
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
      if (o.userData && o.userData.beam) {
        var b = o.userData.baseOpacity == null ? 0.045 : o.userData.baseOpacity;
        o.material.opacity = b + b * 0.28 * Math.abs(Math.sin(t * 0.7 + o.position.x));
      }
    });
    // camera flashes: each one fires on its own countdown, then fades fast.
    // A KO or a win raises a burst, so the stands sparkle at the moment that
    // matters instead of twinkling at the same rate all match.
    var st = stands && stands.userData.flashState;
    var burst = !!stands && stands.userData.burstUntil > performance.now();
    if (st) {
      var col = st.col, pos = st.pos;
      for (var i = 0; i < st.n; i++) {
        st.life[i] -= 0.016;
        var v = 0;
        if (burst && st.life[i] > 0.35 && Math.random() < 0.10) st.life[i] = 0.0;
        if (st.life[i] <= 0) {
          st.reseed(i);
          st.life[i] = st.seed[i] * (burst ? 0.30 : 1);
        }
        var since = st.seed[i] - st.life[i];
        if (since < 0.18) v = 1 - since / 0.18;
        col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.02;
      }
      stands.userData.flashes.geometry.attributes.color.needsUpdate = true;
      stands.userData.flashes.geometry.attributes.position.needsUpdate = true;
    }
  }

  /* the stands fire a few extra flashes for a moment (KO / win) */
  function flashBurst(ms) {
    if (!stands) return;
    stands.userData.burstUntil = performance.now() + (ms || 1600);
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
    pv.cam = new THREE.PerspectiveCamera(30, canvas.width / canvas.height, 0.1, 30);
    pv.cam.position.set(0.52, 1.30, 3.55);
    pv.cam.lookAt(0, 0.94, 0);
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
      if (!pv.fighter) { pv.id = null; return; }
      applyPose(pv.fighter, {
        x: 0, y: 0.02, z: 0, yaw: 0.30, bob: 0, dip: 0.05,
        L: Object.assign({}, GUARD.L), R: Object.assign({}, GUARD.R),
        lean: 0.09, headPitch: 0.10, headYaw: 0.10, hipTwist: 0.03, chestTwist: 0.02,
        shrugL: 0.11, shrugR: 0.11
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

  /* ---------------- home thumbnails ---------------- */
  var thumbs = {}, thumbTries = 0;
  function makeThumbs() {
    var ids = ['red', 'speed', 'power', 'gold'], pal = ['#e33942', '#3479eb', '#26a45f', '#e4ae30'];
    try { ids = (window.FPG && window.FPG.roster || []).map(function (r) { return r.id; }) || ids; } catch (e) {}
    var canvas = document.createElement('canvas');
    canvas.width = 200; canvas.height = 268;
    var r;
    try {
      r = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) { retryThumbs(); return; }
    r.setPixelRatio(2);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.14;
    var sc = new THREE.Scene();
    var cam = new THREE.PerspectiveCamera(29, canvas.width / canvas.height, 0.1, 30);
    cam.position.set(0.58, 1.30, 3.05);
    cam.lookAt(0, 0.95, 0);
    sc.add(new THREE.HemisphereLight(0xd6e7ff, 0x24314a, 1.8));
    var key = new THREE.DirectionalLight(0xffeccd, 2.5); key.position.set(2, 4, 3); sc.add(key);
    var rim = new THREE.DirectionalLight(0x5b93ff, 1.2); rim.position.set(-3, 2, -2); sc.add(rim);
    var floor = new THREE.Mesh(new THREE.CircleGeometry(0.95, 28), new THREE.MeshStandardMaterial({ color: '#15386c', roughness: 0.92 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; sc.add(floor);
    ids.forEach(function (fighterId, i) {
      var f = buildFighter(fighterId, pal[i] || '#e33942');
      if (!f) return;
      window.FPBOXER.poseForStill(f, 0);
      sc.add(f);
      sc.updateMatrixWorld(true);
      r.render(sc, cam);
      try { thumbs[fighterId] = canvas.toDataURL('image/png'); } catch (e) {}
      sc.remove(f);
    });
    try { r.dispose(); r.forceContextLoss(); } catch (e) {}
    window.FP3D.thumbs = thumbs;
    if (window.FP3D.onThumbs) { try { window.FP3D.onThumbs(thumbs); } catch (e) {} }
    if (Object.keys(thumbs).length < ids.length) retryThumbs();
  }
  /* a device that could not build a second WebGL context at boot (or ran out
     of memory decoding the model) gets a couple more tries instead of an
     empty roster */
  function retryThumbs() {
    if (thumbTries >= 3) return;
    thumbTries++;
    setTimeout(makeThumbs, 700 * thumbTries);
  }

  /* ---------------- boot ---------------- */
  /* the page sets FP3D.onThumbs on the placeholder object before this module
     loads; keep it, so the roster repaints as soon as the thumbnails exist */
  var earlyOnThumbs = window.FP3D && window.FP3D.onThumbs;
  window.FP3D = {
    ready: false,
    error: null,
    stats: function () {
      return {
        ready: ready, frames: frames, error: window.FP3D.error,
        lost: renderer ? renderer.getContext().isContextLost() : true,
        drawCalls: renderer ? renderer.info.render.calls : 0,
        triangles: renderer ? renderer.info.render.triangles : 0,
        spectators: venue ? 1 : 0,
        referee: !!refF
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
    /* test hook: which Mixamo action each fighter is playing right now */
    clipState: function () {
      var one = function (f) {
        var u = f && f.userData;
        if (!u || !u.current) return null;
        return { role: u.clipDef && u.clipDef.role, time: Math.round(u.current.time * 1000) / 1000,
                 weight: Math.round(u.current.getEffectiveWeight() * 100) / 100 };
      };
      return { left: one(leftF), right: one(rightF) };
    },
    /* dev/test hook: park a Mixamo clip on one exact frame for a screenshot */
    poseClip: function (role, t, view, fighterId, gloveHex) {
      if (!ready || !window.FPBOXER || !window.FPBOXER.showClip) return false;
      if (window.__clipProbe) { try { scene.remove(window.__clipProbe); } catch (e) {} }
      if (leftF) leftF.visible = false;
      if (rightF) rightF.visible = false;
      var f = buildFighter(fighterId || 'red', gloveHex || '#e33942');
      if (!f) return false;
      f.position.set(BASE_L.x, 0, BASE_L.z);
      f.rotation.set(0, 0.22, 0);
      scene.add(f);
      window.__clipProbe = f;
      var ok = true;
      if (role === 'stance') { window.FPBOXER.poseForStill(f, 0); }
      else if (role === 'mirror_jab') { ok = window.FPBOXER.showClip(f, 'jab_L', t == null ? 0.62 : t, true); }
      else { ok = window.FPBOXER.showClip(f, role, t == null ? 0.5 : t, role === 'mirror_jab'); }
      f.updateMatrixWorld(true);
      var az = (view == null ? 55 : view) * Math.PI / 180;
      var cx = BASE_L.x + Math.sin(az) * 3.6, cz = BASE_L.z + Math.cos(az) * 3.6;
      CAM.position.set(cx, 1.42, cz);
      CAM.lookAt(BASE_L.x, 1.18, BASE_L.z);
      CAM.fov = 36; CAM.updateProjectionMatrix();
      scene.updateMatrixWorld(true);
      renderer.render(scene, CAM);
      return ok;
    },
    /* dev/test hook: read or set the guard geometry (spacing, facing, lunges
       and the two guard hands) so a capture run can compare candidates on one
       page load instead of one build each */
    tune: function (t) {
      if (t) {
        if (t.baseX != null) { BASE_L.x = -t.baseX; BASE_R.x = t.baseX; }
        if (t.z != null) { BASE_L.z = BASE_R.z = t.z; }
        if (t.yaw != null) GUARD_YAW = t.yaw;
        if (t.lungeL != null) LUNGE.L = t.lungeL;
        if (t.lungeR != null) LUNGE.R = t.lungeR;
        if (t.turnL != null) TURN.L = t.turnL;
        if (t.turnR != null) TURN.R = t.turnR;
        if (t.headTurn != null) HEAD_TURN = t.headTurn;
        ['L', 'R'].forEach(function (s) {
          var g = t['guard' + s];
          if (!g) return;
          ['elev', 'azim', 'bend', 'armTwist'].forEach(function (k) {
            if (g[k] != null) GUARD[s][k] = g[k];
          });
        });
      }
      return { baseX: BASE_L.x, z: BASE_L.z, yaw: GUARD_YAW, yawDeg: GUARD_YAW * 180 / Math.PI,
               lunge: { L: LUNGE.L, R: LUNGE.R }, turn: { L: TURN.L, R: TURN.R }, headTurn: HEAD_TURN,
               guard: { L: Object.assign({}, GUARD.L), R: Object.assign({}, GUARD.R) } };
    },
    /* test hook: draw a frozen replay pose so a screenshot is deterministic */
    freeze: function (v) {
      frozenVisual = v;
      if (v) {
        var st = { G: window.FPG, m: window.FPG.match, v: v, now: performance.now() };
        /* __t0 keeps the visual's start time fixed across repeated calls, so
           the replay advances with the clock and each call samples a later
           beat (the KO clip keeps playing instead of restarting) */
        st.v.t = v.__t0 != null ? v.__t0 : st.now - ((v.__p || 0.46) * 1000 * (v.d || 1));
        var info = poseBoxers(st, 0.016);
        /* park the Mixamo layer on an exact clip time too, so a frozen KO or
           victory is the frame that beat calls for and not the clip start.
           A punch has two takes on screen — the attacker's punch and the
           defender's reaction — so __clipTL / __clipTR park each side on its
           own beat and fall back to the single __clipT. */
        if (v.__clipT != null || v.__clipTL != null || v.__clipTR != null) {
          [[leftF, v.__clipTL], [rightF, v.__clipTR]].forEach(function (pair) {
            var f = pair[0];
            var clipT = pair[1] != null ? pair[1] : v.__clipT;
            if (clipT == null) return;
            var u = f && f.userData;
            if (!u || !u.current || !u.current.getClip) return;
            /* a fade-in still running would blend the take with the guard
               pose and move the glove a hand's width off the contact */
            if (u.current.stopFading) u.current.stopFading();
            if (u.current.setEffectiveWeight) u.current.setEffectiveWeight(1);
            u.current.time = Math.min(u.current.getClip().duration, Math.max(0, clipT));
            u.mixer.update(0);
          });
          /* the mixer writes the arms last: restore the contact reach so the
             still shows the glove where play puts it */
          if (v.kind === 'punch') {
            scene.updateMatrixWorld(true);
            contactReach(v, info.p);
          }

        }
        for (var i = 0; i < 24; i++) cameraFor(st, info.p);   // let the camera settle
        if (!v.__noFx) spawnImpact(st, info.p);
        fx.update(0.016);
        renderer.render(scene, CAM);
      }
    },
    unfreeze: function () { frozenVisual = null; },
    render: function () { if (ready && renderer) renderer.render(scene, CAM); },
    /* dev/test hook: park the camera somewhere and draw one frame */
    view: function (pos, look, fov) {
      if (!ready) return false;
      CAM.position.set(pos[0], pos[1], pos[2]);
      CAM.lookAt(look[0], look[1], look[2]);
      if (fov) CAM.fov = fov;
      CAM.updateProjectionMatrix();
      scene.updateMatrixWorld(true);
      renderer.render(scene, CAM);
      return true;
    },
    /* dev/test hook: one fighter's body-shape numbers (bone scales, the glove
       that has to fit them, and the world size it ends up with) */
    rig: function (id) {
      if (!ready) return null;
      var f = buildFighter(id || 'red', '#e33942');
      if (!f) return null;
      scene.add(f);
      scene.updateMatrixWorld(true);
      var u = f.userData, out = { id: id, bones: {}, glove: {}, gloveWorld: {} };
      ['Hips', 'Spine', 'Spine01', 'Spine02', 'LeftShoulder', 'LeftUpLeg', 'LeftLeg', 'neck', 'Head'].forEach(function (n) {
        if (u.bone[n]) out.bones[n] = [u.bone[n].scale.x, u.bone[n].scale.y, u.bone[n].scale.z];
      });
      ['L', 'R'].forEach(function (s) {
        var g = u.arms[s].glove;
        if (!g) return;
        out.glove[s] = [g.scale.x, g.scale.y, g.scale.z];
        var w = g.getWorldScale(new V3());
        out.gloveWorld[s] = [w.x, w.y, w.z];
      });
      var hv = new V3(); u.head.getWorldPosition(hv);
      out.headY = hv.y;
      scene.remove(f);
      return out;
    },
    /* dev/test hook: the four roster fighters standing in a row, for a
       like-for-like look at the body types */
    lineup: function () {
      if (!ready) return false;
      if (lineupGroup) { scene.remove(lineupGroup); lineupGroup = null; }
      if (leftF) leftF.visible = false;
      if (rightF) rightF.visible = false;
      if (refF) refF.visible = false;
      var ids = ['red', 'speed', 'power', 'gold'];
      var pal = { red: '#e33942', speed: '#3479eb', power: '#26a45f', gold: '#e4ae30' };
      lineupGroup = new THREE.Group();
      ids.forEach(function (id, i) {
        var f = buildFighter(id, pal[id]);
        if (!f) return;
        f.position.set((i - 1.5) * 1.02, 0, -0.8);
        f.rotation.y = 0.0;
        window.FPBOXER.poseForStill(f, 0);
        lineupGroup.add(f);
      });
      scene.add(lineupGroup);
      scene.updateMatrixWorld(true);
      renderer.render(scene, CAM);
      return true;
    },
    lineupHide: function () {
      if (lineupGroup) { scene.remove(lineupGroup); lineupGroup = null; }
      if (leftF) leftF.visible = true;
      if (rightF) rightF.visible = true;
      if (refF) refF.visible = true;
      return true;
    },
    /* test/service hook: stop the animation loop (logic keeps running) */
    pause: function () { paused = true; },
    resume: function () { paused = false; },
    cam: function () { return { pos: CAM.position.toArray(), look: camLook.toArray(), fov: CAM.fov, aspect: CAM.aspect }; },
    /* test hook: how far each fighter reaches below the mat (the canvas is
       y = 0). Samples the skinned vertices, so a fallen boxer that sinks into
       the mat is caught as a number instead of by eye. */
    ground: function () {
      if (!ready) return null;
      scene.updateMatrixWorld(true);
      function lowest(f) {
        if (!f || !f.userData || !f.userData.ready) return null;
        var mesh = null;
        f.traverse(function (o) { if (o.isSkinnedMesh && !mesh) mesh = o; });
        if (!mesh) return null;
        var pos = mesh.geometry.attributes.position;
        var v = new V3(), minY = Infinity, minAt = null, step = Math.max(1, Math.floor(pos.count / 4000));
        for (var i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i);
          mesh.applyBoneTransform(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          if (v.y < minY) { minY = v.y; minAt = [v.x, v.z]; }
        }
        var hips = new V3(); f.userData.hips.getWorldPosition(hips);
        var head = new V3(); f.userData.head.getWorldPosition(head);
        return { id: f.userData.id, minY: Math.round(minY * 1000) / 1000,
                 at: minAt && [Math.round(minAt[0] * 100) / 100, Math.round(minAt[1] * 100) / 100],
                 hipsY: Math.round(hips.y * 1000) / 1000, headY: Math.round(head.y * 1000) / 1000 };
      }
      return { left: lowest(leftF), right: lowest(rightF) };
    },
    /* test hook: drop any baked clip and hand the bones back to the
       analytic pose (used before a still so no fade-in leaks into it) */
    still: function () {
      [leftF, rightF].forEach(function (f) {
        if (f && window.FPBOXER && window.FPBOXER.stop) window.FPBOXER.stop(f, 0);
      });
      return true;
    },
    /* test hook: how close the punching glove's own surface comes to the
       defender's face. The glove is a mesh on the wrist, so the distance the
       contact aim actually has to work with is the mesh's, not the wrist
       bone's: 0 means the glove just touches the head, negative means it is
       pushed into it. */
    faceGap: function (attack, side) {
      if (!ready) return null;
      var att = attack === 0 ? leftF : rightF, dfn = attack === 0 ? rightF : leftF;
      if (!att || !dfn || !att.userData.ready) return null;
      var arm = att.userData.arms[side === 'R' ? 'R' : 'L'];
      var grp = arm.glove;
      if (!grp) return null;
      scene.updateMatrixWorld(true);
      var head = new V3(); dfn.userData.head.getWorldPosition(head);
      var mesh = null;
      grp.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) return null;
      var pos = mesh.geometry.attributes.position, v = new V3(), best = Infinity;
      var step = Math.max(1, Math.floor(pos.count / 1500));
      for (var i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        var d = v.distanceTo(head);
        if (d < best) best = d;
      }
      var wrist = new V3(); grp.getWorldPosition(wrist);
      return { gap: Math.round((best - (dfn.userData.headR || HEAD_R)) * 1000) / 1000,
               headToGlove: Math.round(best * 1000) / 1000,
               wristToHead: Math.round(wrist.distanceTo(head) * 1000) / 1000 };
    },
    /* test hook: which local side each labelled arm sits on, and where the
       gloves/head are in the world. Guards the "L is the left hand" rule. */
    anatomy: function () {
      if (!ready) return null;
      scene.updateMatrixWorld(true);
      function limb(f) {
        if (!f || !f.userData || !f.userData.ready) return null;
        var u = f.userData, out = { id: u.id };
        ['L', 'R'].forEach(function (s) {
          var arm = u.arms[s], v = new V3(), e2 = new V3(), sh = new V3();
          arm.glove.getWorldPosition(v);
          arm.elbow.getWorldPosition(e2);
          arm.shoulder.getWorldPosition(sh);
          var mk = new V3(); arm.mark.getWorldPosition(mk);
          var local = u.motion.worldToLocal(v.clone());
          out[s] = { localX: local.x, x: v.x, y: v.y, z: v.z, letter: arm.mark.userData.letter,
            elbow: [e2.x, e2.y, e2.z], shoulder: [sh.x, sh.y, sh.z],
            markVisible: arm.mark.visible, mark: [mk.x, mk.y, mk.z], gloveHex: u.gloveHex };
        });
        var h = new V3(); u.head.getWorldPosition(h);
        out.head = { x: h.x, y: h.y, z: h.z };
        out.armLen = { L: +(u.armLen.L[0] + u.armLen.L[1]).toFixed(3),
                       R: +(u.armLen.R[0] + u.armLen.R[1]).toFixed(3) };
        /* the body's own joints, for a spacing probe: how close the two men
           actually come at a contact frame */
        var ch = new V3(); u.chest.getWorldPosition(ch);
        out.chest = { x: ch.x, y: ch.y, z: ch.z };
        var hp = new V3(); u.hips.getWorldPosition(hp);
        out.hips = { x: hp.x, y: hp.y, z: hp.z };
        out.root = { x: u.motion.position.x, y: u.motion.position.y, z: u.motion.position.z };
        /* which way the chest actually points: the model's forward axis (0,0,1)
           carried by the chest bone. Independent of the arm poses, so it is the
           honest answer to "is he facing the other man or the camera?" */
        var fq = u.chest.getWorldQuaternion(new THREE.Quaternion());
        var fwd = new V3(0, 0, 1).applyQuaternion(fq);
        out.chestForward = { x: fwd.x, y: fwd.y, z: fwd.z,
          yawDeg: Math.round(Math.atan2(fwd.x, fwd.z) * 180 / Math.PI) };
        out.rootX = f.position.x;
        return out;
      }
      return { left: limb(leftF), right: limb(rightF) };
    },

  };
  if (earlyOnThumbs) window.FP3D.onThumbs = earlyOnThumbs;
  var frozenVisual = null, paused = false, lineupGroup = null;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
