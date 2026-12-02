// Quadro "vazio": quase todos os pixels com o mesmo brilho (fundo chapado, tela preta). Puro e seguro no navegador:
// serve ao video_check (quadros do MP4, em cinza) e às checagens de pixels do lint.

/** fração de pixels que faz um quadro valer como vazio */
export const UNIFORM_SHARE = 0.995;

/** brilho (0-255) de cada pixel de um RGBA, com os pesos de luminância 0,299 / 0,587 / 0,114 */
export function lumaOf(rgba: ArrayLike<number>): Uint8Array {
  const n = Math.floor(rgba.length / 4);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  return out;
}

/** a fração de pixels a até `tol` níveis da mediana (histograma de 256) e a própria mediana */
export function nearUniform(luma: ArrayLike<number>, tol = 6): { share: number; value: number } {
  const n = luma.length;
  if (!n) return { share: 0, value: 0 };
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.max(0, Math.min(255, luma[i] | 0))]++;
  let acc = 0;
  let value = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc * 2 >= n) {
      value = v;
      break;
    }
  }
  let near = 0;
  for (let v = Math.max(0, value - tol); v <= Math.min(255, value + tol); v++) near += hist[v];
  return { share: near / n, value };
}
