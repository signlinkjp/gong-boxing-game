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

    // camera flashes in the crowd
    var flashGeo = new THREE.BufferGeometry();
    var fp = new Float32Array(70 * 3);
    for (var f = 0; f < 70; f++) {
      fp[f * 3] = (rnd(f, 21) - 0.5) * 26;
      fp[f * 3 + 1] = 0.8 + rnd(f, 22) * 7.2;
      fp[f * 3 + 2] = -8.8 - rnd(f, 23) * 9.4;
    }
    flashGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    var flashTex = canvasTex(64, 64, function (c, w, h) {
      var gd = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gd.addColorStop(0, '#ffffff'); gd.addColorStop(0.35, '#ffffffcc'); gd.addColorStop(1, '#ffffff00');
      c.fillStyle = gd; c.fillRect(0, 0, w, h);
    });
    var flashes = new THREE.Points(flashGeo, new THREE.PointsMaterial({
      map: flashTex, size: 0.6, transparent: true, opacity: 0.9, depthWrite: false,
      blending: THREE.AdditiveBlending, color: '#ffffff'
    }));
    group.add(flashes);
    group.userData.flashes = flashes;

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
    for(const s of [-1,1]){
      const side=s<0?'L':'R';
      const shoulder=joint(chest,side+' Shoulder',s*.365*bulk,.166,0);
      form(shoulder,'Deltoid',skin,0,-.027,0,.135*bulk,.139,.14);
      sculpt(shoulder,'Upper arm',[[-.455,.075,.073],[-.38,.081,.083],[-.27,.111,.118,.015],[-.17,.123,.126,.018],[-.07,.102,.105],[0,.079,.086]],skin).scale.x=bulk;
      const elbow=joint(shoulder,side+' Elbow',0,-.44,0);
      sculpt(elbow,'Forearm',[[-.366,.062,.065],[-.29,.071,.074],[-.155,.10,.10],[-.08,.102,.10],[.028,.072,.076]],skin);
      const glove=joint(elbow,side+' Wrist',0,-.47,0);
      sculpt(glove,'Leather cuff',[[.046,.106,.10],[.136,.104,.092],[.169,.09,.083]],spec.trim);
      form(glove,'Knuckle padding',gloveHex,0,-.022,.019,.143,.16,.154);
      form(glove,'Glove thumb',gloveHex,-s*.10,.008,.086,.067,.102,.069,-s*.31);
      const mark=markerSprite(side,s<0?'#247fe5':'#d24b44');glove.add(at(mark,0,.185,.06));
      arms[s < 0 ? 'L' : 'R']={shoulder,elbow,glove,mark,side:s};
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
    root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    root.userData={eyes,spec,hips,spine,chest,neck,fall,head,arms,legs,id,gloveHex};return editable?root:batchRig(root,id+gloveHex);
  }
  /* ---------------- poses ---------------- */
  var REST = new V3(0, -1, 0), TMPDIR = new V3();
  function deg(d) { return d * Math.PI / 180; }
  /* Arm poses are directions, not Euler angles: elev = degrees above the
     horizontal, azim = degrees from forward toward the body centre, bend =
     elbow fold. This keeps a hook sweeping across and an uppercut rising
     even though the arm starts hanging down. */
  var GUARD = {
    L: { elev: -58, azim: 24, bend: -138, stretch: 1 },
    R: { elev: -58, azim: -24, bend: -138, stretch: 1 }
  };
  function armPose(a, d) {
    var e = deg(d.elev || 0), z = deg(d.azim || 0);
    TMPDIR.set(Math.sin(z) * Math.cos(e), Math.sin(e), Math.cos(z) * Math.cos(e));
    a.shoulder.quaternion.setFromUnitVectors(REST, TMPDIR.normalize());
    a.elbow.rotation.set(deg(d.bend || 0), 0, 0);
    a.shoulder.scale.setScalar(1);
  }
  function mixArm(base, over, k) {
    return {
      elev: base.elev + (over.elev - base.elev) * k,
      azim: base.azim + (over.azim - base.azim) * k,
      bend: base.bend + (over.bend - base.bend) * k,
      stretch: (base.stretch || 1) + ((over.stretch || 1) - (base.stretch || 1)) * k
    };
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

  // punch definition: arm aim + body motion (angles in degrees)
  function punchTarget(id, side, idx) {
    var sign = side === 'L' ? 1 : -1;
    var a = { elev: -2, azim: 8 * sign, bend: -5, stretch: 1.55 };
    var twist = 0, lean = 0, rise = 0, step = 0;
    if (idx === 0) {                       // jab — straight lead
      a = { elev: 0, azim: 4 * sign, bend: -4, stretch: 1.75 };
      twist = -0.16 * sign; lean = 0.1; step = 0.42;
    } else if (idx === 1) {                // straight — driving cross
      a = { elev: 2, azim: -2 * sign, bend: 0, stretch: 1.85 };
      twist = -0.42 * sign; lean = 0.16; step = 0.58;
    } else if (idx === 2) {                // hook — horizontal arc
      a = { elev: 3, azim: 18 * sign, bend: -12, stretch: 1.65 };
      twist = -0.5 * sign; lean = 0.08; step = 0.5;
    } else if (idx === 3) {                // upper — dig from below
      a = { elev: 14, azim: 6 * sign, bend: -10, stretch: 1.72 };
      twist = -0.28 * sign; lean = -0.04; rise = 0.14; step = 0.46;
    } else {
      if (id === 'red') {                  // RISING UPPER
        a = { elev: 24, azim: 6 * sign, bend: -10, stretch: 1.72 };
        twist = -0.3 * sign; lean = -0.12; rise = 0.42; step = 0.52;
      } else if (id === 'speed') {         // SONIC FLASH RUSH
        a = { elev: 2, azim: 4 * sign, bend: -4, stretch: 1.7 };
        twist = -0.18 * sign; lean = 0.12; step = 0.5;
      } else if (id === 'power') {         // METEOR SMASH
        a = { elev: 18, azim: 4 * sign, bend: -12, stretch: 1.7 };
        twist = -0.36 * sign; lean = 0.28; step = 0.56;
      } else {                             // GOLDEN CROSS
        a = { elev: 6, azim: 25 * sign, bend: -6, stretch: 1.75 };
        twist = -0.62 * sign; lean = 0.2; step = 0.6;
      }
    }
    return { arm: a, twist: twist, lean: lean, rise: rise, step: step };
  }

  function applyPose(f, p) {
    var u = f.userData;
    u.fall.position.set(p.x, p.y || 0, p.z);
    u.fall.rotation.y = p.yaw;
    u.fall.rotation.x = p.tilt || 0;
    u.fall.rotation.z = p.roll || 0;
    u.hips.position.y = 0.92 + (p.bob || 0);
    u.hips.rotation.y = (p.twist || 0) * .45;
    u.spine.rotation.y = (p.twist || 0) * .25;
    u.chest.rotation.y = (p.twist || 0) * .30;
    u.hips.rotation.x = p.lean || 0;
    u.hips.rotation.z = p.hipRoll || 0;
    u.eyes.scale.y = .14+.86*clamp(Math.abs(((performance.now()/1000+(u.id==='red'?0:1.1))%3.9)-.12)/.085,0,1);
    u.head.rotation.x = p.head || 0;
    u.head.rotation.y = p.headYaw || 0;
    u.head.rotation.z = p.headRoll || 0;
    armPose(u.arms.L, p.L);
    armPose(u.arms.R, p.R);
    stanceLegs(f);
    u.legs.L.hip.rotation.x += p.legL || 0;
    u.legs.R.hip.rotation.x += p.legR || 0;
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
  var scene, renderer, CAM, keyLight, venue, referee, leftF, rightF, fx;
  var ready = false, frames = 0;
  var camPos = new V3(0, 2.0, 5.1), camLook = new V3(0, 1.6, 0.1), camFov = 74;
  var wantPos = new V3(0, 2.0, 5.1), wantLook = new V3(0, 1.6, 0.1), wantFov = 74;
  var flashSeed = 0;

  function init() {
    var canvas = document.getElementById('canvas');
    if (!canvas) { window.FP3D.error = 'no-canvas'; return; }
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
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
    venue.userData.screen=buildStands(scene).userData.screen;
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

  function poseBoxers(st, dt) {
    var m = st.m, v = st.v;
    var G = st.G;
    var p = clamp(((st.now - (v.t || 0)) / 1000) / (v.d || 1), 0, 1);
    var idleT = st.now / 1000;
    var breathe = Math.sin(idleT * 2.4) * 0.012;
    var bob1 = Math.sin(idleT * 1.6) * 0.02, bob2 = Math.sin(idleT * 1.6 + 1.4) * 0.02;

    var leftId = 'red', rightId = 'gold', lg = '#e33942', rg = '#e4ae30';
    if (m) {
      leftId = G.roster[m.player].id; rightId = G.roster[m.cpu].id;
      lg = G.palette[m.color][2]; rg = G.palette[m.cpuColor][2];
      m.__3d = { left: leftId, right: rightId, leftGlove: lg, rightGlove: rg };
      setFighters(m);
      if(venue && venue.userData.screen){
        const key=leftId+' / '+rightId+'   •   R'+m.round;
        if(venue.userData.caption!==key){
          const tex=venue.userData.screen,c=tex.image.getContext('2d');
          c.fillStyle='#0b1729';c.fillRect(0,275,1024,110);
          c.fillStyle='#9cdfff';c.font='bold 49px system-ui';c.textAlign='center';
          const names={red:'BLAZE',speed:'LIGHTNING',power:'TITAN',gold:'VIPER'};
          c.fillText(names[leftId]+'   /   '+names[rightId]+'     R'+m.round,512,349);
          tex.needsUpdate=true;venue.userData.caption=key;
        }
      }
    }

    // base stance positions
    var baseL = { x: -1.06, z: 1.35 }, baseR = { x: 1.06, z: 1.35 };
    var poseL = {
      x: baseL.x, y: 0, z: baseL.z, yaw: 0.9, bob: bob1 + breathe,
      L: Object.assign({}, GUARD.L), R: Object.assign({}, GUARD.R),
      twist: 0.06 * Math.sin(idleT * 1.2), lean: 0.05, head: 0, headYaw: -0.05
    };
    var poseR = {
      x: baseR.x, y: 0, z: baseR.z, yaw: -0.9, bob: bob2 + breathe,
      L: Object.assign({}, GUARD.L), R: Object.assign({}, GUARD.R),
      twist: -0.06 * Math.sin(idleT * 1.2 + 1), lean: 0.05, head: 0, headYaw: 0.05
    };
    var attackSide = -1; // 0 = player/left, 1 = cpu/right
    var ko = false;
    leftF.userData.arms.L.mark.visible = false; leftF.userData.arms.R.mark.visible = false;
    rightF.userData.arms.L.mark.visible = false; rightF.userData.arms.R.mark.visible = false;

    if (m && v.kind === 'intro') {
      var k = smooth(p / 0.9);
      poseL.x = -3.6 + (baseL.x + 3.6) * k;
      poseR.x = 3.6 + (baseR.x - 3.6) * k;
      const stride=Math.sin(k*Math.PI*8)*(1-k);
      poseL.legL=.46*stride;poseL.legR=-.46*stride;poseR.legL=-.42*stride;poseR.legR=.42*stride;
      poseL.L=mixArm(GUARD.L,{elev:65,azim:20,bend:-35,stretch:1},Math.sin(k*Math.PI));
      poseR.R=mixArm(GUARD.R,{elev:65,azim:-20,bend:-35,stretch:1},Math.sin(k*Math.PI));
      poseL.y = Math.abs(Math.sin(k * 7)) * 0.06 * (1 - k);
      poseR.y = Math.abs(Math.sin(k * 7 + 1)) * 0.06 * (1 - k);
    } else if (m && v.kind === 'punch') {
      attackSide = v.attack;
      var isLeft = attackSide === 0;
      var side = v.side === 'R' ? 'R' : 'L';
      var kindIdx = v.idx;
      var atkId = isLeft ? leftId : rightId;
      var target = punchTarget(atkId, side, kindIdx);
      var wind = smooth(p / (kindIdx === 4 ? 0.3 : 0.2)) * (1 - smooth((p - (kindIdx === 4 ? 0.3 : 0.2)) / 0.16));
      var ext = smooth((p - 0.2) / 0.14) * (1 - smooth((p - 0.58) / 0.34));
      var react = smooth((p - 0.4) / 0.12) * (1 - smooth((p - 0.66) / 0.34));
      var atkPose = isLeft ? poseL : poseR;
      var defPose = isLeft ? poseR : poseL;
      var id = isLeft ? leftId : rightId;
      var punchSign = side === 'L' ? 1 : -1;
      var sMul = 1, extraArm = 0;
      if (kindIdx === 4 && id === 'speed') { sMul = 0.55 + 0.45 * Math.abs(Math.sin(p * Math.PI * 4)); extraArm = Math.abs(Math.sin(p * Math.PI * 4 + Math.PI)); }
      var kArm = ext * sMul;
      atkPose[side] = mixArm(GUARD[side], target.arm, kArm);
      if (kindIdx === 2) {
        atkPose[side].elev = 3;
        atkPose[side].azim = punchSign * (-34 + 52 * ext);
        atkPose[side].bend = -12;
      }
      atkPose[side].elev -= 10 * wind * (kindIdx === 3 ? -1 : 1);
      atkPose[side === 'L' ? 'R' : 'L'] = mixArm(GUARD[side === 'L' ? 'R' : 'L'], GUARD[side === 'L' ? 'R' : 'L'], 0.35 * ext);
      if (kindIdx === 4 && id === 'speed') {
        var other = side === 'L' ? 'R' : 'L';
        atkPose[other] = mixArm(GUARD[other], target.arm, ext * extraArm);
      }
      if (kindIdx === 4 && id === 'power') {
        var otherP = side === 'L' ? 'R' : 'L';
        atkPose[otherP] = mixArm(GUARD[otherP], { elev: 18, azim: -punchSign * 2, bend: -12, stretch: 1.7 }, ext);
      }
      atkPose.twist += target.twist * ext;
      atkPose.lean += target.lean * ext;
      atkPose.y += target.rise * ext;
      atkPose.bob += -0.04 * wind;
      atkPose.yaw += (isLeft ? 1 : -1) * 0.46 * ext;
      atkPose.x += (isLeft ? 1 : -1) * target.step * ext;
      atkPose.head = -0.05 * ext;
      // defender reaction
      var guard = !v.hit && v.idx % 2 === 0;
      var dodge = !v.hit && v.idx % 2 === 1;
      if (v.hit) {
        defPose.headRoll=(side==='L'?1:-1)*(.10+.04*kindIdx)*react;
        defPose.twist+=(side==='L'?-1:1)*.22*react;
        defPose.head = -0.42 * react;
        defPose.lean = -0.38 * react;
        defPose.y += -0.02 * react;
        defPose.bob += -0.06 * react;
        defPose[side] = mixArm(defPose[side], { elev: -16, azim: (side === 'L' ? 1 : -1) * 62, bend: -30, stretch: 1 }, react);
        defPose.x += (isLeft ? 1 : -1) * 0.22 * react;
      } else if (guard) {
        defPose.L = mixArm(defPose.L, { elev: -6, azim: 40, bend: -128, stretch: 1 }, react);
        defPose.R = mixArm(defPose.R, { elev: -6, azim: -40, bend: -128, stretch: 1 }, react);
        defPose.lean = 0.06 * react;
        defPose.x += (isLeft ? 1 : -1) * 0.08 * react;
      } else {
        defPose.y += -0.2 * react;
        defPose.lean = -0.16 * react;
        defPose.twist += (isLeft ? 1 : -1) * 0.28 * react;
        defPose.head = 0.18 * react;
        defPose.x += (isLeft ? 1 : -1) * 0.16 * react;
      }
      // arm markers
      if (leftF.userData.arms[side]) leftF.userData.arms[side].mark.visible = isLeft && ext > 0.15;
      if (rightF.userData.arms[side]) rightF.userData.arms[side].mark.visible = !isLeft && ext > 0.15;
    } else if (m && v.kind === 'end') {
      var w = v.winner;
      if (v.ko) {
        ko = true;
        if (w === 0) { poseR.tilt = -1.5; poseR.y = 0.06; poseR.x -= 0.95; poseR.z -= 0.25; poseR.yaw += 0.25; poseR.bob = 0; poseR.lean = 0; poseR.head = 0.2; poseR.L = { elev: -28, azim: 72, bend: -22, stretch: 1 }; poseR.R = { elev: -28, azim: -72, bend: -22, stretch: 1 }; }
        else { poseL.tilt = -1.5; poseL.y = 0.06; poseL.x += 0.95; poseL.z -= 0.25; poseL.yaw -= 0.25; poseL.bob = 0; poseL.lean = 0; poseL.head = 0.2; poseL.L = { elev: -28, azim: 72, bend: -22, stretch: 1 }; poseL.R = { elev: -28, azim: -72, bend: -22, stretch: 1 }; }
      }
      var win = w === 0 ? poseL : poseR;
      win.L = mixArm(win.L, { elev: 72, azim: 52, bend: 0, stretch: 1 }, clamp(p * 2, 0, 1));
      win.R = mixArm(win.R, { elev: 72, azim: -52, bend: 0, stretch: 1 }, clamp(p * 2, 0, 1));
      if(!v.ko){const loss=w===0?poseR:poseL;loss.head=.36*smooth(p);loss.lean=.17*smooth(p);loss.L.elev-=30*smooth(p);loss.R.elev-=30*smooth(p);}
      win.bob = Math.abs(Math.sin(p * Math.PI * 3)) * 0.08;
    } else if (m && v.kind === 'break') {
      poseL.x = baseL.x - 0.5 * smooth(p);
      poseR.x = baseR.x + 0.5 * smooth(p);
    } else if (m && v.kind === 'idle' && m.phase === 'select') {
      poseL.bob += Math.sin(idleT * 3.2) * 0.012;
      poseR.bob += Math.sin(idleT * 3.2 + 1.1) * 0.012;
    }

    applyPose(leftF, poseL);
    applyPose(rightF, poseR);
    if(m && v.kind==='punch' && (v.hit || v.idx%2===0)){
      const attacker=v.attack===0?leftF:rightF, defender=v.attack===0?rightF:leftF;
      const arm=attacker.userData.arms[v.side], target=new V3();
      const contact=v.hit?defender.userData.head:defender.userData.arms[v.side].glove;
      contact.getWorldPosition(target);
      target.x+=(v.attack===0?-.18:.18)*defender.scale.x;
      const mix=smooth((p-.19)/.18)*(1-smooth((p-.47)/.25));
      if(mix>0)reachContact(attacker,arm,target,mix);
    }
    if (referee) {
      referee.userData.fall.position.set(0,0,0);
      referee.rotation.y = 0.08 * Math.sin(idleT * 0.8);
      var ru = referee.userData;
      referee.position.x = m && v.kind==='intro' ? (1-smooth(p))*1.4 : .25*Math.sin(idleT*.45);
      if(m && v.kind==='end' && !v.ko){
        const winner=v.winner===0?leftF:rightF, hand=winner.userData.arms[v.winner===0?'R':'L'].glove.getWorldPosition(new V3());
        referee.position.lerp(new V3(hand.x+(v.winner===0?.45:-.45),0,hand.z-.25),smooth(p*2));
      }
      var armUp = 0;
      if (m && v.kind === 'end') armUp = smooth(p * 1.4);
      ru.arms.L.sh.rotation.z = 0.2 + armUp * 2.2;
      ru.arms.R.sh.rotation.z = -0.2 - armUp * 0.2;
      ru.arms.L.el.rotation.x = -0.2;
      ru.arms.R.el.rotation.x = -0.2;
      if(m && v.kind==='end' && !v.ko){const winner=v.winner===0?leftF:rightF;reachContact(referee,ru.arms[v.winner===0?'L':'R'],winner.userData.arms[v.winner===0?'R':'L'].glove.getWorldPosition(new V3()),smooth(p*2));}
      ru.hips.position.y = 0.9 + Math.sin(idleT * 1.3) * 0.01;
      if(m && v.kind==='intro'){ru.arms.L.sh.rotation.z=-1.15*(1-smooth(p));ru.arms.R.sh.rotation.z=1.15*(1-smooth(p));}
      if(m && v.kind==='break'){ru.arms.L.sh.rotation.z=-1.55;ru.arms.R.sh.rotation.z=1.55;}
      if(m && v.kind==='end' && v.ko){ru.hips.rotation.x=.26;ru.arms.R.sh.rotation.x=-.9-.47*Math.sin(p*6*Math.PI);}
      else ru.hips.rotation.x=0;
    }
    return { p: p, attackSide: attackSide, ko: ko };
  }

  function reachContact(f,arm,target,weight){
    const origin=arm.shoulder.getWorldPosition(new V3()), axis=target.clone().sub(origin);
    const length=axis.length(), reach=.90*f.scale.x;
    if(length<.001)return;
    axis.normalize();
    if(length>reach)f.userData.fall.position.addScaledVector(axis,(length-reach)*weight/f.scale.x);
    const parent=arm.shoulder.parent;
    const goal=parent.worldToLocal(target.clone()).sub(arm.shoulder.position);
    const d=clamp(goal.length(),.08,.909);
    goal.normalize();
    const pole=new V3(arm.side*.65,-1,-.15);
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
    if (p < 0.24 || p > 0.62) return;
    var isLeft = v.attack === 0;
    var f = isLeft ? leftF : rightF;
    var side = v.side === 'R' ? 'R' : 'L';
    var glove = f.userData.arms[side].glove;
    var pos = new V3(); glove.getWorldPosition(pos);
    var id = f.userData.id;
    var col = ({ red: '#ff7a55', speed: '#c9f4ff', power: '#ffb861', gold: '#ffe58a' }[id]) || '#ffffff';
    var sp = fx.spawn(pos.x, pos.y, pos.z, col, v.idx === 4 ? 0.38 : 0.28, 0.16, false);
    if (sp) { sp.userData.grow = 0.1; sp.userData.vy = 0.05; }
    if (v.idx === 4 && id === 'speed') {
      var other = side === 'L' ? 'R' : 'L';
      var g2 = f.userData.arms[other].glove; var p2 = new V3(); g2.getWorldPosition(p2);
      fx.spawn(p2.x, p2.y, p2.z, '#ffffff', 0.3, 0.14, false);
    }
  }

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
      wantPos.set(side * 0.22, 1.94, 4.6);
      wantLook.set(side * 0.12, 1.62, 0.1);
      wantFov = 72;
      if (v.idx === 4) { wantPos.set(side * 0.26, 1.9, 4.3); wantFov = 68; }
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
    if (!ready) return;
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
    var fl = venue && venue.parent && scene.getObjectByProperty('type', 'Points');
    var t = performance.now() / 1000;
    scene.traverse(function (o) {
      if (o.userData && o.userData.beam) o.material.opacity = 0.045 + 0.02 * Math.abs(Math.sin(t * 0.7 + o.position.x));
    });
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
      var target = punchTarget(id, side, idx);
      var ext = smooth((p - 0.2) / 0.14) * (1 - smooth((p - 0.58) / 0.34));
      var pose = {
        x: -1.06 + target.step * ext, y: target.rise * ext, z: 1.35, yaw: 0.9 + 0.46 * ext,
        bob: 0, L: Object.assign({}, GUARD.L), R: Object.assign({}, GUARD.R),
        twist: target.twist * ext, lean: 0.05 + target.lean * ext, head: 0, headYaw: 0
      };
      pose[side] = mixArm(GUARD[side], target.arm, ext);
      if (idx === 2) { pose[side].elev = 3; pose[side].azim = (side === 'L' ? 1 : -1) * (-34 + 52 * ext); pose[side].bend = -12; }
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
        cameraFor(st, info.p);
        spawnImpact(st, info.p);
        fx.update(0.016);
        renderer.render(scene, CAM);
      }
    },
    unfreeze: function () { frozenVisual = null; },
    cam: function () { return { pos: CAM.position.toArray(), look: camLook.toArray(), fov: CAM.fov, aspect: CAM.aspect }; },

  };
  var frozenVisual = null;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
