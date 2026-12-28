import { useEffect, useRef } from "react";

type VibeKey = "calm" | "locked" | "heated" | "stop" | "cooling";
export type CompanionEmotion = "neutral" | "happy" | "wow" | "alert" | "think" | "sleepy";
export type CompanionAction = "none" | "poke" | "wave" | "hop" | "wiggle" | "bounce" | "listening" | "blink";

type RGB = [number, number, number];

const VIBE_COLORS: Record<VibeKey, RGB[]> = {
  calm: [
    [255, 171, 31],
    [255, 79, 139],
    [109, 75, 255],
  ],
  locked: [
    [255, 210, 63],
    [15, 217, 144],
    [47, 184, 255],
  ],
  heated: [
    [255, 106, 19],
    [255, 15, 102],
    [255, 191, 0],
  ],
  stop: [
    [255, 23, 68],
    [107, 0, 32],
    [255, 106, 61],
  ],
  cooling: [
    [34, 211, 238],
    [67, 56, 202],
    [45, 212, 167],
  ],
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface Props {
  vibe: VibeKey;
  emotion: CompanionEmotion;
  action: CompanionAction;
  actionKey: number;
  size?: number;
  speaking?: boolean;
  looking?: number; // -1 left .. 1 right (pointer parallax)
}

/**
 * The companion: a living orb-creature rendered on a 2D canvas.
 * Designed to feel alive in idle (breathing, drifting, blinking, glancing around)
 * and to react with squash-and-stretch, jaw, and eyes to every touch.
 */
export function CompanionCanvas({ vibe, emotion, action, actionKey, size = 168, speaking, looking = 0 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ vibe, emotion, action, speaking: false, looking: 0 });
  state.current.vibe = vibe;
  state.current.emotion = emotion;
  state.current.speaking = Boolean(speaking);
  state.current.looking = looking;
  const trigger = useRef<{ name: CompanionAction; at: number }>({ name: "none", at: 0 });

  useEffect(() => {
    if (action !== "none") trigger.current = { name: action, at: performance.now() };
  }, [action, actionKey]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    const colors: RGB[] = VIBE_COLORS[vibe].map((c) => [...c] as RGB);
    let turb = 0.18;
    let time = Math.random() * 20;
    let last = performance.now();
    let frame = 0;

    // ── emotion targets ────────────────────────────────────────
    const emo = { open: 1, wide: 0, happy: 0, brows: 0, mouth: 0, smile: 0, jaw: 0 };

    // ── body springs ───────────────────────────────────────────
    const body = { scaleX: 1, scaleY: 1, velX: 0, velY: 0, rot: 0, velRot: 0, jump: 0, jumpV: 0, hopY: 0, tiltX: 0, tiltY: 0, glow: 0, pOffset: 0 };
    let blinkStart = -10;
    let doubleBlink = false;
    let lookTarget = { x: 0, y: 0 };
    let lookCur = { x: 0, y: 0 };
    let lookAt = 0;
    let nextIdleAt = time + 3.2;
    let nextBlinkAt = time + 1.6;
    let wavePhase = 0;

    const targetFor = (e: CompanionEmotion) => {
      switch (e) {
        case "happy":
          return { open: 0.95, wide: 0.18, happy: 1, brows: -0.05, mouth: 0.55, smile: 0.6, jaw: 0 };
        case "wow":
          return { open: 1, wide: 1, happy: 0.55, brows: 0.08, mouth: 0.3, smile: 0.25, jaw: 0.25 };
        case "alert":
          return { open: 1, wide: 0.25, happy: 0, brows: 0.1, mouth: 0.08, smile: -0.15, jaw: 0 };
        case "think":
          return { open: 0.85, wide: 0.1, happy: 0.25, brows: -0.06, mouth: 0.12, smile: 0.3, jaw: 0 };
        case "sleepy":
          return { open: 0.52, wide: 0, happy: 0, brows: -0.02, mouth: 0.02, smile: 0.1, jaw: 0 };
        default:
          return { open: 1, wide: 0, happy: 0.1, brows: 0, mouth: 0.22, smile: 0.22, jaw: 0 };
      }
    };

    const triggerAction = (name: CompanionAction, age: number) => {
      if (name === "hop") {
        if (age < 0.02) body.jumpV = -7.2;
        if (age < 0.5) body.velY -= 22 * 0.016;
      } else if (name === "bounce") {
        const k = Math.max(0, 1 - age * 0.8);
        const wave = Math.sin(age * 14) * 0.16 * k;
        body.scaleX += wave;
        body.scaleY -= wave;
      } else if (name === "poke") {
        if (age < 0.05) {
          body.scaleX += 0.16;
          body.scaleY -= 0.2;
          body.velRot += 3.2;
        }
      } else if (name === "wiggle") {
        if (age < 0.07) body.velX += 3.4;
      } else if (name === "wave") {
        wavePhase = age;
      }
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      const s = state.current;
      const targets = targetFor(s.emotion);
      const ease = 1 - Math.pow(0.001, dt);
      for (const k of Object.keys(emo) as (keyof typeof emo)[]) emo[k] = lerp(emo[k], targets[k], ease);

      // colors and turbulence cross-fade
      const vc = VIBE_COLORS[s.vibe];
      const vTurb = { calm: 0.18, locked: 0.08, heated: 0.78, stop: 1, cooling: 0.04 }[s.vibe];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) colors[i][j] = lerp(colors[i][j], vc[i][j], 1 - Math.pow(0.25, dt));
      turb = lerp(turb, vTurb, 1 - Math.pow(0.2, dt));

      // action timers
      const act = trigger.current;
      const age = now - act.at;
      const actionDuration = { none: 0, poke: 0.5, wave: 0.8, hop: 0.55, wiggle: 0.7, bounce: 0.8, listening: 0, blink: 0.2 }[act.name];
      if (actionDuration > 0 && age < actionDuration) triggerAction(act.name, age);

      // idle living: breathing, drift, glancing, blinking
      const breathRate = s.emotion === "sleepy" ? 1.1 : 2.4;
      const breath = Math.sin(time * breathRate * 0.55) * 0.024;
      const targetScaleY = 1 + breath + emo.wide * 0.035 + emo.happy * 0.03;
      const targetScaleX = 1 + (1 - targetScaleY) * 0.55;

      // glance around like a curious creature
      if (time > lookAt) {
        lookAt = time + (s.emotion === "sleepy" ? 6.5 : 2.2 + Math.random() * 2.8);
        const dir = Math.random();
        lookTarget = dir < 0.62 ? { x: (Math.random() - 0.5) * 0.55, y: (Math.random() - 0.5) * 0.35 } : { x: 0, y: 0 };
      }
      if (s.looking !== 0) {
        lookTarget = { x: clamp(s.looking, -1, 1) * 0.8, y: 0 };
        lookAt = time + 1.2;
      }
      lookCur.x = lerp(lookCur.x, lookTarget.x, 1 - Math.pow(0.0008, dt));
      lookCur.y = lerp(lookCur.y, lookTarget.y, 1 - Math.pow(0.0008, dt));

      // blinking — mostly single, occasional double
      if (time > nextBlinkAt && s.emotion !== "wow") {
        blinkStart = time;
        nextBlinkAt = time + 2.2 + Math.random() * 3.6;
        if (doubleBlink) {
          doubleBlink = false;
          nextBlinkAt = time + 0.26;
        } else if (Math.random() < 0.28) {
          doubleBlink = true;
        }
      }
      let blinkAmt = 0;
      const bAge = time - blinkStart;
      if (bAge >= 0 && bAge < 0.22) blinkAmt = bAge < 0.09 ? bAge / 0.09 : 1 - (bAge - 0.09) / 0.13;
      if (act.name === "blink" && age < 0.22) blinkAmt = Math.max(blinkAmt, age < 0.09 ? age / 0.09 : 1 - (age - 0.09) / 0.13);

      // tiny random idle nudges
      if (time > nextIdleAt) {
        nextIdleAt = time + 4 + Math.random() * 5;
        if (Math.random() < 0.65) body.velRot += (Math.random() - 0.5) * 0.9;
      }

      // spring simulation
      body.velX += (targetScaleX - body.scaleX) * 180 * dt;
      body.velX *= Math.pow(0.0025, dt);
      body.scaleX += body.velX * dt;
      body.velY += (targetScaleY - body.scaleY) * 180 * dt;
      body.velY *= Math.pow(0.0025, dt);
      body.scaleY += body.velY * dt;

      body.velRot += -body.rot * 110 * dt;
      body.velRot *= Math.pow(0.004, dt);
      body.rot += body.velRot * dt;

      // pointer tilt
      body.tiltX = lerp(body.tiltX, clamp(s.looking, -1, 1) * 0.1, 0.04);
      body.tiltY = 0;

      // jump (hop)
      if (act.name === "hop" && age < 0.55) {
        body.hopY = -Math.sin((age / 0.52) * Math.PI) * 16;
      } else {
        body.hopY = lerp(body.hopY, 0, 0.2);
      }

      const pulse = s.speaking ? 0.5 + 0.5 * Math.sin(time * 12) : 0;
      body.glow = lerp(body.glow, emo.happy * 0.6 + pulse * 0.5 + (s.emotion === "alert" ? 0.55 : 0), 0.1);

      // ── render ────────────────────────────────────────────────
      const W = size;
      const H = size;
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H * 0.55 + body.hopY);
      const drift = Math.sin(time * 0.7) * 4;
      ctx.translate(drift, 0);

      const R = size * 0.30;

      // outer aura
      const aura = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 2.0);
      const a0 = colors[0];
      const a1 = colors[1];
      aura.addColorStop(0, `rgba(${a0[0] | 0},${a0[1] | 0},${a0[2] | 0},${0.15 + body.glow * 0.14})`);
      aura.addColorStop(0.5, `rgba(${a1[0] | 0},${a1[1] | 0},${a1[2] | 0},${0.07 + body.glow * 0.08})`);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, R * 2.0, 0, Math.PI * 2);
      ctx.fill();

      // orbiting sparkles — more when happy / excited
      const sparkCount = 2 + Math.round(emo.happy * 4 + (s.emotion === "wow" ? 3 : 0));
      for (let i = 0; i < sparkCount; i++) {
        const a = time * (0.8 + i * 0.13) + i * 2.1;
        const rr = R * (1.22 + 0.18 * Math.sin(time * 1.7 + i * 1.9));
        const x = Math.cos(a) * rr * (1 + emo.wide * 0.1);
        const y = Math.sin(a) * rr * 0.7;
        const tw = 0.35 + 0.35 * Math.sin(time * 3.1 + i * 2.4);
        const col = colors[i % 3];
        ctx.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${tw})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.7 + (i % 2) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // blob body (squash + stretch + jiggle + soft wobble)
      ctx.save();
      ctx.scale(body.scaleX, body.scaleY);
      ctx.rotate(body.rot * 0.5);

      const pts = 48;
      const wob = 0.022 + turb * 0.035 + emo.wide * 0.012;
      const path = new Path2D();
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        // softly squared bottom / round top: a little "drop" where it rests
        const squish = 1 - 0.07 * Math.pow(Math.max(0, Math.sin(a)), 3);
        const r = R * squish * (1 + wob * Math.sin(a * 3 + time * 1.6) + wob * 0.6 * Math.sin(a * 5 - time * 2.1));
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * (1 + emo.wide * 0.04);
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();

      // turbulence-driven gradient blobs, clipped to the body
      ctx.save();
      ctx.clip(path);
      const off = Math.sin(time * 0.5) * R * 0.35;
      const off2 = Math.cos(time * 0.4) * R * 0.4;
      const g1 = ctx.createRadialGradient(-R * 0.35 + off, -R * 0.4, R * 0.1, 0, 0, R * 1.5);
      g1.addColorStop(0, `rgb(${colors[0][0] | 0},${colors[0][1] | 0},${colors[0][2] | 0})`);
      g1.addColorStop(0.55, `rgb(${colors[1][0] | 0},${colors[1][1] | 0},${colors[1][2] | 0})`);
      g1.addColorStop(1, `rgb(${colors[2][0] | 0},${colors[2][1] | 0},${colors[2][2] | 0})`);
      ctx.fillStyle = g1;
      ctx.fillRect(-R * 1.4, -R * 1.4, R * 2.8, R * 2.8);

      // moving color swirls
      const sw1 = ctx.createRadialGradient(off2, R * 0.3, 0, off2, R * 0.3, R * 0.9);
      sw1.addColorStop(0, `rgba(${colors[2][0] | 0},${colors[2][1] | 0},${colors[2][2] | 0},${0.45 + turb * 0.25})`);
      sw1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sw1;
      ctx.fillRect(-R * 1.4, -R * 1.4, R * 2.8, R * 2.8);

      const sw2 = ctx.createRadialGradient(-R * 0.3, -R * 0.45 + off * 0.4, 0, -R * 0.3, -R * 0.45 + off * 0.4, R * 0.7);
      sw2.addColorStop(0, `rgba(255,255,255,${0.2 + emo.happy * 0.1})`);
      sw2.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sw2;
      ctx.fillRect(-R * 1.4, -R * 1.4, R * 2.8, R * 2.8);

      // inner rim glow
      const rim = ctx.createLinearGradient(0, -R, 0, R);
      rim.addColorStop(0, "rgba(255,255,255,0.28)");
      rim.addColorStop(0.35, "rgba(255,255,255,0.03)");
      rim.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = rim;
      ctx.fillRect(-R * 1.4, -R * 1.4, R * 2.8, R * 2.8);
      ctx.restore();

      // body outline
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(255,255,255,0.38)";
      ctx.stroke(path);

      // ── face ────────────────────────────────────────────
      const faceY = -R * 0.06;
      const eyeSep = R * 0.34;
      const eyeR = R * 0.19;
      const eyeOpen = clamp(emo.open - blinkAmt, 0.03, 1.1);
      const lookX = lookCur.x * R * 0.06;
      const lookY = lookCur.y * R * 0.05 + body.tiltY * R;

      for (const side of [-1, 1]) {
        const ex = side * eyeSep + lookX;
        const ey = faceY + lookY - emo.happy * R * 0.02;

        ctx.save();
        ctx.translate(ex, ey);
        // eye white (soft glow)
        const eyeH = eyeR * (1 + emo.wide * 0.22);
        ctx.beginPath();
        ctx.ellipse(0, 0, eyeR * (1 + emo.wide * 0.08), eyeH, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.94)";
        ctx.fill();

        // happy arcs (smiling eyes)
        if (emo.happy > 0.55) {
          ctx.beginPath();
          ctx.ellipse(0, eyeR * 0.25, eyeR * 0.85, eyeR * 0.85, 0, Math.PI * 1.08, Math.PI * 1.92);
          ctx.strokeStyle = "rgba(30,16,48,0.9)";
          ctx.lineWidth = eyeR * 0.42;
          ctx.lineCap = "round";
          ctx.stroke();
        } else {
          // pupil follows the look direction
          const px = lookCur.x * eyeR * 0.32;
          const py = lookCur.y * eyeR * 0.26 + emo.brows * eyeR * 0.12;
          ctx.beginPath();
          ctx.arc(px, py, eyeR * 0.5, 0, Math.PI * 2);
          ctx.fillStyle = "#231232";
          ctx.fill();
          // catchlight
          ctx.beginPath();
          ctx.arc(px - eyeR * 0.16, py - eyeR * 0.16, eyeR * 0.16, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.95)";
          ctx.fill();
        }
        ctx.restore();

        // eyelid closing
        if (eyeOpen < 0.98 && emo.happy < 0.55) {
          const lidY = ey - eyeH + eyeH * 2 * (1 - eyeOpen);
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(ex, ey, eyeR * 1.15, eyeH * 1.15, 0, 0, Math.PI * 2);
          ctx.clip();
          ctx.fillStyle = `rgba(${colors[1][0] | 0},${colors[1][1] | 0},${colors[1][2] | 0},0.9)`;
          ctx.fillRect(ex - eyeR * 2, ey - eyeH * 2, eyeR * 4, Math.max(0, lidY - (ey - eyeH * 2)));
          ctx.restore();
        }

        // brows
        if (Math.abs(emo.brows) > 0.02 || emo.wide > 0.4) {
          const by = ey - eyeH - R * 0.1 - emo.wide * R * 0.08 + Math.abs(emo.brows) * R * 0.2;
          ctx.beginPath();
          ctx.moveTo(ex - eyeR * 0.8, by + emo.brows * R * 0.1);
          ctx.quadraticCurveTo(ex, by - R * 0.06, ex + eyeR * 0.8, by + emo.brows * R * 0.1);
          ctx.strokeStyle = "rgba(30,16,48,0.75)";
          ctx.lineWidth = eyeR * 0.26;
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }

      // cheeks — blush when happy
      if (emo.happy > 0.05) {
        for (const side of [-1, 1]) {
          const cx = side * R * 0.55 + lookX;
          const cy = faceY + R * 0.26;
          const bl = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.2);
          bl.addColorStop(0, `rgba(255,140,180,${0.5 * emo.happy})`);
          bl.addColorStop(1, "rgba(255,140,180,0)");
          ctx.fillStyle = bl;
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // mouth: a little smile that opens to talk, and widens when happy
      const mouthY = faceY + R * 0.36 + emo.smile * R * 0.02;
      const mouthW = R * (0.2 + emo.mouth * 0.2 + emo.happy * 0.1);
      const mouthH = R * (0.05 + emo.jaw * 0.26 + pulse * 0.09 + emo.happy * 0.12);
      ctx.beginPath();
      if (emo.happy > 0.45) {
        // open happy smile
        ctx.moveTo(-mouthW, mouthY);
        ctx.quadraticCurveTo(0, mouthY + mouthH * 2.4, mouthW, mouthY);
        ctx.quadraticCurveTo(0, mouthY - mouthH * 0.25, -mouthW, mouthY);
        ctx.closePath();
        ctx.fillStyle = "rgba(40,16,48,0.9)";
        ctx.fill();
        // tongue
        ctx.beginPath();
        ctx.ellipse(0, mouthY + mouthH * 1.15, mouthW * 0.45, mouthH * 0.56, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,120,150,0.85)";
        ctx.fill();
      } else {
        // gentle q-curve that opens when talking
        const open = emo.jaw * 0.7 + pulse * 0.5;
        if (open > 0.08) {
          ctx.moveTo(-mouthW * 0.75, mouthY);
          ctx.quadraticCurveTo(0, mouthY + mouthH * 2.2, mouthW * 0.75, mouthY);
          ctx.quadraticCurveTo(0, mouthY - mouthH * 0.35, -mouthW * 0.75, mouthY);
          ctx.closePath();
          ctx.fillStyle = "rgba(40,16,48,0.88)";
          ctx.fill();
        } else {
          ctx.moveTo(-mouthW * 0.7, mouthY - mouthW * 0.18);
          ctx.quadraticCurveTo(0, mouthY + mouthW * 0.48 * (0.6 + emo.smile), mouthW * 0.7, mouthY - mouthW * 0.18);
          ctx.strokeStyle = "rgba(40,16,48,0.85)";
          ctx.lineWidth = R * 0.1;
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }

      ctx.restore(); // body scale/rotation

      // little arms when waving / poking
      if (act.name === "wave" && age < 0.85) {
        const swing = Math.sin(wavePhase * 22) * 0.5;
        ctx.save();
        ctx.translate(R * 0.9, -R * 0.15);
        ctx.rotate(-0.5 + swing);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(R * 0.3, -R * 0.1, R * 0.42, -R * 0.45);
        ctx.strokeStyle = `rgba(${colors[0][0] | 0},${colors[0][1] | 0},${colors[0][2] | 0},0.95)`;
        ctx.lineWidth = R * 0.16;
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(R * 0.42, -R * 0.45, R * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    };

    const loop = (now: number) => {
      draw(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [size]);

  return <canvas ref={ref} aria-hidden style={{ width: size, height: size, display: "block" }} />;
}
