/* kyndo — crumple a sheet of paper into a ball (WebGL2)

   window.kyndoCrumple(opts) → Promise<{ url, left, top, width, height }>
     canvas   a fixed, full-window <canvas>
     texture  an image or canvas: the sheet as it looks right now
     rect     { cx, cy, w, h, rot } the sheet on screen, CSS px (rot in degrees)
   Draws the sheet exactly where it was, shakes it, creases it and squeezes it
   into a ball. Resolves with a cut-out picture of the ball (and where it is on
   screen) so the page can carry on with a plain image. The canvas is left
   showing the last frame; the caller hides it.

   How: the sheet is a fine grid. Every point has two homes: where it lies on
   the flat sheet, and where it ends up on a lumpy ball (the sheet's centre at
   the front, its edges gathered round the back). Creases are ridged noise:
   sharp folds, lit flat per facet, so they catch the lamp like real paper.
*/
(function () {
  'use strict';

  const VS = `#version 300 es
precision highp float;
in vec2 aUV;
uniform vec2 uSize;
uniform float uT;
uniform float uCrinkle;
uniform float uR;
uniform float uSeed;
uniform float uFold;       // 0..1: how far the creasing has got (creases appear one by one)
uniform float uShake;      // 0..1: the first shake of the sheet
uniform float uTime;
uniform float uSqueeze;    // hands squeezing the ball: scales its size
uniform mat4 uModel;
uniform mat4 uProj;
out vec2 vUV;
out vec3 vPos;
out float vAO;
out vec3 vN;

vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
// ridged noise: sharp creases where the noise crosses zero
float ridged(vec3 p){
  float s = 0.0, a = 0.62;
  for (int i = 0; i < 2; i++) { s += a * (1.0 - abs(snoise(p))); p = p * 2.1 + 11.3; a *= 0.45; }
  return s;           // ~0 .. 0.9
}
// folds: each one a straight crease with a limited reach, like a real fold.
// Tent-shaped, so the paper stays flat between creases.
const int NF = 44;
uniform vec4 uFoldA[NF];   // centre.xy, direction.xy
uniform vec3 uFoldB[NF];   // height (sheet widths), reach, when it appears (0..1)
float folds(vec2 q){
  float z = 0.0;
  for (int i = 0; i < NF; i++) {
    vec2 c = uFoldA[i].xy;
    vec2 n = uFoldA[i].zw;
    float reach = uFoldB[i].y;
    float on = smoothstep(uFoldB[i].z, uFoldB[i].z + 0.1, uFold);   // a crease snaps in
    if (on <= 0.0) continue;
    float across = abs(dot(q - c, n));
    float tent = max(0.0, 1.0 - across / (0.45 * reach));
    float along = 1.0 - smoothstep(0.45 * reach, reach, length(q - c));
    z += on * uFoldB[i].x * tent * along;
  }
  return z;
}

uniform vec2 uStep;        // one grid cell in uv

// where a point of the sheet is right now (xyz) and how much light reaches it (w)
vec4 place(vec2 uv){
  float aspect = uSize.y / uSize.x;
  vec2 q = vec2(uv.x - 0.5, (0.5 - uv.y) * aspect);         // sheet coords, width 1
  float fz = folds(q);

  // flat sheet: first it's shaken (ripples run across it), then it creases
  vec3 flatP = vec3(q * uSize.x, 0.0);
  float ripple = sin(q.x * 11.0 - uTime * 34.0 + q.y * 4.0) * 0.6 + sin(q.y * 9.0 + q.x * 3.0 - uTime * 27.0) * 0.4;
  flatP.z += uShake * uSize.x * 0.016 * ripple * (0.35 + 1.3 * length(q));
  flatP.z += uSize.x * (fz + uCrinkle * 0.02 * (ridged(vec3(q * 2.6, uSeed)) - 0.5));
  flatP.xy *= 1.0 - 0.12 * uCrinkle;

  // its place on the ball. The edges come up towards you and close over the
  // writing, like hands crumpling a letter: the middle of the sheet ends up at
  // the back of the ball, the edges meet at the front, and the written side
  // faces inwards. What you see of the ball is the blank back of the paper.
  // d: 0 at the centre, 1 anywhere on the sheet's edge (not just the corners),
  // so every edge meets at the front and the ball closes with no gap
  float ph = atan(q.y, q.x);
  float edgeAt = min(0.5 / max(abs(cos(ph)), 1e-4), 0.5 * aspect / max(abs(sin(ph)), 1e-4));
  float d = clamp(length(q) / edgeAt, 0.0, 1.0);
  float th = 3.14159265 * 0.97 * pow(d, 0.8);
  vec3 dir = vec3(sin(th) * cos(ph), sin(th) * sin(ph), -cos(th));
  float bump = ridged(dir * 1.2 + uSeed);
  vec3 ball = dir * uR * uSqueeze * (0.72 + 0.4 * bump + 1.8 * fz);

  // the edges fold in first, the middle goes last (outside in)
  float delay = 0.45 * (1.0 - d);
  float e = clamp((uT - delay) / 0.55, 0.0, 1.0);
  e = e * e * (3.0 - 2.0 * e);

  // half-way it's a crushed mess, not a neat shape
  float mess = sin(3.14159265 * e);
  vec3 crush = vec3(snoise(vec3(q * 2.3, uSeed + 1.0)),
                    snoise(vec3(q * 2.3, uSeed + 5.0)),
                    snoise(vec3(q * 2.3, uSeed + 9.0)));
  vec3 p = mix(flatP, ball, e) + crush * uSize.x * 0.055 * mess;
  float ao = mix(1.0 + 1.2 * min(fz, 0.0), 0.7 + 0.45 * bump + 1.8 * fz, e);   // deep folds get less light
  return vec4(p, ao);
}

void main(){
  vec4 P = place(aUV);
  vec3 dx = place(aUV + vec2(uStep.x, 0.0)).xyz - P.xyz;
  vec3 dy = place(aUV + vec2(0.0, uStep.y)).xyz - P.xyz;
  vec4 w = uModel * vec4(P.xyz, 1.0);
  vPos = w.xyz;
  vN = mat3(uModel) * normalize(cross(dy, dx));
  vUV = aUV;
  vAO = P.w;
  gl_Position = uProj * w;
}`;

  const FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vPos;
in float vAO;
in vec3 vN;
uniform sampler2D uTex;
uniform vec3 uBack;
uniform vec3 uLight;
uniform vec3 uEye;
out vec4 o;
void main(){
  vec4 c = texture(uTex, vUV);
  if (c.a < 0.5) discard;
  vec3 n = normalize(vN);
  if (dot(n, uEye - vPos) < 0.0) n = -n;
  // the back of the sheet: plain paper, with the faintest shadow of the ink
  // showing through from the other side
  vec4 thru = textureLod(uTex, vUV, 5.0);
  vec3 back = uBack * mix(vec3(1.0), thru.rgb / max(thru.a, 0.001) / 0.93, 0.45);
  vec3 col = gl_FrontFacing ? c.rgb / c.a : back;
  float lam = max(dot(n, uLight), 0.0);
  float flatLam = max(uLight.z, 0.0);
  // lit so that the flat sheet looks exactly like the picture of it
  float s = (0.3 + 0.76 * lam) / (0.3 + 0.76 * flatLam);
  col *= clamp(s, 0.26, 1.06) * clamp(vAO, 0.55, 1.04);
  o = vec4(col, 1.0);
}`;

  function shader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  // column-major 4×4 helpers
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  };
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); };
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); };
  const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); };
  const trans = (x, y, z) => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]);

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function supported() {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch (_) { return false; }
  }

  function crumple({ canvas, texture, rect, slow = 1 }) {
    const vw = innerWidth;
    const vh = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) return Promise.reject(new Error('no webgl2'));

    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return Promise.reject(new Error(gl.getProgramInfoLog(prog)));
    gl.useProgram(prog);
    const U = (n) => gl.getUniformLocation(prog, n);

    // the grid
    const NX = 150;
    const NY = Math.round(NX * rect.h / rect.w);
    const uv = new Float32Array((NX + 1) * (NY + 1) * 2);
    let k = 0;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { uv[k++] = i / NX; uv[k++] = j / NY; }
    const idx = new Uint32Array(NX * NY * 6);
    k = 0;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      // counter-clockwise seen from the front (v runs down the page)
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aUV');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    // the sheet as a texture
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // camera: 1 world unit = 1 CSS px on the page plane (z = 0)
    const D = 2400;
    const f = D / (vh / 2);
    const near = 50, far = 6000;
    const proj = new Float32Array([
      f / (vw / vh), 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) / (near - far), -1,
      0, 0, (2 * far * near) / (near - far), 0,
    ]);
    const projView = mul(proj, trans(0, 0, -D));

    const R = Math.max(46, Math.min(150, rect.w * 0.13));
    const seed = Math.random() * 40;
    const ox = rect.cx - vw / 2;
    const oy = -(rect.cy - vh / 2);
    const rot0 = -rect.rot * Math.PI / 180;
    const spin = (Math.random() < 0.5 ? -1 : 1);

    gl.uniform2f(U('uSize'), rect.w, rect.h);
    gl.uniform1f(U('uR'), R);
    gl.uniform1f(U('uSeed'), seed);
    gl.uniformMatrix4fv(U('uProj'), false, projView);
    gl.uniform3f(U('uBack'), 0.9, 0.88, 0.85);
    const L = [0.05, 0.62, 0.78];
    const ll = Math.hypot(...L);
    gl.uniform3f(U('uLight'), L[0] / ll, L[1] / ll, L[2] / ll);
    gl.uniform3f(U('uEye'), 0, 0, D);
    gl.uniform1i(U('uTex'), 0);
    gl.uniform2f(U('uStep'), 1 / NX, 1 / NY);
    // the creases: random straight folds, some up, some down. The ones near the
    // edges appear first, the ones in the middle last: crumpled from outside in.
    const NF = 44;
    const fa = new Float32Array(NF * 4);
    const fb = new Float32Array(NF * 3);
    const aspect = rect.h / rect.w;
    for (let i = 0; i < NF; i++) {
      const a = Math.random() * Math.PI;
      const cx = (Math.random() - 0.5) * 1.05;
      const cy = (Math.random() - 0.5) * aspect * 1.05;
      const edge = Math.min(1, Math.hypot(cx, cy / aspect) / 0.62);       // 0 centre … 1 edge
      fa.set([cx, cy, Math.cos(a), Math.sin(a)], i * 4);
      fb.set([
        (Math.random() < 0.5 ? -1 : 1) * (0.01 + Math.random() * 0.026),
        0.2 + Math.random() * 0.38,
        Math.max(0, 0.72 * (1 - edge) + (Math.random() - 0.5) * 0.22),
      ], i * 3);
    }
    gl.uniform4fv(U('uFoldA[0]'), fa);
    gl.uniform3fv(U('uFoldB[0]'), fb);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);

    // the hands squeeze the ball twice at the end, turning it in between
    const SQUEEZE = [[0, 1.14], [1.22, 1.14], [1.4, 0.88], [1.52, 1.02], [1.66, 0.94], [1.8, 1.0]];
    const squeezeAt = (t) => {
      for (let i = 1; i < SQUEEZE.length; i++) {
        if (t <= SQUEEZE[i][0]) {
          const [t0, a] = SQUEEZE[i - 1];
          const [t1, b] = SQUEEZE[i];
          const u = smooth(0, 1, (t - t0) / (t1 - t0));
          return a + (b - a) * u;
        }
      }
      return 1;
    };

    const DUR = 1.9;
    let pose = null;
    function draw(t) {
      // 0–.45s: shaken, ripples run across it, the first creases at the edges
      // .3–1.25s: the edges fold in over the writing, creases everywhere, into a ball
      // 1.2–1.8s: squeezed tight, twice
      const shake = smooth(0, 0.06, t) * (1 - smooth(0.3, 0.5, t));
      const T = easeInOut(clamp01((t - 0.32) / 0.95));
      const fold = 0.22 * smooth(0.05, 0.4, t) + 0.78 * smooth(0.35, 1.0, t);
      const crinkle = smooth(0.1, 0.9, t);
      const jig = Math.sin(t * 52) * 0.03 * shake;
      const turn = easeInOut(clamp01((t - 1.25) / 0.6));
      const rx = -0.42 * T + Math.sin(t * 41) * 0.05 * shake - 0.25 * turn;
      const ry = spin * (0.75 * T + 0.7 * turn);
      const rz = rot0 + jig + spin * (0.55 * T + 0.3 * turn);
      const lift = Math.sin(Math.min(1, T) * Math.PI) * 90 + T * 40;
      const m = mul(trans(ox + Math.sin(t * 47) * 5 * shake, oy + Math.cos(t * 39) * 4 * shake, lift), mul(rotZ(rz), mul(rotY(ry), rotX(rx))));
      gl.uniformMatrix4fv(U('uModel'), false, m);
      gl.uniform1f(U('uT'), T);
      gl.uniform1f(U('uCrinkle'), crinkle);
      gl.uniform1f(U('uFold'), fold);
      gl.uniform1f(U('uShake'), shake);
      gl.uniform1f(U('uTime'), t);
      gl.uniform1f(U('uSqueeze'), squeezeAt(t));
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
      pose = { lift };
    }

    return new Promise((resolve) => {
      const t0 = performance.now();
      const frame = (now) => {
        const t = Math.min(DUR, (now - t0) / 1000 / slow);
        draw(t);
        if (t < DUR) { requestAnimationFrame(frame); return; }
        resolve(cut(pose.lift));
      };
      draw(0);
      requestAnimationFrame(frame);
    });

    // cut the ball out of the last frame
    function cut(lift) {
      const persp = D / (D - lift - R * 1.3);
      const half = R * 1.45 * persp;
      const cx = vw / 2 + ox;
      const cy = vh / 2 - oy;
      let sx = Math.max(0, Math.floor((cx - half) * dpr));
      let sy = Math.max(0, Math.floor((cy - half) * dpr));
      let sw = Math.min(canvas.width - sx, Math.ceil(half * 2 * dpr));
      let sh = Math.min(canvas.height - sy, Math.ceil(half * 2 * dpr));
      const c2 = document.createElement('canvas');
      c2.width = sw;
      c2.height = sh;
      const g = c2.getContext('2d', { willReadFrequently: true });
      g.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      // tight box around the paper
      const px = g.getImageData(0, 0, sw, sh).data;
      let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        if (px[(y * sw + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (x1 < 0) { x0 = 0; y0 = 0; x1 = sw - 1; y1 = sh - 1; }
      const pad = Math.round(2 * dpr);
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
      x1 = Math.min(sw - 1, x1 + pad); y1 = Math.min(sh - 1, y1 + pad);
      const out = document.createElement('canvas');
      out.width = x1 - x0 + 1;
      out.height = y1 - y0 + 1;
      out.getContext('2d').drawImage(c2, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
      let url = out.toDataURL('image/webp', 0.9);
      if (!url.startsWith('data:image/webp')) url = out.toDataURL('image/png');
      return {
        url,
        left: (sx + x0) / dpr,
        top: (sy + y0) / dpr,
        width: out.width / dpr,
        height: out.height / dpr,
      };
    }
  }

  window.kyndoCrumple = crumple;
  window.kyndoCrumple.supported = supported;
})();
