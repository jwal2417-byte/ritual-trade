import { useEffect, useRef } from "react";
import { MOODS, type Mood } from "../lib/companionLife";
import { cn } from "../utils/cn";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const VERTEX = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";

/**
 * The same living surface as the orb, but with a soft light of its own that
 * bleeds past the silhouette like a small sun — no ring, no hard edge.
 */
const FRAGMENT = `
precision mediump float;
uniform vec2 res; uniform float t; uniform float turb; uniform vec3 c1, c2, c3;
uniform float bright; uniform float glowAmt; uniform float wobble;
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
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*res) / min(res.x, res.y) * 2.0;
  float d = length(uv);
  // A gentle breathing wobble: the body is never perfectly round.
  float r = 0.74 + snoise(vec3(uv*1.4, t*0.32))*(0.02 + 0.07*turb) + snoise(vec3(uv*3.4, t*0.6))*0.045*turb + snoise(vec3(uv*4.6, t*1.9))*wobble*0.05;
  float z = sqrt(max(0.0, r*r - d*d)) / r;
  vec3 n = normalize(vec3(uv / r, z + 0.0001));
  vec3 q = n*1.15 + vec3(0.0, 0.0, t*0.11);
  float warp = snoise(q*1.1 + t*0.13);
  float m1 = snoise(q + warp*(0.7 + turb) + vec3(t*0.1, 0.0, 0.0));
  float m2 = snoise(q*1.5 - warp*0.6 - vec3(0.0, t*0.12, 0.0) + 7.0);
  vec3 col = mix(c1, c2, smoothstep(-0.4, 0.5, m1));
  col = mix(col, c3, smoothstep(0.0, 0.7, m2));
  vec3 light = normalize(vec3(-0.45, 0.65, 0.6));
  col *= 0.78 + 0.4*clamp(dot(n, light), 0.0, 1.0);
  // Warm core — it looks lit from inside.
  col += mix(c1, vec3(1.0), 0.55)*pow(1.0 - z, 2.2)*0.75;
  col += vec3(1.0)*pow(clamp(dot(reflect(-light, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 20.0)*0.5;
  col *= bright;
  float px = 2.0 / min(res.x, res.y);
  float a = 1.0 - smoothstep(r - px*1.6, r + px*1.6, d);
  // Light spilling out: wide, soft, never a ring.
  float spill = exp(-3.1*max(0.0, d - r)) * glowAmt * 0.55 * smoothstep(1.02, 0.55, d);
  vec3 halo = mix(c2, c1, 0.55);
  gl_FragColor = vec4(col*a + halo*spill*(1.0 - a), a + spill*(1.0 - a));
}`;

/** Fixed offsets for the little z's that drift up while it snoozes. */
const ZS = [
  { dx: 0.56, dy: -0.42, delay: 0, scale: 0.9 },
  { dx: 0.7, dy: -0.66, delay: 1.1, scale: 1.15 },
  { dx: 0.84, dy: -0.9, delay: 2.2, scale: 1.4 },
];

/**
 * The companion: a small sun with a life of its own.
 * `mood` comes from its own state machine — never from the app's state.
 */
export function Companion({
  mood,
  size = 104,
  className,
  light = true,
  stage = 0,
}: {
  mood: Mood;
  size?: number;
  className?: string;
  /** Throw a soft halo around the body. Off for tiny inline copies. */
  light?: boolean;
  /** How grown it is: 0 plain, 1 a ring of light (30 days), 2 a moon (100), 3 a constellation (365). */
  stage?: 0 | 1 | 2 | 3;
}) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef(mood);
  target.current = mood;
  const [c1, c2] = MOODS[mood].colors;

  useEffect(() => {
    const el = document.createElement("canvas");
    el.className = "block h-full w-full";
    host.current!.appendChild(el);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(size * dpr);
    const gl = el.getContext("webgl", { premultipliedAlpha: true, antialias: true });
    if (!gl) {
      el.remove();
      return;
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      el.remove();
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, el.width, el.height);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const [uRes, uT, uTurb, u1, u2, u3, uBright, uGlow, uWobble] = [
      "res", "t", "turb", "c1", "c2", "c3", "bright", "glowAmt", "wobble",
    ].map(u);

    const start = MOODS[target.current];
    const colors = start.colors.map(rgb);
    let turbulence = start.turbulence;
    let bright = start.bright;
    let glow = start.glow;
    let speed = start.speed;
    let wobble = 0.15;
    let time = Math.random() * 40;
    let last = performance.now();
    let frame = 0;
    let visible = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (now: number) => {
      const look = MOODS[target.current];
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt * speed;
      const ease = still ? 1 : 0.035;
      look.colors.map(rgb).forEach((c, i) => c.forEach((v, k) => (colors[i][k] += (v - colors[i][k]) * ease)));
      turbulence += (look.turbulence - turbulence) * ease;
      bright += (look.bright - bright) * ease;
      glow += (look.glow - glow) * ease;
      speed += (look.speed - speed) * ease;
      wobble += ((look.motion === "shake" ? 0.9 : 0.15) - wobble) * ease;
      gl.uniform2f(uRes, el.width, el.height);
      gl.uniform1f(uT, time);
      gl.uniform1f(uTurb, turbulence);
      gl.uniform1f(uBright, bright);
      gl.uniform1f(uGlow, glow);
      gl.uniform1f(uWobble, wobble);
      gl.uniform3fv(u1, colors[0]);
      gl.uniform3fv(u2, colors[1]);
      gl.uniform3fv(u3, colors[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      draw(now);
      if (visible) frame = requestAnimationFrame(loop);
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

  const look = MOODS[mood];

  return (
    <div className={cn("relative", className)} style={{ width: size, height: size }} aria-hidden>
      {light && (
        <div
          className="comp-glow pointer-events-none absolute inset-0 rounded-full"
          style={{
            background: `radial-gradient(circle at 50% 50%, ${c1} 0%, ${c2} 42%, transparent 70%)`,
            opacity: 0.34 + look.glow * 0.3,
            filter: `blur(${Math.max(6, size * 0.16)}px)`,
            transform: "scale(1.85)",
          }}
        />
      )}
      <div className={cn("comp-body comp-" + look.motion, "relative h-full w-full")} style={{ animationDuration: `${Math.max(1.4, 4.2 / look.speed).toFixed(2)}s` }}>
        <div ref={host} className="h-full w-full" />
      </div>
      {stage >= 1 && (
        <span
          aria-hidden
          className="comp-orbit pointer-events-none absolute rounded-full border"
          style={{ inset: "-21%", borderColor: c1, opacity: 0.5 }}
        />
      )}
      {stage >= 2 && (
        <span aria-hidden className="comp-moon pointer-events-none absolute inset-0">
          <span className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rounded-full" style={{ background: c1, boxShadow: `0 0 10px ${c1}` }} />
        </span>
      )}
      {stage >= 3 &&
        [0, 1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            aria-hidden
            className="comp-star pointer-events-none absolute h-1 w-1 rounded-full"
            style={{
              background: c2,
              left: `${50 + 46 * Math.cos((i / 6) * Math.PI * 2)}%`,
              top: `${50 + 46 * Math.sin((i / 6) * Math.PI * 2)}%`,
              animationDelay: `${i * 0.55}s`,
            }}
          />
        ))}
      {mood === "asleep" &&
        ZS.map((z, i) => (
          <span
            key={i}
            className="comp-z pointer-events-none absolute font-display font-extrabold"
            style={{
              left: `${z.dx * size * 0.5}px`,
              top: `${z.dy * size * 0.5 + size * 0.2}px`,
              fontSize: `${Math.max(9, size * 0.17 * z.scale)}px`,
              color: c1,
              animationDelay: `${z.delay}s`,
            }}
          >
            z
          </span>
        ))}
    </div>
  );
}
