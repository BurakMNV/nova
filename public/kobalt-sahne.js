import { kareButcesi, odakYoneticisi, sahneEtkinMi, sahneKoptu, tuvaliKoru } from './kare.js';
import { orbTarget, orbInterpolate } from './orb-state.js';

/* Nova · Personal AI Assistant — Tek Geçişli Yüksek Çözünürlüklü (HD) WebGL2 Sahnesi
   - Tek WebGL2 bağlamı (sıfır çift-tuval kasma): ./kobalt/astral-v3.webp
   - Trilinear mipmap + anizotropik süzme + doğal yüksek DPI (Retina) keskinliği
   - Akışkan ipek dalga hareketi, gezen kostik parıltısı, mercek parıltıları, zemin yansıma havuzu,
     eş merkezli zemin halkaları, 3 altın/amber yörünge parıltısı, yıldız tozu ve küre arkası amber+mavi hale */

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(2.0 * p - 1.0, 0.0, 1.0);
}`;

const STAGE_FRAG = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform sampler2D plate;
uniform float t, aspect, zoom, voice, speaking, listen, pulse, shock, hover, celebrate;
uniform vec2 center, mouse;
uniform float radius;
uniform vec3 stateColor;
uniform float stateGlow, stateRipple, statePhase;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float glow(vec2 p, vec2 size) {
  p /= size;
  return 1.0 / (1.0 + dot(p, p) * 3.0);
}

float dust(vec2 p, float s) {
  vec2 q = p * s + vec2(t * 0.14, t * 0.20);
  vec2 cell = floor(q);
  float h = hash(cell);
  if (h <= 0.93) return 0.0;
  vec2 v = fract(q) - 0.5 - 0.32 * sin(vec2(56.0, 157.0) * h + t * 0.32);
  // Işık hücre kenarına (en yakın 0.18) varmadan söner; yoksa hale kare hücrede kesilip dikdörtgen görünür.
  float yuvarlak = 1.0 - smoothstep(0.05, 0.17, length(v));
  return smoothstep(0.93, 1.0, h) * yuvarlak * glow(v, vec2(0.015 + 0.032 * h)) * (0.6 + 0.4 * sin(h * 157.0 + t * 1.35));
}

// İnce mavi/amber yörünge halkası + halka boyunca akan #ffb46b altın-amber parıltı ve yumuşak kuyruk
vec3 orbitRing(vec2 v, vec2 ab, float rot, float glintAngle, float dir, float warmPhase, float mask) {
  float c = cos(rot), s = sin(rot);
  vec2 o = vec2(v.x * c + v.y * s, -v.x * s + v.y * c);
  float k0 = length(o / ab);
  float k1 = length(o / (ab * ab));
  float ed = abs(k0 * (k0 - 1.0) / max(k1, 1e-4));
  float ea = atan(o.y / ab.y, o.x / ab.x);

  vec3 ringBlue  = vec3(0.42, 0.78, 1.00);
  vec3 ringAmber = vec3(1.00, 0.706, 0.420); // #ffb46b
  vec3 ringCore  = vec3(1.00, 0.96, 0.86);

  float warmArc = smoothstep(-0.08, 0.85, cos(ea - warmPhase));
  vec3 ringCol = mix(ringBlue, ringAmber, warmArc * 0.88);
  float line = exp(-ed * 860.0) * 0.42 + exp(-ed * 165.0) * 0.10;

  // Halka boyunca akan parıltı ve arkasındaki yumuşak kuyruk
  float da = mod((glintAngle - ea) * dir + 6.2831853, 6.2831853);
  float trail = exp(-da * 2.8) * smoothstep(2.4, 0.0, da);
  vec3 res = ringCol * line * (0.72 + 0.28 * warmArc);
  res += mix(ringAmber, ringCore, 0.35) * (exp(-ed * 560.0) * 0.72 + exp(-ed * 110.0) * 0.20) * trail;

  vec2 gp = ab * vec2(cos(glintAngle), sin(glintAngle));
  vec2 gv = o - gp;
  float g2 = dot(gv, gv);
  res += ringCore * exp(-g2 * 36000.0) * 1.40;
  res += ringAmber * (exp(-g2 * 4800.0) * 0.86 + exp(-g2 * 640.0) * 0.24);
  return res * mask;
}

void main() {
  const float TAU = 6.2831853;
  vec3 cyanIce   = vec3(0.32, 0.80, 1.00);
  vec3 royalBlue = vec3(0.11, 0.45, 1.00);
  vec3 lilac     = vec3(0.75, 0.58, 1.00);
  vec3 emerald   = vec3(0.24, 0.96, 0.84);
  vec3 amber     = vec3(1.00, 0.69, 0.36);
  vec3 champagne = vec3(1.00, 0.86, 0.64);
  vec3 glintGold = vec3(1.00, 0.706, 0.420);

  vec2 q = uv - 0.5;
  q.x /= zoom;
  vec2 p = q * 0.982 + 0.5 + mouse * 0.0055;
  float a = t * 0.36;
  float upper = 1.0 - smoothstep(0.50, 0.78, p.y);
  float wave = sin(a + q.x * 6.6 + q.y * 2.1);
  float tide = sin(a * 0.80 - q.y * 7.2 + q.x * 3.2);
  p.y += upper * (0.013 * wave + 0.006 * tide) + 0.003 * cos(3.0 * p.x + a);
  p.x += 0.007 * sin(5.6 * p.y + a * 0.85) + 0.004 * tide;
  p = mix(q + 0.5, p, smoothstep(vec2(0.0), vec2(0.08), 0.5 - abs(q)));

  // Tek hızlı doku okuması (astral-v3.webp) + koyu uzay derinliğini koruyan renk canlılığı ve bloom
  vec3 base = texture(plate, p).rgb;
  float luma = dot(base, vec3(0.2126, 0.7152, 0.0722));
  vec3 vivid = max(mix(vec3(luma), base, 1.28), 0.0);
  float brightness = max(vivid.b, max(vivid.g, vivid.r));

  // Parlak ipek ışık şeritleri ve su kostikleri üstünde akan canlı optik parıltı + kontrollü bloom
  float path = length((p - vec2(0.52, 0.46)) * vec2(0.84, 1.25));
  float phase = atan(p.y - 0.42, p.x - 0.53);
  float flow = 0.5 + 0.5 * sin(phase * 3.0 + path * 10.5 - t * 0.92);
  float flow2 = 0.5 + 0.5 * sin(p.x * 8.5 - p.y * 4.8 - t * 1.12);

  // Koyu alanları derin tutarken parlak mavi/amber ipek şeritleri canlandır
  float darkAnchor = 0.74 + 0.26 * smoothstep(0.06, 0.42, brightness);
  vec3 col = vivid * darkAnchor * (0.98 + 0.07 * wave + 0.16 * flow);
  col += vivid * pow(brightness, 2.5) * 0.16;
  col += mix(mix(lilac, cyanIce, smoothstep(0.14, 0.84, p.x)), amber, 0.40 * smoothstep(0.58, 0.95, p.x) * flow2) * (pow(flow, 5.5) * 0.28 + pow(flow2, 6.0) * 0.14) * brightness;

  // Üst şeritlerde zarifçe süzülen ince anamorfik mercek parıltıları
  vec2 flareA = p - vec2(0.145 + 0.055 * sin(a * 0.81), 0.145 - 0.022 * sin(a * 0.81));
  vec2 flareB = p - vec2(0.845 + 0.050 * sin(a * 1.08), 0.24 + 0.014 * sin(a * 1.08));
  col += mix(lilac, cyanIce, 0.52) * (0.30 * glow(flareA, vec2(0.16, 0.011)) + 0.22 * glow(flareA, vec2(0.036, 0.040)));
  col += mix(cyanIce, amber, 0.28) * (0.26 * glow(flareB, vec2(0.16, 0.010)) + 0.18 * glow(flareB, vec2(0.038, 0.038)));

  // Yansımalı koyu cam zeminde keskin 4 eş merkezli platform halkası (karanlık aralıklar korunur)
  // İçte beyaz-sıcak çekirdek, dışa doğru elektrik mavi; altta zemine yansıma
  vec2 floorOrigin = vec2(center.x, 0.822);
  vec2 floorCenter = (p - floorOrigin) * vec2(1.0, 5.5);
  float phi = atan(floorCenter.y, floorCenter.x);
  float floorDist = length(floorCenter);
  float floorBreath = 0.90 + 0.10 * sin(t * 1.15);
  float floorPulse = (0.78 + pulse * 0.36 + 0.26 * pow(0.5 + 0.5 * sin(3.0 * phi - t * 0.95), 4.0)) * floorBreath;

  vec3 hotWhite = vec3(1.00, 0.97, 0.92);
  vec3 warmRing = mix(hotWhite, champagne, 0.55);
  vec3 midBlue  = mix(vec3(0.76, 0.95, 1.00), cyanIce, 0.55);
  vec3 outBlue  = mix(cyanIce, royalBlue, 0.34);

  // İç 2 halka: keskin beyaz-sıcak çekirdek + sıkı amber hale (halkalar arası koyu boşluk net görünür)
  col += hotWhite * 0.95 * floorPulse * exp(-abs(floorDist - 0.095) * 240.0);
  col += mix(champagne, amber, 0.55) * 0.24 * floorPulse * exp(-abs(floorDist - 0.095) * 64.0);
  col += warmRing * 0.85 * floorPulse * exp(-abs(floorDist - 0.140) * 230.0);
  col += amber * 0.20 * floorPulse * exp(-abs(floorDist - 0.140) * 62.0);
  // Dış 2 halka: keskin elektrik buz-mavi + sıkı kobalt hale
  col += midBlue * 0.82 * floorPulse * exp(-abs(floorDist - 0.195) * 225.0);
  col += cyanIce * 0.20 * floorPulse * exp(-abs(floorDist - 0.195) * 58.0);
  col += outBlue * 0.80 * floorPulse * exp(-abs(floorDist - 0.252) * 220.0);
  col += royalBlue * 0.24 * floorPulse * exp(-abs(floorDist - 0.252) * 52.0);
  // Merkez çok yumuşak sıcak çekirdek dokunuşu
  col += mix(champagne, amber, 0.45) * glow(floorCenter, vec2(0.055, 0.055)) * (0.11 * floorBreath);

  // Zemin yansıması: komut kutusunun camından süzülen derin mavi/amber yansıma
  float reflMask = smoothstep(0.835, 0.885, p.y) * (1.0 - smoothstep(0.92, 0.995, p.y));
  vec2 reflCoord = (p - vec2(center.x, 0.878)) * vec2(1.0, 2.9);
  float reflDist = length(reflCoord);
  col += mix(amber, champagne, 0.40) * exp(-abs(reflDist - 0.118) * 20.0) * 0.13 * reflMask;
  col += mix(royalBlue, cyanIce, 0.52) * exp(-abs(reflDist - 0.222) * 18.0) * 0.18 * reflMask;

  vec2 pool = vec2((p.x - center.x) * aspect, (p.y - 0.822) * 2.75);
  col += mix(mix(royalBlue, cyanIce, 0.50), amber, 0.18) * exp(-dot(pool * vec2(1.55, 2.2), pool * vec2(1.55, 2.2))) * (0.16 + 0.14 * speaking + 0.24 * voice + 0.10 * hover);

  // İki katmanlı keskin optik yıldız tozu
  vec2 v = (uv - center) * vec2(aspect, 1.0);
  float d = length(v) / max(radius, 0.045);
  float angle = atan(v.y, v.x);
  float shimmer = dust(v + mouse * 0.022, 32.0) + 0.55 * dust(v * 0.76 + mouse * 0.06, 68.0);
  col += mix(lilac, cyanIce, 0.5 + 0.5 * sin(wave * 1.4 + t * 0.35)) * shimmer * (0.20 + 0.72 * brightness);

  // Yörünge halkaları (ince mavi + kısmi amber) ve halka boyunca yavaş akan 3 altın/amber parıltı (18.5 / 21 / 25 sn)
  float orbClear = smoothstep(0.92, 1.04, d);
  vec2 wmOff = vec2((uv.x - center.x) * aspect, uv.y - (center.y + radius * 1.25));
  float wmMask = smoothstep(0.045, 0.12, length(wmOff * vec2(0.95, 1.55)));
  float ringMask = orbClear * (0.12 + 0.88 * wmMask);
  col += orbitRing(v, vec2(radius * 2.26, radius * 0.96), -0.235,  t * (TAU / 21.0) + 0.55,  1.0,  0.85, ringMask);
  col += orbitRing(v, vec2(radius * 1.98, radius * 1.38), -0.140, -t * (TAU / 25.0) + 2.45, -1.0,  2.65, ringMask);
  col += orbitRing(v, vec2(radius * 1.68, radius * 1.62), -0.380,  t * (TAU / 18.5) + 4.20,  1.0, -0.95, ringMask * 0.85);

  // Gerçekçi, asimetrik sinematik hacimsel ışık hüzmeleri + küre arkası sıcak amber/mavi hale
  float dist = max(0.0, d - 0.92);
  float s1 = pow(0.5 + 0.5 * sin(angle * 3.0 + 0.55 * sin(angle * 2.0 - t * 0.42) + t * 0.38), 3.0);
  float s2 = pow(0.5 + 0.5 * cos(angle * 5.0 - 0.45 * sin(angle * 3.0 + t * 0.35) - t * 0.52), 4.0);
  float s3 = pow(0.5 + 0.5 * sin(angle * 8.0 + 0.65 * cos(angle * 4.0 - t * 0.28) + t * 0.64), 6.0);
  float volumetricShafts = (0.42 * s1 + 0.32 * s2 + 0.20 * s3) * exp(-dist * (2.6 - voice * 0.85));
  float diagBeam = exp(-abs(v.y * 0.86 + v.x * 0.50) * 20.0) * exp(-dist * 2.8) * (0.18 + 0.10 * sin(t * 0.9));
  float horizFlare = exp(-abs(v.y) * 36.0) * exp(-abs(v.x) * 2.8) * (0.10 + 0.14 * speaking + 0.22 * voice);

  // Küre arkası sıcak amber + elektrik mavi yumuşak radyal hale (küreyi sıkı sarar, Nova metnine taşmaz)
  float warmBreath = 0.90 + 0.10 * sin(t * 0.95);
  vec2 vn = v / max(radius, 0.045);
  vec2 warmPosA = vn - vec2(-0.16, 0.18);
  vec2 warmPosB = vn - vec2(0.24, -0.22);
  col += glintGold * (exp(-dot(warmPosA, warmPosA) * 1.75) * 0.28 + exp(-dot(warmPosB, warmPosB) * 1.95) * 0.16) * warmBreath;
  col += mix(royalBlue, cyanIce, 0.45) * exp(-dot(vn, vn) * 1.35) * (0.28 * warmBreath);

  vec3 hue = mix(royalBlue, cyanIce, 0.54 + 0.32 * cos(angle * 2.0 + a * 1.4));
  hue = mix(hue, lilac, 0.20 * (0.5 + 0.5 * sin(angle * 3.0 - a * 1.3)));
  hue = mix(hue, amber, 0.36 * smoothstep(0.15, 0.9, cos(angle + 0.75)));
  hue = mix(hue, stateColor, 0.25 + 0.45 * stateGlow);
  if (celebrate > 0.005) hue = mix(hue, emerald, celebrate * 0.55);

  float idleBreath = 0.20 + 0.06 * sin(t * 1.15);
  float strength = idleBreath + speaking * 0.42 + voice * 1.05 + listen * 0.24 + pulse * 0.20 + hover * 0.18;
  float softAura = exp(-dist * 3.8) * (0.30 + 0.22 * speaking + 0.36 * voice + 0.16 * hover);
  float tightRim = exp(-dist * 10.5) * (0.36 + 0.34 * voice + 0.18 * hover);
  float idleRipple = exp(-abs(dist - fract(t * 0.22) * 0.78) * 24.0) * (1.0 - fract(t * 0.22)) * 0.065;
  float ripple = exp(-abs(dist - fract(t * 0.54) * 0.84) * 28.0) * (1.0 - fract(t * 0.54));
  float shockRing = shock > 0.005 ? exp(-abs(dist - (1.0 - shock) * 1.38) * 18.0) * shock * 0.60 : 0.0;
  float celRing = celebrate > 0.005 ? exp(-abs(dist - (1.0 - celebrate) * 1.45) * 18.0) * celebrate * 0.54 : 0.0;

  vec3 rimHue = mix(hue, champagne, 0.50 * smoothstep(0.0, 0.8, cos(angle + 0.75)));
  col += hue * (strength * volumetricShafts + softAura + idleRipple + (0.14 * speaking + 0.08 * listen) * ripple + shockRing);
  // Procedural contour follows the voice state and audio envelope.
  float contour = 1.025 + stateRipple * 0.055 * sin(angle * 7.0 - statePhase);
  contour += voice * 0.035 * sin(angle * 11.0 + statePhase * 1.7);
  float edge = exp(-abs(d - contour) * 34.0);
  col += stateColor * edge * stateGlow * (0.13 + stateRipple * 0.26);
  col += rimHue * tightRim;
  col += mix(cyanIce, vec3(0.92, 0.97, 1.0), 0.55) * (diagBeam + horizFlare);
  col += emerald * celRing;
  col += cyanIce * listen * exp(-dist * 3.6) * 0.32;

  // Nova wordmark ve alt satır arkasında koyu kadife derinlik (kontrast ve okunurluk için)
  col *= 0.64 + 0.36 * wmMask;

  // İmleç etrafında çok ince ortam parıltısı (komut kutusu arkasında sabit dikdörtgen parlama yok!)
  vec2 ptr = (uv - (mouse + 0.5)) * vec2(aspect, 1.0);
  col += mix(cyanIce, lilac, 0.5 + 0.5 * sin(t * 0.7)) * glow(ptr, vec2(0.16, 0.16)) * 0.04;
  if (pulse > 0.01) {
    col += cyanIce * glow(vec2(uv.x - 0.5, uv.y - 0.89), vec2(0.36, 0.10)) * (0.12 * pulse);
  }

  col *= 1.0 - 0.14 * smoothstep(0.84, 0.98, uv.y);
  vec3 shoulder = max(col - 0.90, 0.0);
  col = min(col, vec3(0.90)) + 0.10 * (1.0 - exp(-shoulder * 6.0));
  pixel = vec4(col, 1.0);
}`;

function compile(gl, vertSrc, fragSrc) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertSrc], [gl.FRAGMENT_SHADER, fragSrc]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('[kobalt-stage]', gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[kobalt-stage link]', gl.getProgramInfoLog(program));
    return null;
  }
  return program;
}

export function startKobaltStage(root, orb, motion) {
  const butce = kareButcesi();
  const layer = document.createElement('canvas');
  layer.id = 'astral';
  layer.className = 'kobalt-webgl';
  layer.setAttribute('aria-hidden', 'true');
  root.prepend(layer);

  const gl = layer.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) { layer.remove(); return false; }

  const stageProg = compile(gl, VERTEX, STAGE_FRAG);
  if (!stageProg) { layer.remove(); return false; }
  const ac = new AbortController();
  const { signal } = ac;
  const tuvaliGoster = tuvaliKoru(layer, signal);
  gl.useProgram(stageProg);
  const u = Object.fromEntries(
    ['t', 'aspect', 'zoom', 'voice', 'speaking', 'listen', 'pulse', 'shock', 'hover', 'celebrate', 'stateColor', 'stateGlow', 'stateRipple', 'statePhase', 'center', 'radius', 'mouse']
      .map((k) => [k, gl.getUniformLocation(stageProg, k)]),
  );

  let ready = false;
  // Sahne duraklatılmışken de (Sohbet, Analiz…) boyut değişince ya da pencere geri gelince bir kare çizilir.
  let tekKare = false;
  // Küre gizli sekmede ölçülemez; ölçüsüz çizim ekranı griye boyar, o ana dek sabit resim kalır.
  let olculdu = false;
  let frame = 0, last = 0, elapsed = 0, audio = 0, talk = 0, listen = 0, ink = 0, shock = 0, hover = 0, targetHover = 0, celebrate = 0;
  let timer;
  let tx = 0, ty = 0, x = 0, y = 0, quality = 1, slow = 0, fast = 0;
  let lastLevel;
  let orbVisual = orbTarget('uyku'), orbPhase = 0;
  const odak = odakYoneticisi({
    signal,
    etkinMi: () => sahneEtkinMi() || ink > 0.05 || shock > 0.05 || celebrate > 0.05,
    onDegisim: ({ odakli, durdu }) => {
      if (durdu) {
        cancelSchedule();
        last = 0;
        butce.sifirla();
      } else if (odakli) {
        resetSchedule();
      } else {
        last = 0;
        butce.sifirla();
        schedule();
      }
    },
  });

  function resize() {
    const box = root.getBoundingClientRect();
    const core = orb.getBoundingClientRect();
    if (!box.width || !box.height) return;

    // 1080p piksel bütçesi -> net HD görüntü + 0 GPU kasma
    const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2073600 / (box.width * box.height))) * quality;
    const w = Math.max(1, Math.round(box.width * ratio));
    const h = Math.max(1, Math.round(box.height * ratio));
    if (layer.width !== w) layer.width = w;
    if (layer.height !== h) layer.height = h;
    gl.viewport(0, 0, w, h);
    gl.uniform1f(u.zoom, box.width < 760 ? 1.65 : 1.0);
    gl.uniform1f(u.aspect, box.width / box.height);
    if (core.width) {
      olculdu = true;
      gl.uniform2f(u.center, (core.left + core.width / 2 - box.left) / box.width, (core.top + core.height / 2 - box.top) / box.height);
      gl.uniform1f(u.radius, (orb.offsetWidth * 0.49) / box.height);
    }
    tekKare = true;
    schedule();
  }

  function schedule(now) {
    if (frame || timer !== undefined || !ready || !olculdu || document.hidden || (motion.matches && !tekKare) || (odak.durdu() && !tekKare)) return;
    if (now === undefined) frame = requestAnimationFrame(render);
    else timer = butce.sonra(now, () => {
      timer = undefined;
      schedule();
    });
  }

  function cancelSchedule() {
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    timer = undefined;
  }

  function render(now) {
    frame = 0;
    if (!ready || document.hidden || (motion.matches && !tekKare) || (odak.durdu() && !tekKare)) return;
    const state = orb.parentElement?.dataset.ses || 'uyku';
    const tabanFps = state === 'konusuyor' || state === 'dinliyor' || state === 'dusunuyor' || state === 'calisiyor' || ink > 0.24 || shock > 0.4 || celebrate > 0.2 ? 60 : 18;
    const fps = Math.min(tabanFps, odak.azamiFps());
    if (!butce.hazir(now, fps)) {
      schedule(now);
      return;
    }

    const interval = last ? now - last : 1000 / fps;
    last = now;
    const dt = Math.min(interval, 50) * 0.001 * odak.hizCarpani(now);
    elapsed += dt;
    orbVisual = orbInterpolate(orbVisual, orbTarget(state), dt);
    orbPhase += dt * orbVisual.speed * 3;

    if (odak.odakli()) {
      slow = interval > 1000 / fps + 14 ? slow + 1 : Math.max(0, slow - 1);
      fast = interval < 1000 / fps + 6 ? fast + 1 : 0;
      if (slow > 24 && quality > 0.85) { quality = Math.max(0.85, quality - 0.1); slow = fast = 0; resize(); }
      if (fast > 240 && quality < 1) { quality = Math.min(1, quality + 0.1); fast = slow = 0; resize(); }
    }

    const playing = state === 'konusuyor';
    const amp = playing ? Math.min(1, window.orkestraSes?.seviye() || 0) : 0;
    audio += (amp - audio) * (1 - Math.exp(-dt * (amp > audio ? 22 : 6)));
    talk += (Number(playing) - talk) * (1 - Math.exp(-dt * 7));
    listen += (Number(state === 'dinliyor' || state === 'calisiyor') - listen) * (1 - Math.exp(-dt * 6));
    hover += (targetHover - hover) * (1 - Math.exp(-dt * 8));
    x += (tx - x) * dt * 3.4;
    y += (ty - y) * dt * 3.4;
    ink *= Math.exp(-dt * 2.8);
    shock = Math.max(0, shock - dt * 0.85);
    celebrate = Math.max(0, celebrate - dt * 0.45);

    const level = audio > 0.002 ? audio.toFixed(3) : '0';
    if (level !== lastLevel) {
      orb.style.setProperty('--level', level);
      lastLevel = level;
    }

    gl.uniform2f(u.mouse, x, y);
    gl.uniform1f(u.t, elapsed);
    gl.uniform1f(u.voice, audio);
    gl.uniform1f(u.speaking, talk);
    gl.uniform1f(u.listen, listen);
    gl.uniform1f(u.pulse, ink);
    gl.uniform1f(u.shock, shock);
    gl.uniform1f(u.hover, hover);
    gl.uniform1f(u.celebrate, celebrate);
    gl.uniform3fv(u.stateColor, orbVisual.color);
    gl.uniform1f(u.stateGlow, orbVisual.glow);
    gl.uniform1f(u.stateRipple, orbVisual.ripple);
    gl.uniform1f(u.statePhase, orbPhase);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!layer.classList.contains('ready')) layer.classList.add('ready');
    tuvaliGoster();
    tekKare = false;
    odak.tazele();
    schedule(now);
  }

  const art = new Image();
  art.decoding = 'async';
  art.onload = () => {
    if (signal.aborted) return;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
    }
    ready = true;
    resize();
  };
  art.src = new URL('./kobalt/astral-v3.webp', import.meta.url).href;

  const observer = new ResizeObserver(resize);
  observer.observe(root);
  observer.observe(orb);
  if (orb.parentElement) observer.observe(orb.parentElement);

  layer.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    ready = false;
    cancelSchedule();
    observer.disconnect();
    ac.abort();
    layer.remove();
    sahneKoptu(() => startKobaltStage(root, orb, motion));
  }, { signal });
  root.addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true, signal });
  orb.addEventListener('pointerenter', () => { targetHover = 1; }, { signal });
  orb.addEventListener('pointerleave', () => { targetHover = 0; }, { signal });
  window.addEventListener('orkestra:nabiz', () => { shock = 1; ink = Math.min(1, ink + 0.72); }, { signal });
  window.addEventListener('orkestra:teslim', () => { celebrate = 1; shock = Math.max(shock, 0.75); ink = Math.min(1, ink + 0.85); }, { signal });
  function resetSchedule() {
    cancelSchedule();
    last = 0;
    butce.sifirla();
    tekKare = true;
    schedule();
  }
  document.addEventListener('visibilitychange', resetSchedule, { signal });
  motion.addEventListener('change', resetSchedule, { signal });
  return true;
}
