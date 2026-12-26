// Kart art, drawn as vectors: a chunky rear-view kart with fat tyres, a wing,
// exhausts that spit flame under boost, and a helmeted driver who leans in corners.

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draw one kart centred at (x, y) with the ground line at y; w is the kart width.
export function drawKart(ctx, x, y, w, racer, opts = {}) {
  const { steer = 0, drift = 0, boost = 0, boostScale = 1, spin = 0, shield = false, bob = 0, name = null } = opts;
  const h = w * 0.78;
  ctx.save();
  ctx.translate(x, y + bob * w * 0.01);
  if (spin > 0) ctx.rotate(Math.sin(spin * Math.PI * 2) * 0.9);
  ctx.rotate(drift * 0.16 + steer * 0.05);

  // Ground shadow.
  ctx.fillStyle = 'rgba(20,10,40,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.52, w * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boost flames behind the exhausts.
  if (boost > 0) {
    for (const sx of [-0.16, 0.16]) {
      const fl = w * (0.34 + 0.14 * Math.sin(boost * 40 + sx * 20)) * boostScale;
      const grad = ctx.createLinearGradient(0, -h * 0.18, 0, -h * 0.18 + fl);
      grad.addColorStop(0, '#fff6c9');
      grad.addColorStop(0.35, '#ffb35c');
      grad.addColorStop(1, 'rgba(230,59,46,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(w * sx - w * 0.07, -h * 0.20);
      ctx.lineTo(w * sx + w * 0.07, -h * 0.20);
      ctx.lineTo(w * sx, -h * 0.20 + fl);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Fat rear tyres with hubcaps.
  for (const sx of [-0.40, 0.40]) {
    ctx.fillStyle = '#17171d';
    roundRect(ctx, w * sx - w * 0.13, -h * 0.42, w * 0.26, h * 0.42, w * 0.07);
    ctx.fill();
    ctx.fillStyle = '#2c2c36';
    roundRect(ctx, w * sx - w * 0.09, -h * 0.38, w * 0.18, h * 0.34, w * 0.05);
    ctx.fill();
    ctx.fillStyle = racer.trim;
    ctx.beginPath();
    ctx.arc(w * sx, -h * 0.16, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body shell with a lighter top deck and a racing stripe.
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.62, 0, -h * 0.05);
  bodyGrad.addColorStop(0, shade(racer.body, 1.25));
  bodyGrad.addColorStop(1, shade(racer.body, 0.72));
  ctx.fillStyle = bodyGrad;
  roundRect(ctx, -w * 0.36, -h * 0.58, w * 0.72, h * 0.52, w * 0.13);
  ctx.fill();
  ctx.fillStyle = racer.trim;
  roundRect(ctx, -w * 0.07, -h * 0.58, w * 0.14, h * 0.50, w * 0.05);
  ctx.fill();

  // Rear wing on two struts.
  ctx.fillStyle = shade(racer.body, 0.8);
  ctx.fillRect(-w * 0.30, -h * 0.78, w * 0.07, h * 0.24);
  ctx.fillRect(w * 0.23, -h * 0.78, w * 0.07, h * 0.24);
  ctx.fillStyle = racer.trim;
  roundRect(ctx, -w * 0.40, -h * 0.90, w * 0.80, h * 0.13, w * 0.05);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(-w * 0.40, -h * 0.81, w * 0.80, h * 0.04);

  // Exhaust pipes.
  ctx.fillStyle = '#9aa3b2';
  for (const sx of [-0.16, 0.16]) {
    ctx.beginPath();
    ctx.ellipse(w * sx, -h * 0.18, w * 0.055, h * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3f4a';
    ctx.beginPath();
    ctx.ellipse(w * sx, -h * 0.18, w * 0.032, h * 0.03, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9aa3b2';
  }

  // Driver: suit shoulders, arms to the wheel, helmet with visor stripe.
  const lean = steer * w * 0.05 + drift * w * 0.04;
  ctx.fillStyle = racer.suit;
  roundRect(ctx, -w * 0.20 + lean, -h * 0.86, w * 0.40, h * 0.34, w * 0.12);
  ctx.fill();
  ctx.strokeStyle = racer.suit;
  ctx.lineWidth = w * 0.09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.18 + lean, -h * 0.72);
  ctx.lineTo(-w * 0.30 + lean, -h * 0.50);
  ctx.moveTo(w * 0.18 + lean, -h * 0.72);
  ctx.lineTo(w * 0.30 + lean, -h * 0.50);
  ctx.stroke();

  const helmetGrad = ctx.createRadialGradient(-w * 0.06 + lean, -h * 1.12, w * 0.04, lean, -h * 1.02, w * 0.24);
  helmetGrad.addColorStop(0, shade(racer.body, 1.45));
  helmetGrad.addColorStop(1, shade(racer.body, 0.85));
  ctx.fillStyle = helmetGrad;
  ctx.beginPath();
  ctx.arc(lean, -h * 1.00, w * 0.165, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.beginPath();
  ctx.arc(lean, -h * 1.00, w * 0.165, Math.PI * 1.15, Math.PI * 1.85);
  ctx.lineTo(lean, -h * 1.00);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(20,24,48,0.85)';
  roundRect(ctx, -w * 0.125 + lean, -h * 1.04, w * 0.25, h * 0.08, w * 0.04);
  ctx.fill();

  // Bubble guard: a soap film around the whole kart.
  if (shield) {
    const bubble = ctx.createRadialGradient(-w * 0.2, -h * 0.95, w * 0.1, 0, -h * 0.55, w * 0.72);
    bubble.addColorStop(0, 'rgba(190,240,255,0.05)');
    bubble.addColorStop(0.8, 'rgba(140,220,255,0.16)');
    bubble.addColorStop(1, 'rgba(190,240,255,0.45)');
    ctx.fillStyle = bubble;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.55, w * 0.66, h * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,250,255,0.8)';
    ctx.lineWidth = Math.max(1.5, w * 0.012);
    ctx.stroke();
  }
  ctx.restore();

  if (name) {
    ctx.save();
    ctx.font = `700 ${Math.max(11, w * 0.11)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(name).width + 14;
    ctx.fillStyle = 'rgba(20,12,44,0.62)';
    roundRect(ctx, x - tw / 2, y - h * 1.62, tw, Math.max(16, w * 0.16), 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(name, x, y - h * 1.62 + Math.max(16, w * 0.16) * 0.72);
    ctx.restore();
  }
}

// Multiply a #rrggbb colour's brightness.
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}
