/**
 * Description:  Burst of paper strips, dots and snowflakes that falls over the party page.
 * Author:       Alex
 * Dependencies: react, components/motion.ts, components/snowflakes.ts
 * @packageDocumentation
 */
'use client';
import { useEffect, useRef } from 'react';
import { reducedMotion } from '../motion';
import { SNOWFLAKES } from '../snowflakes';
const COLORS = ['--berry', '--gold', '--pine', '--cream'];
/** Throws a new burst each time `burst` goes up. Nothing is drawn while it's 0. */
export function Confetti({ burst, amount = 130 }: { burst: number; amount?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext('2d');
    if (!burst || !canvas || !ctx || reducedMotion()) return;
    const { width, height } = canvas.getBoundingClientRect(),
      dpr = Math.min(window.devicePixelRatio || 1, 2),
      style = getComputedStyle(canvas),
      colors = COLORS.map((name) => style.getPropertyValue(name)),
      flakeColors = { snow: style.getPropertyValue('--snow'), edge: 'transparent' };
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    const reach = Math.min(width, 1100);
    let bits = Array.from({ length: amount }, (_, i) => ({
      x: width / 2 + (Math.random() - 0.5) * 60,
      y: height * 0.55,
      vx: (Math.random() - 0.5) * reach * 1.3,
      vy: -height * (0.55 + Math.random() * 0.75),
      angle: Math.random() * 6,
      spin: (Math.random() - 0.5) * 14,
      size: 5 + Math.random() * 6,
      kind: i % 5,
      color: colors[i % colors.length],
    }));
    let frame = 0,
      last = 0;
    const draw = (time: number) => {
      if (reducedMotion()) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      const dt = last ? Math.min(0.04, (time - last) / 1000) : 0;
      last = time;
      ctx.clearRect(0, 0, width, height);
      for (const b of bits) {
        // light paper loses its speed fast, then drifts down
        const drag = Math.exp(-2.1 * dt);
        b.vx *= drag;
        b.vy = b.vy * drag + height * 0.95 * dt;
        b.x += b.vx * dt + Math.sin(b.angle) * 0.6;
        b.y += b.vy * dt;
        b.angle += b.spin * dt;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.fillStyle = b.color;
        if (b.kind === 0) SNOWFLAKES[2].draw(ctx, b.size * 0.55, flakeColors);
        else if (b.kind === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, b.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // squash the strip as it turns, so it looks like it's tumbling
          ctx.scale(1, Math.cos(b.angle * 1.7));
          ctx.fillRect(-b.size / 2, -b.size * 0.9, b.size, b.size * 1.8);
        }
        ctx.restore();
      }
      bits = bits.filter((b) => b.y < height + 20);
      if (bits.length) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, width, height);
    };
  }, [burst, amount]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
