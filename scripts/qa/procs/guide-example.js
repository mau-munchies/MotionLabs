defineProcedural({
  params: { count: { type: 'number', default: 24, min: 3, max: 200 }, color: { type: 'color', default: '#F2C14E' } },
  draw(ctx, a) {                         // a = api: t, duration, progress, w, h, params, rand(i, j), noise(x, y), stagger(…), ease.*, mix, alpha, TAU
    for (let i = 0; i < a.params.count; i++) {
      const ang = a.rand(i, 1) * a.TAU + a.t * (0.4 + a.rand(i, 2));   // aleatório SEMPRE por índice, nunca Math.random
      const r = a.w * (0.12 + 0.3 * a.rand(i));
      ctx.globalAlpha = a.stagger(i, 0.04, 0.6, a.ease.expoOut);         // entram em cascata
      ctx.fillStyle = a.params.color;
      ctx.beginPath(); ctx.arc(a.w / 2 + Math.cos(ang) * r, a.h / 2 + Math.sin(ang) * r, 8, 0, a.TAU); ctx.fill();
    }
  },
})
