/* =====================================================================
   FIVE PUNCH!! — Grab3D boxer rig (skinned, Mixamo-named 24-bone skeleton)
   ---------------------------------------------------------------------
   The arena, the crowd and the referee are still built from blocks by
   scene3d.js; the fighters are real skinned characters from the CC0
   "Boxer" model by grab3d.com (958 KB, Draco + WebP, 147 k triangles).

   One GLB is loaded once and cloned per fighter. Each clone gets its own
   trunks / wraps / boots colour (repainted from the base texture) and its
   own glove meshes welded to the LeftHand / RightHand bones, so the four
   roster fighters read as different people without shipping four models.

   scene3d.js still owns the choreography: it hands this module the same
   pose object the block rig used (arm directions in degrees plus body
   channels), and the rig turns it into bone rotations. Nothing about the
   rules, scoring, online play or the camera moved.
   ===================================================================== */
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE) { window.FPBOXER = { ready: false, error: 'three-missing', build: function () { return null; } }; return; }

  var V3 = THREE.Vector3, QT = THREE.Quaternion;
  var AXIS_Y = new V3(0, 1, 0);
  var NEG_Y = new V3(0, -1, 0);
  var MODEL_URL = 'models/boxer.glb';
  var DRACO_PATH = 'vendor/draco/';

  /* Roster identities. The four fighters have to read as four different
     people at a glance, so each one gets a body type (model build, width and
     per-bone shaping), a skin tone and a hair colour:

       red   BLAZE      Japanese, balanced            black hair
       speed LIGHTNING  Black athlete, lean, buzz cut  dark brown skin
       power TITAN      heavyweight, broad and deep    dark hair
       gold  VIPER      white, tall and slim          blond hair

     `shape` widens specific bones of the rig: the spine chain makes the torso
     broad and deep, the shoulders push the arms out and the thigh bones thicken
     the legs. Animation only writes quaternions, so a bone's scale survives
     every clip, and the aim/IK code works from world positions, so the punches
     keep landing where they should. */
  var HEAVY_SHAPE = {
    Hips: [1.16, 1.02, 1.18], Spine: [1.14, 1.03, 1.24], Spine01: [1.10, 1.02, 1.16],
    Spine02: [1.05, 1.01, 1.06],
    LeftShoulder: [1.04, 1.0, 1.03], RightShoulder: [1.04, 1.0, 1.03],
    LeftUpLeg: [1.18, 1.0, 1.18], RightUpLeg: [1.18, 1.0, 1.18],
    LeftLeg: [1.12, 1.0, 1.12], RightLeg: [1.12, 1.0, 1.12]
  };

  var FIGHTERS = {
    red: {
      fabric: '#d3262f', trim: '#f7f9fc', build: 1.0, width: 1.0, skinHue: 0, skinLight: 0, skinSat: 1.0,
      hair: '#141110', shape: null, accent: '#ff5b3a'
    },
    speed: {
      fabric: '#1f5fd8', trim: '#ffe14d', build: 1.01, width: 0.93, skinHue: 14, skinLight: -.265, skinSat: 1.12,
      hair: '#0c0a09', shape: null, accent: '#5fd0ff'
    },
    power: {
      fabric: '#1a8f4e', trim: '#f2f5ff', build: 1.0, width: 1.03, skinHue: 3, skinLight: -.055, skinSat: 1.03,
      hair: '#171210', shape: HEAVY_SHAPE, keepHead: 1.10, accent: '#37d07a'
    },
    gold: {
      fabric: '#dda21f', trim: '#2a1a06', build: 1.075, width: 0.92, skinHue: -9, skinLight: .105, skinSat: .95,
      hair: '#d8b264', shape: null, accent: '#ffd24a'
    },
    /* the third man in the ring: white / black striped referee shirt, black
       trousers, grey hair, no gloves */
    ref: {
      fabric: '#c08a63', trim: '#14161c', build: 1.0, width: 1.0, skinHue: 2, skinLight: .02, skinSat: 1.0,
      hair: '#4a4740', shape: null, accent: '#ffffff'
    }
  };

  /* ---------------- load ---------------- */
  var gltf = null, loading = false, failed = null, waiters = [];
  function load(cb) {
    if (gltf) { cb(gltf); return; }
    if (failed) { cb(null, failed); return; }
    if (cb) waiters.push(cb);
    if (loading) return;
    loading = true;
    try {
      if (typeof window.__mod_BGU === 'function') window.__mod_BGU();
      if (typeof window.__mod_GLTFLoader === 'function') window.__mod_GLTFLoader();
      if (typeof window.__mod_DRACOLoader === 'function') window.__mod_DRACOLoader();
      var loader = new window.GLTFLoader();
      var draco = new window.DRACOLoader();
      draco.setDecoderPath(DRACO_PATH);
      draco.setDecoderConfig({ type: 'wasm' });
      loader.setDRACOLoader(draco);
      loader.load(MODEL_URL, function (g) {
        gltf = g;
        loading = false;
        try { loadClips(); } catch (e) {}
        var list = waiters.slice(); waiters.length = 0;
        list.forEach(function (fn) { try { fn(g); } catch (e) { /* a bad waiter must not stop the rest */ } });
      }, undefined, function (err) {
        loading = false;
        failed = String(err && err.message || err || 'load-failed');
        var list = waiters.slice(); waiters.length = 0;
        list.forEach(function (fn) { try { fn(null, failed); } catch (e) {} });
      });
    } catch (e) {
      loading = false;
      failed = String(e && e.message || e);
      waiters.forEach(function (fn) { try { fn(null, failed); } catch (e2) {} });
      waiters.length = 0;
    }
  }

  /* ---------------- Mixamo clips ----------------
     Nine Mixamo boxing takes were baked offline into models/clips.json by
     tools/build-clips.py: 30 fps quaternion tracks already retargeted onto
     this skeleton, so the runtime only needs AnimationMixer (no FBXLoader).
     The mixer writes its tracks after applyPose has built the analytic pose,
     and a fade-in blends from that pose into the clip, which is how a punch
     crossfades out of the guard. */
  var CLIP_URL = 'models/clips.json';
  var clipDefs = null, clipByRole = {}, clipsFailed = null, clipsLoading = false, clipWaiters = [];
  var CLIP_CACHE = {};

  function loadClips(cb) {
    if (clipDefs) { if (cb) cb(clipDefs); return; }
    if (clipsFailed) { if (cb) cb(null, clipsFailed); return; }
    if (cb) clipWaiters.push(cb);
    if (clipsLoading) return;
    clipsLoading = true;
    var done = function (list, err) {
      clipsLoading = false;
      clipDefs = list; clipsFailed = err || null;
      if (list) list.forEach(function (d) { if (d.role) clipByRole[d.role] = d; });
      var w = clipWaiters.slice(); clipWaiters.length = 0;
      w.forEach(function (fn) { try { fn(list, err); } catch (e) {} });
    };
    try {
      fetch(CLIP_URL).then(function (r) { return r.json(); }).then(function (j) {
        done((j && j.clips) || []);
      }).catch(function (e) { done(null, String(e && e.message || e)); });
    } catch (e) { done(null, String(e && e.message || e)); }
  }

  function mirrorBoneName(n) {
    if (n.indexOf('Left') === 0) return 'Right' + n.slice(4);
    if (n.indexOf('Right') === 0) return 'Left' + n.slice(5);
    return n;
  }

  /* The baked takes were filmed for a man square to the camera, and their
     hips carry the whole torso turn of the punch: 60-70 degrees on the rear
     hand. Dropped on a fighter who already stands 74 degrees side-on, that
     swings his back to the camera and hides which hand is working. The hips
     turn is kept, but damped to a readable arc, so the chest stays open and
     the shoulder that drives the punch is the one the viewer sees. */
  var PUNCH_TWIST = 0.18;
  /* the whole spine chain, so the torso turn scales evenly and the head keeps
     looking at the other man instead of over-rotating on a damped chest */
  var TORSO = { Hips: 1, Spine02: 1, Spine01: 1, Spine: 1, neck: 1, Head: 1 };
  var NO_DAMP = { knockdown: 1, victory: 1, victory_idle: 1 };
  function dampHipsTurn(vals, k) {
    var n = vals.length / 4;
    if (n < 2 || k >= 1) return;
    var q0 = new THREE.Quaternion(vals[0], vals[1], vals[2], vals[3]);
    var inv = q0.clone().invert();
    var q = new THREE.Quaternion(), d = new THREE.Quaternion(), e = new THREE.Euler();
    for (var i = 0; i < n; i++) {
      var o = i * 4;
      q.set(vals[o], vals[o + 1], vals[o + 2], vals[o + 3]);
      d.copy(inv).multiply(q);
      e.setFromQuaternion(d, 'YXZ');
      e.y *= k;
      d.setFromEuler(e);
      q.copy(q0).multiply(d);
      vals[o] = q.x; vals[o + 1] = q.y; vals[o + 2] = q.z; vals[o + 3] = q.w;
    }
  }

  function makeAnimClip(def, mirror) {
    var key = def.role + (mirror ? '@mirror' : '');
    if (CLIP_CACHE[key]) return CLIP_CACHE[key];
    var times = def.times.slice();
    var tracks = [];
    Object.keys(def.bones).forEach(function (bn) {
      var src = def.bones[bn];
      var vals = new Float32Array(src.length * 4);
      var name = mirror ? mirrorBoneName(bn) : bn;
      for (var i = 0; i < src.length; i++) {
        var q = src[i];
        var o = i * 4;
        if (mirror) { vals[o] = q[0]; vals[o + 1] = -q[1]; vals[o + 2] = -q[2]; vals[o + 3] = q[3]; }
        else { vals[o] = q[0]; vals[o + 1] = q[1]; vals[o + 2] = q[2]; vals[o + 3] = q[3]; }
      }
      if (TORSO[name] && !NO_DAMP[def.role]) dampHipsTurn(vals, PUNCH_TWIST);
      tracks.push(new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, Array.prototype.slice.call(vals)));
    });
    if (def.hips) {
      var hv = new Float32Array(def.hips.length * 3);
      for (var j = 0; j < def.hips.length; j++) {
        hv[j * 3] = def.hips[j][0] * (mirror ? -1 : 1);
        hv[j * 3 + 1] = def.hips[j][1];
        hv[j * 3 + 2] = def.hips[j][2];
      }
      tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, Array.prototype.slice.call(hv)));
    }
    var clip = new THREE.AnimationClip(def.role, def.duration, tracks);
    CLIP_CACHE[key] = clip;
    return clip;
  }

  function hasClip(role) { return !!clipByRole[role]; }

  /* Start one of the baked actions on this fighter. rate scales the clip so
     its contact frame lands on the game's contact frame; start/end come from
     the clip's metadata (guard → strike → follow-through). */
  function playClip(f, role, opt) {
    var u = f && f.userData;
    if (!u || !u.mixer) return false;
    var def = clipByRole[role];
    if (!def) return false;
    opt = opt || {};
    if (opt.alignTo) {
      var from = opt.time == null ? def.start : opt.time;
      opt.rate = (def.contact - from) / Math.max(0.05, opt.alignTo);
    }
    var key = role + (opt.mirror ? '@mirror' : '');
    var act = u.actions[key];
    if (!act) {
      act = u.mixer.clipAction(makeAnimClip(def, !!opt.mirror));
      act.setLoop(opt.loop ? THREE.LoopRepeat : THREE.LoopOnce, opt.loop ? Infinity : 1);
      act.clampWhenFinished = !opt.loop;
      u.actions[key] = act;
    }
    act.setLoop(opt.loop ? THREE.LoopRepeat : THREE.LoopOnce, opt.loop ? Infinity : 1);
    act.clampWhenFinished = !opt.loop;
    if (u.current && u.current !== act) u.current.fadeOut(opt.fadeOut == null ? 0.12 : opt.fadeOut);
    act.reset();
    act.__fading = false;
    act.__hold = !!opt.hold;
    act.time = opt.time == null ? def.start : opt.time;
    act.setEffectiveTimeScale(opt.rate || 1);
    act.setEffectiveWeight(1);
    act.fadeIn(opt.fadeIn == null ? 0.07 : opt.fadeIn);
    act.play();
    u.current = act;
    u.clipDef = def;
    return true;
  }

  function stopClip(f, fade) {
    var u = f && f.userData;
    if (!u || !u.current) return;
    u.current.fadeOut(fade == null ? 0.16 : fade);
    u.current.__fading = true;
    u.current.__hold = false;
    u.current = null;
    u.clipDef = null;
  }

  /* Preview/debug hook: park a clip on one exact frame. */
  function showClip(f, role, t, mirror) {
    var u = f && f.userData;
    var def = clipByRole[role];
    if (!u || !u.mixer || !def) return false;
    Object.keys(u.actions).forEach(function (k) { u.actions[k].stop(); });
    var key = role + (mirror ? '@mirror' : '');
    var act = u.actions[key];
    if (!act) {
      act = u.mixer.clipAction(makeAnimClip(def, !!mirror));
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      u.actions[key] = act;
    }
    act.reset(); act.play(); act.paused = true; act.time = t;
    act.setEffectiveWeight(1);
    u.current = act; u.clipDef = def;
    u.mixer.update(0);
    return true;
  }

  /* ---------------- colour work ---------------- */
  function hexToRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  function rgbToHsl(r, g, b) {
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d > 1e-6) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hue2rgb(p, q, t) {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }
  function hslToRgb(h, s, l) {
    h = (h % 1 + 1) % 1;
    if (s < 1e-6) return [l, l, l];
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
  }

  /* Repaint the base texture: the red kit (trunks, hand wraps, boots) takes
     the fighter's colour, and the skin gets a small tone shift, so four
     fighters come out of one 958 KB model.

     The kit is picked by its colour, and that colour test has to be exact:
     the base model is dressed in a deep crimson (about 124, 6, 23), while the
     skin's red areas (lips, nipples, ear shadow, the dark side of a muscular
     chest) are only reddish-brown. A loose hue test also catches those, and
     then a green or blue kit paints blotches of the fighter's colour across
     his face and chest — which read as bare, green-stained hands around the
     gloves. So the kit is recognised by its very low green next to a strong
     red, not by hue alone. */
  function isKitPixel(r, g, b) {
    return r > 0.26 && g < 0.20 && b < 0.34 && (r - g) > 0.20 && b >= g * 0.55;
  }
  var TEX = {};
  function tinted_map(baseTex, id) {
    if (TEX[id]) return TEX[id];
    var spec = FIGHTERS[id] || FIGHTERS.red;
    var img = baseTex.image;
    var w = img.width || img.videoWidth || 1024, h = img.height || img.videoHeight || 1024;
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    var target = rgbToHsl.apply(null, hexToRgb(spec.fabric));
    var data;
    try { data = ctx.getImageData(0, 0, w, h); } catch (e) { data = null; }
    if (data) {
      var px = data.data;
      /* first pass: how bright is the red kit in the base texture? */
      var sum = 0, n = 0;
      for (var q = 0; q < px.length; q += 16) {
        var aa = px[q + 3]; if (aa < 8) continue;
        var rr = px[q] / 255, gg = px[q + 1] / 255, bb = px[q + 2] / 255;
        if (isKitPixel(rr, gg, bb)) { sum += rgbToHsl(rr, gg, bb)[2]; n++; }
      }
      var meanL = n > 40 ? sum / n : 0.34;
      var hair = spec.hair ? hexToRgb(spec.hair) : null;
      var skinSat = spec.skinSat == null ? 1 : spec.skinSat;
      /* Hair is the big near-black mass of the atlas; the face has small dark
         details (brows, nostrils, beard shadow) that must NOT be repainted or
         the fighter gets white blotches on his face. So a dark pixel only
         counts as hair when its neighbourhood is dark too. */
      var hairMask = null;
      if (hair) {
        var hw = w, hh2 = h, dark = new Uint8Array(hw * hh2), integ = new Int32Array((hw + 1) * (hh2 + 1));
        for (var yy = 0; yy < hh2; yy++) {
          var rowSum = 0;
          for (var xx = 0; xx < hw; xx++) {
            var o4 = (yy * hw + xx) * 4;
            var isDark = (px[o4] + px[o4 + 1] + px[o4 + 2]) < 0.40 * 255 * 3 ? 1 : 0;
            dark[yy * hw + xx] = isDark;
            rowSum += isDark;
            integ[(yy + 1) * (hw + 1) + xx + 1] = integ[yy * (hw + 1) + xx + 1] + rowSum;
          }
        }
        hairMask = new Uint8Array(hw * hh2);
        var R = 6;
        for (var y2 = 0; y2 < hh2; y2++) {
          for (var x2 = 0; x2 < hw; x2++) {
            if (!dark[y2 * hw + x2]) continue;
            var x0 = Math.max(0, x2 - R), y0 = Math.max(0, y2 - R);
            var x1 = Math.min(hw, x2 + R + 1), y1 = Math.min(hh2, y2 + R + 1);
            var area = (x1 - x0) * (y1 - y0);
            var sum = integ[y1 * (hw + 1) + x1] - integ[y0 * (hw + 1) + x1]
                    - integ[y1 * (hw + 1) + x0] + integ[y0 * (hw + 1) + x0];
            if (sum / area > 0.62) hairMask[y2 * hw + x2] = 1;
          }
        }
      }
      for (var i = 0; i < px.length; i += 4) {
        var a = px[i + 3];
        if (a < 8) continue;
        var r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
        var hsl = rgbToHsl(r, g, b), hh = hsl[0], ss = hsl[1], ll = hsl[2];
        var deg = hh * 360;
        var mx = Math.max(r, g, b);
        var mean = (r + g + b) / 3;
        if (hairMask && hairMask[((i >> 2) / w | 0) * w + ((i >> 2) % w)]) {
          /* hair is the only near-black area of the atlas: keep its strands
             and move the colour (black / blond / grey) */
          var k = 0.55 + 0.45 * Math.min(1, mean / 0.105);
          px[i] = hair[0] * k * 255; px[i + 1] = hair[1] * k * 255; px[i + 2] = hair[2] * k * 255;
          continue;
        }
        if (ss > 0.32 && isKitPixel(r, g, b)) {
          // kit: keep the shading, move the hue onto the fighter colour
          var nl = Math.min(0.94, Math.max(0.05, target[2] * (ll / meanL)));
          var ns = Math.min(1, Math.max(0.22, target[1] * (0.55 + ss * 0.6)));
          var out = hslToRgb(target[0], ns, nl);
          px[i] = out[0] * 255; px[i + 1] = out[1] * 255; px[i + 2] = out[2] * 255;
        } else if (ss > 0.1 && deg > 12 && deg < 42 && ll > 0.22 && ll < 0.9) {
          // skin: a gentle tone shift keeps the faces distinct but natural
          var sl = Math.min(0.92, Math.max(0.08, ll + spec.skinLight));
          var sh = (hh + spec.skinHue / 360 + 1) % 1;
          var so = hslToRgb(sh, Math.min(1, ss * skinSat), sl);
          px[i] = so[0] * 255; px[i + 1] = so[1] * 255; px[i + 2] = so[2] * 255;
        }
      }
      ctx.putImageData(data, 0, 0);
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.flipY = baseTex.flipY;
    tex.colorSpace = baseTex.colorSpace || THREE.SRGBColorSpace;
    tex.wrapS = baseTex.wrapS; tex.wrapT = baseTex.wrapT;
    tex.repeat.copy(baseTex.repeat); tex.offset.copy(baseTex.offset);
    tex.anisotropy = baseTex.anisotropy || 4;
    tex.needsUpdate = true;
    TEX[id] = tex;
    return tex;
  }

  /* ---------------- gloves ---------------- */
  var GLOVE_MATS = {};
  function gloveMaterial(hex) {
    var key = String(hex);
    if (!GLOVE_MATS[key]) {
      GLOVE_MATS[key] = new THREE.MeshStandardMaterial({
        color: hex, roughness: 0.34, metalness: 0.05
      });
    }
    return GLOVE_MATS[key];
  }
  var GLOVE_GEO = null;
  function gloveGeometry() {
    if (GLOVE_GEO) return GLOVE_GEO;
    /* A boxing glove, built in bone space (the skeleton is in cm). The hand
       under it reaches 26 cm past the wrist, so the fist has to enclose that
       much of it: a shorter ball left the bare fingers sticking out of the
       front, which is what made a glove read as a hand. */
    var parts = [];
    var fist = new THREE.SphereGeometry(1, 18, 14);
    fist.scale(10.0, 11.3, 11.4); fist.translate(0, 16.6, 1.2);
    parts.push(fist);
    var back = new THREE.SphereGeometry(1, 16, 12);
    back.scale(8.9, 8.4, 8.0); back.translate(0, 12.6, 5.9);
    parts.push(back);
    var cuff = new THREE.CylinderGeometry(6.9, 7.3, 7.0, 16, 1, false);
    cuff.translate(0, 5.6, 0);
    parts.push(cuff);
    var thumb = new THREE.SphereGeometry(1, 12, 10);
    thumb.scale(3.9, 6.6, 4.3); thumb.translate(-5.7, 9.8, 5.7);
    parts.push(thumb);
    var merged = null;
    var BGU = window.__BGU;
    if (BGU && BGU.mergeGeometries) {
      try { merged = BGU.mergeGeometries(parts.map(function (p) { return p.toNonIndexed(); }), false); } catch (e) { merged = null; }
    }
    if (!merged) {
      merged = parts[0].toNonIndexed();
      for (var i = 1; i < parts.length; i++) merged = concatGeometry(merged, parts[i].toNonIndexed());
    }
    merged.computeVertexNormals();
    GLOVE_GEO = merged;
    return merged;
  }
  function concatGeometry(a, b) {
    var out = new THREE.BufferGeometry();
    ['position', 'normal', 'uv'].forEach(function (name) {
      var A = a.getAttribute(name), B = b.getAttribute(name);
      if (!A || !B) return;
      var arr = new Float32Array(A.array.length + B.array.length);
      arr.set(A.array, 0); arr.set(B.array, A.array.length);
      out.setAttribute(name, new THREE.BufferAttribute(arr, A.itemSize));
    });
    return out;
  }

  function markerSprite(text, color) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 64;
    var c = cv.getContext('2d');
    c.fillStyle = color; c.beginPath();
    var r = 14; c.moveTo(r, 3); c.lineTo(64 - r, 3); c.quadraticCurveTo(61, 3, 61, r);
    c.lineTo(61, 61 - r); c.quadraticCurveTo(61, 61, 61 - r, 61); c.lineTo(r, 61);
    c.quadraticCurveTo(3, 61, 3, 61 - r); c.lineTo(3, r); c.quadraticCurveTo(3, 3, r, 3); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 38px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 32, 34);
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
    sp.userData.letter = text;
    return sp;
  }

  /* ---------------- clone a skinned rig ---------------- */
  function boneScaleChain(b, stop) {
    var s = new V3(1, 1, 1);
    while (b) {
      s.x *= b.scale.x; s.y *= b.scale.y; s.z *= b.scale.z;
      if (b === stop) break;
      b = b.parent;
    }
    return s;
  }

  /* What only the body-type shape adds on the way down to a bone. The model
     itself carries its own root scale (cm -> m), so the chain above the hips
     must not take part in this: only the bones we deliberately widened. */
  function shapeChain(b, shape) {
    var s = new V3(1, 1, 1);
    while (b) {
      var sh = shape && shape[b.name];
      if (sh) { s.x *= sh[0]; s.y *= sh[1]; s.z *= sh[2]; }
      b = b.parent;
    }
    return s;
  }  function cloneSkinned(source) {
    var clone = source.clone(true);
    var srcBones = [], srcMeshes = [];
    source.traverse(function (o) { if (o.isBone) srcBones.push(o); if (o.isSkinnedMesh) srcMeshes.push(o); });
    var dstBones = [], dstMeshes = [];
    clone.traverse(function (o) { if (o.isBone) dstBones.push(o); if (o.isSkinnedMesh) dstMeshes.push(o); });
    var map = new Map();
    srcBones.forEach(function (b, i) { map.set(b, dstBones[i]); });
    dstMeshes.forEach(function (m, i) {
      var src = srcMeshes[i];
      m.bindMatrix.copy(src.bindMatrix);
      m.bindMatrixInverse.copy(src.bindMatrixInverse);
      m.bind(new THREE.Skeleton(src.skeleton.bones.map(function (b) { return map.get(b); }), src.skeleton.boneInverses), m.bindMatrix);
      m.frustumCulled = false;
    });
    return clone;
  }

  /* ---------------- the fighting stance ----------------
     One definition, used by the match choreography (scene3d reads
     FPBOXER.stance), by the home preview and by the thumbnails, so the
     fighter stands the same way everywhere. A peek-a-boo / orthodox guard:
     the upper arm hangs almost straight down along the ribs (elev -84), the
     arm rolls inward about the humerus (armTwist) so the forearms come across
     the chest, and the forearm folds back up and forward (bend), so the gloves
     sit in FRONT of the cheekbones at chin height instead of beside the ears. */
  /* The guard the player sees in the face-off: the lead (left) hand carried
     low and out in front, the rear hand at the chin. Two clearly separate
     silhouettes, so an L punch and an R punch can be told apart at a glance —
     a doubled-up high guard stacks both gloves over the chest and reads as one
     fist. */
  var STANCE = {
    L: { elev: -68, azim: -6, bend: -34, armTwist: 6, roll: 0, snap: 0, cock: 0 },
    R: { elev: -80, azim: 26, bend: -115, armTwist: -15, roll: 0, snap: 0, cock: 0 }
  };

  /* ---------------- the fighter object ---------------- */
  var GLOVE_BASE = '#e33942';

  /* ---------------- referee costume -------------
     The boxer is one skinned mesh with one atlas, so the referee is dressed in
     the shader: each vertex knows which bone owns it (its heaviest skin
     weight), which decides shirt / trousers / shoe, and the shirt is painted
     with vertical stripes from its bind pose. Face, forearms and hands keep the
     texture, so he has a face and bare hands. */
  var REF_CLASS = {
    Hips: 2, LeftUpLeg: 2, RightUpLeg: 2, LeftLeg: 2, RightLeg: 2,
    LeftFoot: 3, RightFoot: 3, LeftToeBase: 3, RightToeBase: 3,
    Spine: 1, Spine01: 1, Spine02: 1, neck: 1,
    LeftShoulder: 1, RightShoulder: 1, LeftArm: 1, RightArm: 1
  };
  function costume_ref(mat, mesh) {
    var geo = mesh.geometry = mesh.geometry.clone();
    if (!geo.attributes.skinIndex || !mesh.skeleton) return;
    var sk = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    var bones = mesh.skeleton.bones;
    var n = geo.attributes.position.count;
    var cst = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var best = 0, bw = -1;
      for (var k = 0; k < 4; k++) {
        var w = sw.getComponent(i, k);
        if (w > bw) { bw = w; best = sk.getComponent(i, k); }
      }
      var bn = bones[best] && bones[best].name;
      cst[i] = REF_CLASS[bn] || 0;
    }
    geo.setAttribute('cstMask', new THREE.BufferAttribute(cst, 1));
    mat.onBeforeCompile = function (shader) {
      shader.vertexShader = 'attribute float cstMask;\nvarying float vCstMask;\nvarying vec3 vCstPos;\n'
        + shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n  vCstMask = cstMask;\n  vCstPos = position;');
      shader.fragmentShader = 'varying float vCstMask;\nvarying vec3 vCstPos;\n'
        + shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n' +
          '  if (vCstMask > 0.5) {\n' +
          '    if (vCstMask < 1.5) {\n' +
          '      float band = step(0.5, fract((vCstPos.x + vCstPos.z * 0.45) * 14.0));\n' +
          '      diffuseColor.rgb = mix(vec3(0.95,0.96,0.98), vec3(0.05,0.05,0.06), band);\n' +
          '    } else if (vCstMask < 2.5) {\n' +
          '      diffuseColor.rgb = vec3(0.055,0.06,0.075);\n' +
          '    } else {\n' +
          '      diffuseColor.rgb = vec3(0.02,0.021,0.025);\n' +
          '    }\n' +
          '  }');
    };
    mat.needsUpdate = true;
  }

  /* a black bow tie at the base of the neck, so the referee reads as a referee
     and not as a bare-chested boxer in stripes */
  function addBowTie(model, bone) {
    var neck = bone.neck || bone.Head;
    if (!neck) return;
    model.updateMatrixWorld(true);
    var wq = neck.getWorldQuaternion(new QT());
    var wp = neck.getWorldPosition(new V3());
    var modelQ = model.getWorldQuaternion(new QT());
    var fwd = new V3(0, 0, 1).applyQuaternion(modelQ);
    var tie = new THREE.Group();
    tie.name = 'Bow Tie';
    var fabric = new THREE.MeshStandardMaterial({ color: '#0b0d12', roughness: 0.5, metalness: 0.05 });
    var wingGeo = new THREE.BoxGeometry(5.0, 4.0, 1.6);
    [-1, 1].forEach(function (s) {
      var wing = new THREE.Mesh(wingGeo, fabric);
      wing.position.set(s * 3.0, 0, 0);
      wing.rotation.z = s * 0.22;
      tie.add(wing);
    });
    tie.add(new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.4, 1.8), fabric));
    var target = wp.clone().addScaledVector(fwd, 9.0).add(new V3(0, -3.0, 0));
    tie.position.copy(neck.worldToLocal(target.clone()));
    tie.quaternion.copy(wq.clone().invert().multiply(modelQ));
    neck.add(tie);
  }

  function build(id, gloveHex, opt) {
    if (!gltf) return null;
    opt = opt || {};
    var spec = FIGHTERS[id] || FIGHTERS.red;
    var root = new THREE.Group();
    root.name = 'boxer-' + id;
    var motion = new THREE.Group();          // ground motion: x / y / z / yaw / tilt / roll
    motion.name = 'Motion';
    root.add(motion);

    var model = cloneSkinned(gltf.scene);
    model.name = id + '-rig';
    model.scale.set(spec.build * spec.width, spec.build, spec.build * spec.width);
    motion.add(model);

    /* body type: widen / deepen the bones the referee and the heavyweight
       need; a bone's scale is never touched by an animation track, so it
       holds through every punch and clip */
    if (spec.shape) {
      model.traverse(function (o) {
        var s = o.isBone && spec.shape[o.name];
        if (s) o.scale.set(s[0], s[1], s[2]);
      });
    }

    /* material: one tinted copy per fighter */
    var baseMat = null;
    model.traverse(function (o) {
      if (!o.isSkinnedMesh) return;
      o.castShadow = !opt.noShadow; o.receiveShadow = false;
      if (!baseMat) {
        baseMat = o.material.clone();
        if (baseMat.map) baseMat.map = tinted_map(baseMat.map, id);
        if (opt.costume === 'ref') costume_ref(baseMat, o);
      }
      o.material = baseMat;
    });

    var bone = {};
    model.traverse(function (o) { if (o.isBone) bone[o.name] = o; });
    /* The torso's widening must not run down the arms: scaled at the hips and
       the spine, it also made the heavyweight's hands half again as wide as
       everyone else's, so they crowded out of the glove and the fists read as
       bare hands. The upper arm takes the inverse of what the chest chain
       added, so the limbs keep their own thickness and a glove fits every
       fighter the same way. */
    if (spec.shape) {
      ['LeftArm', 'RightArm'].forEach(function (n) {
        var b = bone[n];
        if (!b) return;
        var up = shapeChain(b.parent || b, spec.shape);
        b.scale.set(
          1 / Math.max(0.2, up.x),
          1 / Math.max(0.2, up.y),
          1 / Math.max(0.2, up.z));
      });
    }
    /* the spine scale would also widen the head: give the neck the inverse of
       what the chest chain adds, so the head keeps its size on a body that is
       much wider than it */
    if (spec.keepHead && bone.neck && bone.Spine02) {
      var up = shapeChain(bone.Spine02, spec.shape);
      bone.neck.scale.set(
        Math.max(0.5, spec.keepHead / Math.max(0.2, up.x)), 1,
        Math.max(0.5, spec.keepHead / Math.max(0.2, up.z)));
    }
    if (opt.costume === 'ref') addBowTie(model, bone);
    var bindQ = {}, bindW = {};
    model.updateMatrixWorld(true);
    Object.keys(bone).forEach(function (k) {
      bindQ[k] = bone[k].quaternion.clone();
      bindW[k] = bone[k].getWorldQuaternion(new QT());
    });

    /* gloves on the hand bones; every length here is in the skeleton's cm */
    var arms = {}, legs = {};
    ['L', 'R'].forEach(function (side) {
      var s = side === 'L' ? 1 : -1;
      var hand = bone[side === 'L' ? 'LeftHand' : 'RightHand'];
      var glove = null, mark = null;
      if (!opt.noGloves) {
        glove = new THREE.Group();
        glove.name = side + ' Glove';
        var mesh = new THREE.Mesh(gloveGeometry(), gloveMaterial(gloveHex || GLOVE_BASE));
        mesh.castShadow = true;
        glove.add(mesh);
        var band = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.4, 3.0, 16), gloveMaterial(spec.trim));
        band.position.y = 2.6; glove.add(band);
        mark = markerSprite(side, side === 'L' ? '#2f7fe0' : '#d24b44');
        mark.position.set(0, 23, 0);
        mark.scale.setScalar(0.14);
        glove.add(mark);
        /* The glove rides on the wrist, and the body type's bone scales are
           cancelled on it: the heavy's chest bones are 1.6x wide, and without
           this his glove came out an egg (13% taller than wide) and left the
           bare hand showing through it. Measured — not copied from the shape
           table — because the scale that reaches the hand is the whole spine
           chain, not just the entries in HEAVY_SHAPE. */
        var hs = hand.getWorldScale(new V3());
        var gk = Math.max(0.004, hs.y);
        glove.scale.set(
          gk / Math.max(0.002, hs.x),
          gk / Math.max(0.002, hs.y),
          gk / Math.max(0.002, hs.z));
        hand.add(glove);
      }
      arms[side] = {
        shoulder: bone[side === 'L' ? 'LeftArm' : 'RightArm'],
        elbow: bone[side === 'L' ? 'LeftForeArm' : 'RightForeArm'],
        hand: hand, glove: glove, mark: mark, side: s, sideName: side,
        upper: 0.236, fore: 0.256, gloveHex: gloveHex || GLOVE_BASE
      };
      /* a handful of points on the glove's own surface, kept in the mesh's
         local space: the contact reach has to work with where the glove
         actually is, not with where the wrist is, or a heavy hand whose fist
         points off the punch line stops a hand's width from the chin. */
      var samples = null;
      if (glove) {
        var gm = null;
        glove.traverse(function (o) { if (o.isMesh && !gm) gm = o; });
        if (gm && gm.geometry && gm.geometry.attributes.position) {
          var at = gm.geometry.attributes.position;
          var pick = Math.max(1, Math.floor(at.count / 180));
          samples = { mesh: gm, pts: [] };
          for (var vi = 0; vi < at.count; vi += pick) {
            samples.pts.push(new V3(at.getX(vi), at.getY(vi), at.getZ(vi)));
          }
        }
      }
      arms[side].gloveSamples = samples;
      legs[side] = {
        hip: bone[side === 'L' ? 'LeftUpLeg' : 'RightUpLeg'],
        knee: bone[side === 'L' ? 'LeftLeg' : 'RightLeg'],
        ankle: bone[side === 'L' ? 'LeftFoot' : 'RightFoot'],
        side: s
      };
    });

    var u = {
      id: id, spec: spec, gloveHex: gloveHex || GLOVE_BASE,
      /* the body's own sizes, so a spacing check can tell how close two men
         really are: a widened chest has to count as wider */
      headR: 0.115 * (spec.keepHead || 1),
      bodyR: { head: 0.115 * (spec.keepHead || 1), chest: 0.175 * (spec.width || 1),
               hips: 0.175 * (spec.width || 1) },
      mixer: new THREE.AnimationMixer(model), actions: {}, current: null, clipDef: null, lastMix: 0,
      motion: motion, model: model, bone: bone, bindQ: bindQ, bindW: bindW,
      arms: arms, legs: legs,
      clav: { L: bone.LeftShoulder, R: bone.RightShoulder },
      hips: bone.Hips, spine: bone.Spine02, spine1: bone.Spine01, chest: bone.Spine,
      neck: bone.neck, head: bone.Head, eyes: null,
      idle: 0
    };
    root.userData = u;
    root.userData.fall = motion;   // scene3d's vocabulary

    /* measure the rig: reach, leg lengths and the plant spots for the feet */
    model.updateMatrixWorld(true);
    var hipW = new V3(), kneeW = new V3(), ankleW = new V3();
    u.legLen = {};
    ['L', 'R'].forEach(function (side) {
      var L = legs[side];
      L.hip.getWorldPosition(hipW); L.knee.getWorldPosition(kneeW); L.ankle.getWorldPosition(ankleW);
      u.legLen[side] = [hipW.distanceTo(kneeW), kneeW.distanceTo(ankleW)];
    });
    /* per arm: the heavyweight's bones are scaled off the chest width, and
       the two arms do not come out the same length, so each one is measured
       on its own rather than borrowing the left arm's numbers */
    var shW = new V3(), elW = new V3(), haW = new V3();
    u.armLen = {};
    ['L', 'R'].forEach(function (side) {
      var a = arms[side];
      a.shoulder.getWorldPosition(shW); a.elbow.getWorldPosition(elW); a.hand.getWorldPosition(haW);
      u.armLen[side] = [shW.distanceTo(elW), elW.distanceTo(haW)];
    });
    u.armUpper = u.armLen.L[0];
    u.armFore = u.armLen.L[1];
    u.reach = u.armUpper + u.armFore;

    /* planted feet in model space: orthodox stance, left foot forward and
       pointing at the opponent, right foot back and turned out with the heel
       off the mat; the width is about shoulder width and the weight sits
       between the two feet. */
    u.footHome = {
      L: new V3(0.16, 0.148, 0.20),
      R: new V3(-0.17, 0.172, -0.15)
    };
    u.footYaw = { L: 0.12, R: -0.45 };
    u.footPitch = { L: 0, R: 0.14 };      // the rear heel rides off the mat
    Object.keys(u.footHome).forEach(function (side) {
      u.footHome[side].multiplyScalar(spec.build);
      u.footHome[side].x *= spec.width;
    });
    u.footBind = {};
    ['L', 'R'].forEach(function (side) {
      var f = new V3(); legs[side].ankle.getWorldPosition(f);
      u.footBind[side] = f;
    });
    u.ready = true;
    root.userData = u;
    return root;
  }

  /* ---------------- pose ---------------- */
  function deg(d) { return (d || 0) * Math.PI / 180; }
  function rotLocal(b, x, y, z, bind) {
    if (!b) return;
    b.quaternion.copy(bind).multiply(new QT().setFromEuler(new THREE.Euler(x || 0, y || 0, z || 0, 'XYZ')));
  }
  var _v1 = new V3(), _v2 = new V3(), _v3 = new V3(), _q1 = new QT(), _q2 = new QT(), _q3 = new QT(), _q4 = new QT(), _e1 = new THREE.Euler();

  function worldDirToLocal(boneObj, dirWorld) {
    boneObj.parent.updateWorldMatrix(true, false);
    boneObj.parent.getWorldQuaternion(_q1);
    return dirWorld.clone().applyQuaternion(_q2.copy(_q1).invert());
  }
  /* Aim a bone at a world direction, keeping its bind roll: the rotation is
     the shortest arc taken from the bone's own rest direction, so a leg that
     already points down never hits the 180-degree singularity. */
  function aimBone(boneObj, bindLocalQ, dirWorld) {
    var dl = worldDirToLocal(boneObj, dirWorld).normalize();
    var v = dl.applyQuaternion(_q2.copy(bindLocalQ).invert()).normalize();
    boneObj.quaternion.copy(bindLocalQ).multiply(_q3.setFromUnitVectors(AXIS_Y, v));
  }
  function setWorldQuat(boneObj, qWorld) {
    boneObj.parent.updateWorldMatrix(true, false);
    boneObj.parent.getWorldQuaternion(_q1);
    boneObj.quaternion.copy(_q2.copy(_q1).invert().multiply(qWorld));
  }

  /* Shoulder shrug: rotate the clavicle about the body's forward axis, the way
     a boxer hunches his shoulders behind the guard. `k` is in radians
     (0.10 ≈ 6°), so the neck disappears a little and the guard closes. The
     rotation is applied to the bone's current world orientation, so it does
     not depend on how the clavicle happens to be aimed at rest. */
  function liftShoulder(u, side, k, rootQ) {
    var c = u.clav && u.clav[side];
    if (!c) return;
    /* back to the bind pose first: the pose is rebuilt from scratch every
       frame, so the shrug must not pile up on the previous frame's */
    c.quaternion.copy(u.bindQ[c.name]);
    c.updateMatrixWorld(true);
    if (!k) return;
    var fwd = new V3(0, 0, 1).applyQuaternion(rootQ);
    var dq = _q4.setFromAxisAngle(fwd, (side === 'L' ? 1 : -1) * k);
    var wq = c.getWorldQuaternion(new QT());
    setWorldQuat(c, _q3.copy(dq).multiply(wq));
    c.updateMatrixWorld(true);
  }

  /* two-bone solve: returns the knee position for a hip→ankle target */
  function solveKnee(hipPos, anklePos, l1, l2, poleDir, out) {
    var axis = _v1.copy(anklePos).sub(hipPos);
    var d = axis.length();
    if (d < 1e-4) { out.copy(hipPos); return out; }
    axis.normalize();
    d = Math.min(d, (l1 + l2) * 0.999);
    var a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    var hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var pole = _v2.copy(poleDir).addScaledVector(axis, -poleDir.dot(axis));
    if (pole.lengthSq() < 1e-6) pole.set(0, 0, 1);
    pole.normalize();
    return out.copy(hipPos).addScaledVector(axis, a).addScaledVector(pole, hgt);
  }

  /* the pose object comes straight from scene3d's choreography */
  function applyPose(f, p) {
    var u = f.userData;
    if (!u || !u.ready) return;
    p = p || {};
    var motion = u.motion;
    motion.position.set(p.x || 0, p.y || 0, p.z || 0);
    /* where the choreography put him this frame, before any contact reach:
       the reach always pushes from here, so calling it twice in one frame (a
       still pins the clip frame, then reaches again) cannot double the step */
    u.baseX = p.x || 0; u.baseZ = p.z || 0;
    motion.rotation.set(p.tilt || 0, p.yaw || 0, p.roll || 0);

    /* body channels: vertical bob / dip, lateral sway, hip offset */
    var bodyY = (p.bob || 0) - (p.dip || 0) + (p.rise || 0);
    u.model.position.set(p.sway || 0, bodyY, p.hipZ || 0);

    var lean = p.lean || 0;
    var hipTwist = p.hipTwist || 0;
    var spineTwist = p.spineTwist || 0;
    var chestTwist = p.chestTwist || 0;

    rotLocal(u.hips, lean * 0.18, hipTwist, p.hipRoll || 0, u.bindQ.Hips);
    rotLocal(u.spine, lean * 0.42, spineTwist, 0, u.bindQ.Spine02);
    rotLocal(u.spine1, lean * 0.22, spineTwist * 0.35, 0, u.bindQ.Spine01);
    rotLocal(u.chest, lean * 0.18, chestTwist, 0, u.bindQ.Spine);
    rotLocal(u.neck, (p.neckPitch || 0) * 0.4 + (p.headPitch || 0) * 0.35,
      (p.headYaw || 0) * 0.4 - (hipTwist + spineTwist + chestTwist) * 0.30,
      (p.headRoll || 0) * 0.3, u.bindQ.neck);
    rotLocal(u.head, (p.headPitch || 0) * 0.65,
      (p.headYaw || 0) * 0.6 - (hipTwist + spineTwist + chestTwist) * 0.45,
      (p.headRoll || 0) * 0.7, u.bindQ.Head);

    u.model.updateMatrixWorld(true);
    var rootQ = new QT(); motion.getWorldQuaternion(rootQ);

    /* hunched shoulders ride on the clavicles, before the arms are aimed */
    ['L', 'R'].forEach(function (side) {
      liftShoulder(u, side, side === 'L' ? (p.shrugL || 0) : (p.shrugR || 0), rootQ);
    });
    u.model.updateMatrixWorld(true);

    /* ---- arms ---- */
    ['L', 'R'].forEach(function (side) {
      var a = u.arms[side];
      var pose = (side === 'L' ? p.L : p.R) || STANCE[side];
      var e = deg(pose.elev), z = deg(pose.azim), bend = deg(pose.bend);
      var armTwist = deg(pose.armTwist || 0);
      var dir = _v1.set(Math.sin(z) * Math.cos(e), Math.sin(e), Math.cos(z) * Math.cos(e)).normalize();
      var qb = _q3.setFromUnitVectors(NEG_Y, dir);          // the old rig's aim rotation
      var axis = _v3.set(1, 0, 0).applyQuaternion(qb);
      /* fold the forearm, then roll the whole arm around the upper arm: that
         humerus rotation is what brings the forearms across the chest and
         tucks the elbows in, which a fold on its own cannot do */
      var fore = dir.clone().applyAxisAngle(axis, bend).applyAxisAngle(dir, armTwist);
      /* shoulder → elbow → wrist, in world space */
      var duW = dir.clone().applyQuaternion(rootQ);
      aimBone(a.shoulder, u.bindQ[a.shoulder.name], duW);
      a.shoulder.updateMatrixWorld(true);
      var dfW = fore.clone().applyQuaternion(rootQ);
      aimBone(a.elbow, u.bindQ[a.elbow.name], dfW);
      /* wrist: same direction as the forearm, then the old glove twist */
      a.elbow.updateMatrixWorld(true);
      aimBone(a.hand, u.bindQ[a.hand.name], dfW);
      var cock = deg(pose.cock), roll = deg(pose.roll + pose.snap);
      if (cock || roll) {
        a.hand.quaternion.multiply(_q3.setFromEuler(_e1.set(cock, roll, 0, 'XYZ')));
      }
      a.hand.updateMatrixWorld(true);
      if (a.mark) a.mark.visible = false;
    });

    /* ---- legs ---- */
    var fallen = Math.abs(p.tilt || 0) > 0.15 || Math.abs(p.roll || 0) > 0.25 || p.legFree;
    if (fallen) {
      /* a knocked-down boxer's feet leave the mat: the pose's own leg channels
         drive the bones, otherwise the IK would keep the boots nailed down
         while the body falls over */
      ['L', 'R'].forEach(function (side) {
        var L = u.legs[side];
        var legV = side === 'L' ? (p.legL || 0) : (p.legR || 0);
        var kneeV = side === 'L' ? (p.kneeL || 0) : (p.kneeR || 0);
        var heelV = side === 'L' ? (p.heelL || 0) : (p.heelR || 0);
        rotLocal(L.hip, legV, 0, 0, u.bindQ[L.hip.name]);
        rotLocal(L.knee, kneeV, 0, 0, u.bindQ[L.knee.name]);
        rotLocal(L.ankle, heelV, 0, 0, u.bindQ[L.ankle.name]);
      });
    } else {
      /* standing: keep the feet planted and bend the knees */
      ['L', 'R'].forEach(function (side) {
        var L = u.legs[side];
        var home = u.footHome[side];
        var target = home.clone().applyMatrix4(u.model.matrixWorld);
        /* the ankle keeps the height it has standing on the mat: the body
           dips, bobs and sways above it. Letting the foot follow the body's
           drop would push both boots into the canvas. */
        target.y = u.footBind[side].y;
        var hipPos = L.hip.getWorldPosition(new V3());
        var lens = u.legLen[side];
        var kneePos = solveKnee(hipPos, target, lens[0], lens[1], _v2.set(0, 0.35, 1).applyQuaternion(rootQ), new V3());
        aimBone(L.hip, u.bindQ[L.hip.name], kneePos.clone().sub(hipPos).normalize());
        L.hip.updateMatrixWorld(true);
        var kneeW = L.knee.getWorldPosition(new V3());
        aimBone(L.knee, u.bindQ[L.knee.name], target.clone().sub(kneeW).normalize());
        L.knee.updateMatrixWorld(true);
        /* the foot keeps the angle it was modelled with, turned a little
           about the vertical: lead foot to the opponent, rear foot out — the
           foot the boxer pivots on */
        var yq = _q4.setFromAxisAngle(AXIS_Y, u.footYaw[side] || 0);
        var xq = _q3.setFromAxisAngle(_v1.set(1, 0, 0), u.footPitch[side] || 0);
        setWorldQuat(L.ankle, rootQ.clone().multiply(yq).multiply(xq).multiply(u.bindW[L.ankle.name]));
      });
    }
    u.model.updateMatrixWorld(true);

    /* the Mixamo layer, if one is playing, writes its bones last */
    if (u.mixer && u.current) {
      var now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      var dt = u.lastMix ? (now - u.lastMix) / 1000 : 0.016;
      u.lastMix = now;
      if (dt > 0.1) dt = 0.1;
      u.mixer.update(dt);
      if (u.clipDef && u.current.time >= u.clipDef.end - 0.01 && !u.current.__fading && !u.current.__hold) {
        u.current.__fading = true;
        u.current.fadeOut(0.22);
      }
      // once the fade is done the analytic pose owns the bones again
      if (u.current && u.current.__fading && u.current.getEffectiveWeight() < 0.001) {
        u.current = null; u.clipDef = null;
      }
    }
  }

  /* how far the glove's own surface is from a point (a head is a ball of
     radius `radius` around the bone), sampled off the mesh the player sees */
  function gloveGap(arm, point, radius) {
    var s = arm.gloveSamples;
    if (!s || !s.pts.length) return null;
    var v = new V3(), best = Infinity;
    s.mesh.updateWorldMatrix(true, false);
    for (var i = 0; i < s.pts.length; i++) {
      v.copy(s.pts[i]).applyMatrix4(s.mesh.matrixWorld);
      var d = v.distanceTo(point);
      if (d < best) best = d;
    }
    return best - radius;
  }

  /* Contact reach: put the punching glove where the punch should land, and
     let the body take up whatever the arm could not. It works in two steps —
     the wrist onto the aim point, then the glove's own leather onto the face —
     and the ground it may cover is capped by the caller, so a punch can never
     walk its thrower through the other man. */
  function reach(f, arm, targetWorld, weight, maxShift, face) {
    var u = f.userData;
    if (!u || !u.ready || weight <= 0) return;
    var shPos = new V3(), elPos = new V3(), glovePos = new V3();
    /* The arm's own lengths, read off the live skeleton. A body type scales the
       bones (the heavyweight's arm runs about a third longer than the number
       taken at build time), and aiming with the build-time figure put the
       elbow too close to the shoulder — the forearm then ended up short of the
       chin by exactly that error. */
    arm.shoulder.getWorldPosition(shPos);
    arm.elbow.getWorldPosition(elPos);
    arm.glove.getWorldPosition(glovePos);
    var limb = [shPos.distanceTo(elPos) || u.armUpper, elPos.distanceTo(glovePos) || u.armFore];
    function aimAt(point) {
      arm.shoulder.getWorldPosition(shPos);
      var knee = solveKnee(shPos, point, limb[0], limb[1], _v2.set(0, -0.9, -0.2), new V3());
      aimBone(arm.shoulder, u.bindQ[arm.shoulder.name], knee.clone().sub(shPos).normalize());
      arm.shoulder.updateMatrixWorld(true);
      arm.elbow.getWorldPosition(elPos);
      aimBone(arm.elbow, u.bindQ[arm.elbow.name], point.clone().sub(elPos).normalize());
      arm.shoulder.updateMatrixWorld(true);
      /* point the fist along the forearm. Left alone, a hand frozen at
         whatever angle the take gave it turns the glove edge-on to the punch
         and its leather ends a hand's width from the chin; aiming at the aim
         point itself is no use once the wrist has arrived there, so the line
         the fist should follow is the forearm's. */
      var fistDir = glovePos.clone().sub(elPos);
      if (fistDir.lengthSq() < 1e-6) fistDir = point.clone().sub(shPos);
      if (fistDir.lengthSq() > 1e-6) {
        aimBone(arm.hand, u.bindQ[arm.hand.name], fistDir.normalize());
        arm.hand.updateMatrixWorld(true);
      }
      arm.glove.getWorldPosition(glovePos);
    }
    /* start from the spot the choreography gave him, so a second reach in the
       same frame (the still hook) lands in exactly the same place */
    if (u.baseX != null) {
      u.motion.position.x = u.baseX;
      u.motion.position.z = u.baseZ;
      u.model.updateMatrixWorld(true);
    }
    aimAt(targetWorld);
    /* Close whatever is still left between the glove and the aim point by
       moving the body along the ground. This is measured from the glove's
       actual world position rather than from a bone length, so a rig whose
       arms are scaled (the heavyweight's right arm) still lands the hand on
       the target instead of stopping short. It only ever steps in, and stops
       as soon as a step no longer brings the glove closer, so the reach can
       never drag the body back out of the punch. Only the ground distance
       moves the man; he never floats up or sinks into the mat. */
    var budget = (maxShift == null ? 0.22 : maxShift) * Math.max(0, Math.min(1, weight));
    for (var it = 0; it < 4; it++) {
      var hx = targetWorld.x - glovePos.x, hz = targetWorld.z - glovePos.z;
      var hm = Math.hypot(hx, hz);
      if (hm < 0.012) break;
      var push = Math.min(hm, budget);
      if (push < 0.004) break;
      u.motion.position.x += hx / hm * push;
      u.motion.position.z += hz / hm * push;
      budget -= push;
      u.model.updateMatrixWorld(true);
      aimAt(targetWorld);
      if (Math.hypot(targetWorld.x - glovePos.x, targetWorld.z - glovePos.z) > hm - push * 0.5) break;
    }
    /* The wrist is on its aim point; now bring the glove's own surface to the
       face. This is the last few centimetres, and it is measured on the mesh,
       so a fist that sits at an angle to the arm still lands with its leather
       on the chin and not a hand's width short of it. */
    if (face && budget > 0.004) {
      for (var k = 0; k < 3; k++) {
        u.model.updateMatrixWorld(true);
        var gap = gloveGap(arm, face.point, face.radius);
        if (gap == null || gap <= 0.012) break;
        /* step the body toward the face, not toward the glove: on a hook the
           wrist can sit almost over the chin while the leather is still short
           of it, and a push along the wrist-to-face line would be no push at
           all */
        var fx = face.point.x - u.motion.position.x, fz = face.point.z - u.motion.position.z;
        var fm = Math.hypot(fx, fz);
        if (fm < 0.02) break;
        var step = Math.min(gap, budget);
        if (step < 0.004) break;
        u.motion.position.x += fx / fm * step;
        u.motion.position.z += fz / fm * step;
        budget -= step;
        u.model.updateMatrixWorld(true);
        aimAt(targetWorld);
      }
    }
  }

  /* small helper for the menu: one still frame of a fighter; it stands
     exactly the way he does in the ring */
  function poseForStill(f, twist) {
    stopClip(f, 0);
    applyPose(f, {
      x: 0, y: 0, z: 0, yaw: 0.30 + (twist || 0), bob: 0, dip: 0.05,
      L: Object.assign({}, STANCE.L),
      R: Object.assign({}, STANCE.R),
      lean: 0.09, headPitch: 0.10, headYaw: 0.10, hipTwist: 0.03, chestTwist: 0.02,
      shrugL: 0.11, shrugR: 0.11
    });
  }

  window.FPBOXER = {
    ready: function () { return !!gltf; },
    error: function () { return failed; },
    load: load,
    build: build,
    /* the referee shares the boxer rig, without gloves, in the striped shirt */
    buildCrew: function () { return build('ref', null, { noGloves: true, costume: 'ref', noShadow: true }); },
    applyPose: applyPose,
    reach: reach,
    /* put him back on the spot the choreography gave him, so a spacing check
       can be made before the reach has walked him anywhere */
    resetReach: function (f) {
      var u = f && f.userData;
      if (!u || u.baseX == null) return false;
      u.motion.position.x = u.baseX;
      u.motion.position.z = u.baseZ;
      u.model.updateMatrixWorld(true);
      return true;
    },
    poseForStill: poseForStill,
    loadClips: loadClips,
    clipsReady: function () { return !!clipDefs; },
    clipsError: function () { return clipsFailed; },
    hasClip: hasClip,
    /* how far a take lunges the body from its guard to its contact frame,
       in metres — the choreography subtracts it from the step it wants */
    clipLunge: function (role) {
      var def = clipByRole[role];
      if (!def || !def.hips || !def.times) return 0;
      var ts = def.times, hips = def.hips;
      var i0 = 0, ic = 0;
      for (var i = 1; i < ts.length; i++) {
        if (Math.abs(ts[i] - def.start) < Math.abs(ts[i0] - def.start)) i0 = i;
        if (Math.abs(ts[i] - def.contact) < Math.abs(ts[ic] - def.contact)) ic = i;
      }
      return Math.abs(hips[ic][2] - hips[i0][2]) / 100;
    },
    /* the take's own beats (guard → contact → end), so the choreography can
       line a defender's reaction up with the frame the glove arrives */
    clipMeta: function (role) {
      var def = clipByRole[role];
      if (!def) return null;
      return { role: role, start: def.start, contact: def.contact, end: def.end,
               duration: def.duration, rate: def.rate || 1 };
    },
    play: playClip,
    stop: stopClip,
    showClip: showClip,
    stance: STANCE,
    fighters: FIGHTERS,
    spec: function (id) { return FIGHTERS[id] || FIGHTERS.red; }
  };
})();
