import { useEffect, useRef, useState } from "react";
import type { Vibe } from "../lib/discipline";
import { cn } from "../utils/cn";

/**
 * The Ritual sphere.
 *
 * A single, wordless body of light. It is raymarched from a signed-distance
 * field, so it has real depth, real internal scattering and a real rim.
 * Three things give it life:
 *
 *  - domain-warped noise flows through the body like weather inside glass
 *  - a Fresnel rim throws light out at grazing angles
 *  - a soft emissive core burns through the surface from the inside
 *
 * Light does not stop at the edge: it bleeds into the surrounding dark, so
 * the sphere reads as free-floating and self-luminous rather than pasted on.
 *
 * Every emotion is a different physical personality of the same body —
 * hotter and faster when heated, glassy and still when locked, low and
 * blue when cooling down. No words, no face, no icon.
 */

export type Emotion = "neutral" | "happy" | "wow" | "alert" | "think" | "sleepy";

export interface OrbLook {
  /** Deep, cold colour. */
  core: [number, number, number];
  /** Mid colour that carries the body. */
  body: [number, number, number];
  /** Hot colour that appears where the light leaks through. */
  heat: [number, number, number];
  /** 0 = glassy and still, 1 = boiling. */
  turbulence: number;
  /** How fast the body turns. */
  speed: number;
  /** Emissive strength of the inner core. */
  emit: number;
  /** How far the light spills past the silhouette. */
  halo: number;
  /** Iridescence amount at the rim. */
  iridescence: number;
}

const LOOKS: Record<Vibe, OrbLook> = {
  calm: {
    core: [0.09, 0.28, 0.62],
    body: [0.32, 0.62, 0.98],
    heat: [0.86, 0.96, 1.0],
    turbulence: 0.2,
    speed: 0.5,
    emit: 1.0,
    halo: 0.9,
    iridescence: 0.35,
  },
  locked: {
    core: [0.42, 0.16, 0.62],
    body: [0.86, 0.5, 1.0],
    heat: [1.0, 0.94, 0.62],
    turbulence: 0.08,
    speed: 0.32,
    emit: 1.25,
    halo: 1.1,
    iridescence: 0.5,
  },
  heated: {
    core: [0.62, 0.09, 0.16],
    body: [1.0, 0.36, 0.12],
    heat: [1.0, 0.86, 0.36],
    turbulence: 0.85,
    speed: 1.85,
    emit: 1.35,
    halo: 1.15,
    iridescence: 0.28,
  },
  stop: {
    core: [0.36, 0.02, 0.08],
    body: [0.95, 0.1, 0.22],
    heat: [1.0, 0.55, 0.36],
    turbulence: 1.0,
    speed: 2.2,
    emit: 1.1,
    halo: 0.8,
    iridescence: 0.18,
  },
  cooling: {
    core: [0.03, 0.24, 0.4],
    body: [0.2, 0.72, 0.92],
    heat: [0.62, 1.0, 0.92],
    turbulence: 0.05,
    speed: 0.26,
    emit: 0.82,
    halo: 1.25,
    iridescence: 0.62,
  },
};

/** How an emotion changes the body's physical behaviour. */
const EMOTION: Record<Emotion, { emit: number; halo: number; rumble: number; pulse: number; speed: number; turb: number; irid: number }> = {
  neutral: { emit: 1.0, halo: 1.0, rumble: 0.1, pulse: 0.02, speed: 1.0, turb: 1.0, irid: 1.0 },
  happy: { emit: 1.18, halo: 1.45, rumble: 0.08, pulse: 0.05, speed: 1.25, turb: 0.9, irid: 1.1 },
  wow: { emit: 1.4, halo: 1.9, rumble: 0.22, pulse: 0.09, speed: 1.7, turb: 1.1, irid: 1.3 },
  alert: { emit: 1.3, halo: 1.35, rumble: 0.38, pulse: 0.12, speed: 2.1, turb: 1.25, irid: 0.85 },
  think: { emit: 1.06, halo: 1.2, rumble: 0.16, pulse: 0.04, speed: 1.35, turb: 0.85, irid: 1.2 },
  sleepy: { emit: 0.72, halo: 1.1, rumble: 0.04, pulse: 0.015, speed: 0.7, turb: 0.6, irid: 1.25 },
};

const VERTEX = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";

const FRAGMENT = `
precision highp float;
uniform vec2 res;
uniform float t;
uniform float turb;
uniform vec3 cCore, cBody, cHeat;
uniform float emit, halo, irid;

const float TAU = 6.28318530718;

/* ── noise ───────────────────────────────────────────── */
vec4 permute(vec4 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + 2.0*C.xxx; vec3 x3 = x0 - 1.0 + 3.0*C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec3 ns = (1.0/7.0) * D.wyz - D.xzx;
  vec4 j = p - 49.0*floor(p*ns.z*ns.z); vec4 x_ = floor(j*ns.z); vec4 y_ = floor(j - 7.0*x_);
  vec4 x = x_*ns.x + ns.yyyy; vec4 y = y_*ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0; vec4 s1 = floor(b1)*2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = 1.79284291400159 - 0.85373472095314*vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0); m = m*m;
  return 42.0*dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
float fbm(vec3 p){
  float s = 0.0, a = 0.5;
  for(int i = 0; i < 5; i++){
    s += a * snoise(p);
    p *= 2.02; a *= 0.5;
  }
  return s;
}

/* ── the body ─────────────────────────────────────────── */
/* A sphere whose radius breathes with noise: a liquid, living surface. */
float map(vec3 p, out float flow){
  float base = 0.70;
  float slow = snoise(p * 0.85 + vec3(0.0, 0.0, t * 0.14));
  float mid  = snoise(p * 1.9 + vec3(t * 0.18, 0.0, -t * 0.11));
  float fine = snoise(p * 4.2 + vec3(0.0, t * 0.32, t * 0.26));
  float d = base
          + slow * (0.014 + 0.030 * turb)
          + mid  * (0.007 + 0.022 * turb)
          + fine * (0.003 + 0.014 * turb);
  flow = slow * 0.6 + mid * 0.4;
  return length(p) - d;
}

/* Cheap normal by finite differences on the distance field. */
vec3 calcNormal(vec3 p, float e){
  float dummy;
  vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * map(p + k.xyy * e, dummy) +
    k.yyx * map(p + k.yyx * e, dummy) +
    k.yxy * map(p + k.yxy * e, dummy) +
    k.xxx * map(p + k.xxx * e, dummy)
  );
}

/* Light that travels through the body: subsurface-ish scattering. */
vec3 scatter(vec3 n, vec3 lightDir, float thickness){
  float d = dot(-lightDir, n);
  float wrap = clamp((d + 0.55) / 1.55, 0.0, 1.0);
  float back = pow(clamp(dot(n, -lightDir), 0.0, 1.0), 2.0);
  vec3 s = cHeat * pow(wrap, 2.2) * thickness;
  s += cBody * back * 0.9 * thickness;
  return s;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (frag - 0.5 * res) / min(res.x, res.y);

  /* Camera sits outside, looking at a slowly orbiting body. */
  vec3 ro = vec3(0.0, 0.0, 3.05);
  vec3 rd = normalize(vec3(uv, -1.65));

  float flow;
  float dist = 0.0;
  bool hit = false;
  vec3 pos = ro;

  for(int i = 0; i < 64; i++){
    float d = map(pos, flow);
    if(d < 0.0015){ hit = true; break; }
    dist += d * 0.85;
    pos = ro + rd * dist;
    if(dist > 6.0) break;
  }

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  /* ── volumetric light bleeding into the surrounding dark ── */
  if(!hit){
    /* March the light shell: sample density along the ray near the body. */
    float glow = 0.0;
    for(int i = 0; i < 34; i++){
      float t0 = 0.75 + float(i) * 0.155;
      vec3 q = ro + rd * t0;
      float f;
      float dd = map(q, f);
      glow += exp(-max(dd, 0.0) * 4.6) * (1.0 - float(i) / 34.0);
    }
    glow *= 0.075 * halo;
    vec3 glowCol = mix(cBody, cHeat, 0.4);
    /* Iridescent outer bloom: light bends as it leaves the surface. */
    float fres = pow(1.0 - clamp(length(uv) * 1.15, 0.0, 1.0), 2.2);
    vec3 irid = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + length(uv) * 1.1 * irid + t * 0.05));
    glowCol = mix(glowCol, glowCol * (0.65 + 0.7 * irid), irid * 0.45);
    col = glowCol * glow + glowCol * fres * 0.30 * halo;
    alpha = clamp(glow * 2.6 + fres * 0.30 * halo, 0.0, 1.0);
    /* Premultiplied alpha: the canvas is transparent outside the body. */
    gl_FragColor = vec4(col * alpha, alpha);
    return;
  }

  vec3 n = calcNormal(pos, 0.0025);
  vec3 lightDir = normalize(vec3(-0.42, 0.62, 0.66));
  vec3 fill = normalize(vec3(0.72, -0.35, 0.28));
  vec3 view = -rd;

  /* Fresnel: how much light grazes off the surface. */
  float fres = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.6);

  /* Depth of the body along the view ray, for translucency. */
  float depth = 0.0;
  {
    vec3 q = pos + view * 0.02;
    for(int i = 0; i < 14; i++){
      float f;
      float dd = map(q, f);
      if(dd < 0.0) break;
      q += view * max(dd * 0.9, 0.012);
      depth += max(dd * 0.9, 0.012);
    }
    depth = clamp(depth / 1.4, 0.0, 1.0);
  }

  /* Interior colour: domain-warped flow moving inside the glass. */
  vec3 wp = pos * 1.25;
  vec3 warp = vec3(
    fbm(wp + vec3(0.0, t * 0.10, 0.0)),
    fbm(wp + vec3(5.2, 1.3 - t * 0.09, 2.8)),
    fbm(wp + vec3(1.7, 9.2, t * 0.11))
  );
  float veins = fbm(wp * 1.05 + warp * (0.7 + 1.3 * turb) + vec3(0.0, 0.0, t * 0.16));
  float inner = fbm(wp * 1.9 + warp * 1.2 - vec3(t * 0.19, 0.0, 0.0));

  /* Base body: a luminous volume of colour, deepest at the middle. */
  float shell = smoothstep(0.0, 1.0, 1.0 - depth);
  vec3 base = mix(cCore, cBody, shell);
  base = mix(base, cHeat, smoothstep(0.0, 0.6, veins) * (0.30 + 0.35 * turb));
  base += cHeat * smoothstep(0.3, 0.95, inner) * 0.34;
  /* Lift the whole body so the sphere glows instead of sitting in shadow. */
  base = mix(base, cBody, 0.34);

  /* Diffuse + emissive core burning through. */
  float diff = clamp(dot(n, lightDir), 0.0, 1.0);
  float fillDiff = clamp(dot(n, fill), 0.0, 1.0);
  col = base * (0.86 + 0.48 * diff) * emit;
  col += base * fillDiff * 0.32;

  /* Emissive centre: the body is lit from inside. */
  float coreGlow = pow(clamp(1.0 - depth * 1.35, 0.0, 1.0), 1.7);
  col += mix(cHeat, vec3(1.0), 0.5) * coreGlow * 1.6 * emit;

  /* Subsurface: light passing through the thin edges. */
  col += scatter(n, lightDir, 1.0 - depth) * 1.35 * emit;

  /* Rim: bright, thin, iridescent. */
  vec3 iridCol = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + fres * 1.6 + t * 0.04 + veins * 0.4));
  col += mix(cHeat, vec3(1.0), 0.55) * fres * 1.5 * halo;
  col += iridCol * fres * 1.25 * irid;

  /* Specular glint. */
  vec3 h = normalize(lightDir + view);
  col += vec3(1.0) * pow(clamp(dot(n, h), 0.0, 1.0), 48.0) * 1.1;

  /* Ambient occlusion from the distance field. */
  float occ = clamp(map(pos + n * 0.06, flow) / 0.06, 0.0, 1.0);
  col *= 0.88 + 0.12 * occ;

  /* Silhouette light: the edge throws light outward. */
  float edge = pow(clamp(dot(n, view), 0.0, 1.0), 0.32);
  float edgeGlow = pow(1.0 - edge, 2.0) * 1.0 * halo;
  col += mix(cBody, cHeat, 0.5) * edgeGlow;

  alpha = 1.0;
  gl_FragColor = vec4(col, alpha);
}
`;

export function Orb({
  vibe,
  size = 160,
  className,
  emotion = "neutral",
  halo = false,
}: {
  vibe: Vibe;
  size?: number;
  className?: string;
  emotion?: Emotion;
  halo?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef(vibe);
  target.current = vibe;
  const feel = useRef(emotion);
  feel.current = emotion;
  const redraw = useRef<() => void>(() => {});
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const el = document.createElement("canvas");
    el.className = "h-full w-full";
    el.style.background = "transparent";
    host.current!.appendChild(el);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(size * dpr);
    const gl = el.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    const fail = () => {
      el.remove();
      setFallback(true);
    };
    if (!gl) return fail();

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VERTEX);
    if (!vs) return fail();
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    if (!fs) return fail();
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return fail();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, el.width, el.height);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const uRes = u("res");
    const uT = u("t");
    const uTurb = u("turb");
    const uCore = u("cCore");
    const uBody = u("cBody");
    const uHeat = u("cHeat");
    const uEmit = u("emit");
    const uHalo = u("halo");
    const uIrid = u("irid");

    const start = LOOKS[target.current];
    const state = {
      core: [...start.core] as number[],
      body: [...start.body] as number[],
      heat: [...start.heat] as number[],
      turb: start.turbulence,
      speed: start.speed,
      emit: start.emit,
      halo: start.halo,
      irid: start.iridescence,
    };

    let time = Math.random() * 40;
    let last = performance.now();
    let frame = 0;
    let visible = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (now: number) => {
      const look = LOOKS[target.current];
      const feeling = EMOTION[feel.current];
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const ease = still ? 1 : 0.035;
      const lerp = (a: number, b: number) => a + (b - a) * ease;

      state.core[0] = lerp(state.core[0], look.core[0]);
      state.core[1] = lerp(state.core[1], look.core[1]);
      state.core[2] = lerp(state.core[2], look.core[2]);
      state.body[0] = lerp(state.body[0], look.body[0]);
      state.body[1] = lerp(state.body[1], look.body[1]);
      state.body[2] = lerp(state.body[2], look.body[2]);
      state.heat[0] = lerp(state.heat[0], look.heat[0]);
      state.heat[1] = lerp(state.heat[1], look.heat[1]);
      state.heat[2] = lerp(state.heat[2], look.heat[2]);
      state.turb = lerp(state.turb, look.turbulence * feeling.turb);
      state.speed = lerp(state.speed, look.speed * feeling.speed);
      state.emit = lerp(state.emit, look.emit * feeling.emit);
      state.halo = lerp(state.halo, look.halo * feeling.halo);
      state.irid = lerp(state.irid, look.iridescence * feeling.irid);

      time += dt * state.speed;

      gl.uniform2f(uRes, el.width, el.height);
      gl.uniform1f(uT, time);
      gl.uniform1f(uTurb, state.turb);
      gl.uniform3fv(uCore, state.core);
      gl.uniform3fv(uBody, state.body);
      gl.uniform3fv(uHeat, state.heat);
      gl.uniform1f(uEmit, state.emit);
      gl.uniform1f(uHalo, state.halo);
      gl.uniform1f(uIrid, state.irid);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = (now: number) => {
      draw(now);
      if (visible) frame = requestAnimationFrame(loop);
    };
    redraw.current = () => {
      if (still) draw(performance.now());
    };

    const io = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was && !still) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    });
    io.observe(el);
    if (still) draw(performance.now());
    else frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      visible = false;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      el.remove();
    };
  }, [size]);

  useEffect(() => {
    redraw.current();
  }, [vibe, emotion]);

  const look = LOOKS[vibe];
  const css = (c: number[]) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`;
  /** Same colour with an explicit alpha, so it can be used inside gradients. */
  const cssA = (c: number[], a: number) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)} / ${a})`;

  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }} aria-hidden>
      {/* The light the body throws into the surrounding air. Always on: this is
          what makes the sphere read as free-floating rather than pasted on. */}
      <div
        className="orb-halo pointer-events-none absolute inset-[-55%] rounded-full"
        style={{
          background: `radial-gradient(closest-side, ${cssA(look.heat, 0.85)} 0%, ${cssA(look.body, 0.6)} 26%, ${cssA(look.core, 0.34)} 46%, ${cssA(look.core, 0.12)} 64%, transparent 78%)`,
          filter: "blur(10px)",
          opacity: halo ? 1 : 0.82,
        }}
      />
      {fallback && (
        <div
          className="absolute inset-[14%] animate-float rounded-full"
          style={{
            background: `radial-gradient(circle at 32% 28%, #fff, transparent 26%), radial-gradient(circle at 68% 74%, ${cssA(look.heat, 0.55)} 0%, transparent 52%), conic-gradient(from 210deg, ${css(look.body)}, ${css(look.core)}, ${css(look.heat)}, ${css(look.body)})`,
            boxShadow: `0 0 70px ${cssA(look.body, 0.55)}, inset 0 0 30px ${cssA(look.heat, 0.34)}`,
          }}
        />
      )}
      <div ref={host} className="relative h-full w-full" />
    </div>
  );
}
