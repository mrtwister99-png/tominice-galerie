'use strict';

/*
 * Shadery efektu po klepnuti, prevzate z aplikace Tomovnice (Plasma.kt, ShadersMore.kt, Shaders.kt):
 * AGSL prepsane na GLSL jen nazvy typu. Pri uprave efektu v aplikaci je potreba prepsat i tady.
 * Jeden spolecny WebGL kontext; vysledek se kopiruje na platno ukazky.
 */

(function () {
  const TK = window.TK;
  if (!TK) return;

  const SOURCES = {};

  SOURCES.plasma = `
uniform vec2 size;
uniform float t;
uniform vec2 seed;
uniform vec3 c1;
uniform vec3 c2;

vec4 fx(vec2 p) {
    vec2 q = p / size;
    vec2 d = (q - seed) * vec2(size.x / size.y, 1.0);
    float r = length(d);
    float edge = (r - t * 1.7) * 4.0;
    float edge2 = (r - (t - 0.22) * 1.7) * 4.0;
    float ring = max(exp(-edge * edge), exp(-edge2 * edge2) * 0.85 * step(0.22, t));
    float wob = 0.5 + 0.5 * sin(r * 34.0 - t * 22.0 + sin(q.x * 15.0 + t * 9.0) * 1.8 + sin(q.y * 13.0 - t * 7.0));
    float m = ring * (0.55 + 0.45 * wob);
    float mixv = clamp(q.x + 0.3 * sin(t * 5.0 + q.y * 6.0), 0.0, 1.0);
    vec3 col = mix(c1, c2, mixv);
    float a = clamp(m * (1.0 - t * t) * 1.3, 0.0, 1.0);
    return vec4(vec3(col * a), float(a));
}`;

  SOURCES.orbit = `
uniform vec2 size;
uniform float pad;
uniform float rad;
uniform float sw;
uniform float a;
uniform float start;
uniform float prog;
uniform vec3 c1;
uniform vec3 c2;

vec4 fx(vec2 fc) {
    vec2 hs = size * 0.5;
    vec2 q0 = fc - hs;
    vec2 q = abs(q0) - (hs - pad) + rad;
    float dd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
    float dl = abs(dd + sw * 0.5) - sw * 0.5;
    float line = (1.0 - smoothstep(-0.5, 0.8, dl)) * (1.0 - smoothstep(-0.5, 0.5, dd + 0.0));
    float inside = 1.0 - smoothstep(-0.5, 0.5, dd);
    float glow = exp(-max(dl, 0.0) / (sw * 2.2)) * 0.5 * inside;
    float u = atan(q0.y, q0.x) / 6.2831853 + 0.5;
    float s = fract(u - start);
    float inArc = 1.0;
    if (prog < 0.999) inArc = smoothstep(prog + 0.004, prog - 0.004, s);
    float t = clamp(s / max(prog, 0.001), 0.0, 1.0);
    vec3 col = mix(c1, c2, t);
    col = mix(col, vec3(1.0), smoothstep(0.82, 1.0, t) * 0.6);
    float al = clamp((line + glow) * inArc * a, 0.0, 1.0);
    return vec4(vec3(col * al), float(al));
}`;

  SOURCES.ghost = `
uniform vec2 size;
uniform float pad;
uniform float rad;
uniform float q;
uniform float dens;
uniform vec3 c;

vec4 fx(vec2 fc) {
    vec2 hs = size * 0.5;
    vec2 q0 = fc - hs;
    float grow = 16.0 * dens * (1.0 - (1.0 - q) * (1.0 - q));
    float r = rad + grow;
    vec2 b = abs(q0) - (hs - pad + grow) + r;
    float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - r;
    float line = 1.0 - smoothstep(dens - 0.7, dens + 0.7, abs(d));
    float glow = exp(-abs(d) / (3.0 * dens)) * 0.3;
    float al = clamp((line + glow) * (1.0 - q) * 0.85 * smoothstep(0.0, 0.15, q), 0.0, 1.0);
    return vec4(vec3(c * al), float(al));
}`;

  SOURCES.paint = `
uniform vec2 size;
uniform float rad;
uniform float p;
uniform float a;
uniform float seed;
uniform vec3 c1;
uniform vec3 c2;

vec4 fx(vec2 fc) {
    vec2 hs = size * 0.5;
    vec2 q = abs(fc - hs) - hs + rad;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
    float inside = 1.0 - smoothstep(-1.0, 0.5, d);
    float ang = seed * 6.2831853;
    vec2 o = hs + vec2(cos(ang), sin(ang)) * hs * 0.9;
    float reach = length(size) * 1.05;
    vec2 v = fc - o;
    float dist = length(v);
    float wob = sin(atan(v.y, v.x) * 5.0 + seed * 20.0) * 0.04 * reach;
    float e = p * p * (3.0 - 2.0 * p);
    float front = e * reach * 1.15;
    float cover = 1.0 - smoothstep(front - 0.1 * reach + wob, front + wob, dist);
    vec3 col = mix(c1, c2, clamp(dist / reach, 0.0, 1.0) * 0.45);
    float k = (dist - front + wob) / (0.07 * reach);
    float sheen = exp(-k * k) * (1.0 - p);
    col = mix(col, vec3(1.0), sheen * 0.5);
    float al = inside * cover * a;
    return vec4(vec3(col * al), float(al));
}`;

  SOURCES.pop = `
uniform vec4 sp[18];
uniform vec4 ch[7];
uniform vec4 cb[7];
uniform float ca;
uniform float dens;
uniform float rad;
uniform vec3 c1;
uniform vec3 c2;

float sdBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec4 fx(vec2 p) {
    vec3 col = vec3(0.0);
    float acc = 0.0;
    for (int i = 0; i < 18; i++) {
        vec2 v = p - sp[i].xy;
        float r = sp[i].z;
        float d2 = dot(v, v);
        if (sp[i].w > 0.0 && d2 < r * r) {
            float al = (1.0 - smoothstep(r * 0.55, r, sqrt(d2))) * sp[i].w;
            vec3 sc = c1;
            if (mod(float(i), 3.0) < 0.5) sc = mix(c1, vec3(1.0), 0.6);
            col += sc * al;
            acc += al;
        }
    }
    if (ca > 0.0) {
        for (int i = 0; i < 7; i++) {
            vec2 lp = p - ch[i].xy;
            if (dot(lp, lp) < cb[i].z) {
                float cs = ch[i].z;
                float sn = ch[i].w;
                lp = vec2(cs * lp.x + sn * lp.y, -sn * lp.x + cs * lp.y);
                float dist = sdBox(lp, cb[i].xy, rad * 0.4);
                float al = (1.0 - smoothstep(-0.5 * dens, 0.5 * dens, dist)) * ca;
                col += c2 * al;
                acc += al;
            }
        }
    }
    float aa = clamp(acc, 0.0, 1.0);
    vec3 cc = min(col, vec3(aa));
    return vec4(vec3(cc), float(aa));
}`;

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl');
  const programs = {};

  function compile(type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
    return sh;
  }

  function program(name) {
    if (programs[name]) return programs[name];
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, 'attribute vec2 v; void main() { gl_Position = vec4(v, 0.0, 1.0); }'));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER,
      '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
      'uniform vec2 uOrg; uniform float uHeight;\n' + SOURCES[name] +
      '\nvoid main() { gl_FragColor = fx(vec2(gl_FragCoord.x, uHeight - gl_FragCoord.y) + uOrg); }'));
    gl.bindAttribLocation(p, 0, 'v');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p));
    programs[name] = p;
    return p;
  }

  if (gl) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', function () {
      Object.keys(programs).forEach(function (k) { delete programs[k]; });
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    });
  }

  /**
   * Nakresli shader `name` do obdelniku (x, y, w, h) v souradnicich `ctx`. (ox, oy) je souradnice shaderu v levem
   * hornim rohu; souradnice a uniformy jsou v bodech displeje (stejne jako px v aplikaci).
   */
  TK.shader = function (ctx, name, x, y, w, h, ox, oy, uniforms) {
    if (!gl || gl.isContextLost()) return;
    const scale = ctx.getTransform().a;
    const pw = Math.ceil(w * scale), ph = Math.ceil(h * scale);
    if (pw <= 0 || ph <= 0) return;
    if (canvas.width < pw) canvas.width = pw;
    if (canvas.height < ph) canvas.height = ph;
    const p = program(name);
    gl.useProgram(p);
    gl.viewport(0, 0, pw, ph);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(p, 'uOrg'), ox, oy);
    gl.uniform1f(gl.getUniformLocation(p, 'uHeight'), ph);
    Object.keys(uniforms).forEach(function (key) {
      const u = uniforms[key], at = gl.getUniformLocation(p, key);
      if (typeof u === 'number') gl.uniform1f(at, u);
      else if (u.length === 2) gl.uniform2fv(at, u);
      else if (u.length === 3) gl.uniform3fv(at, u);
      else gl.uniform4fv(at, u);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(canvas, 0, canvas.height - ph, pw, ph, x, y, pw / scale, ph / scale);
  };
})();
