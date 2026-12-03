// Gerador criptográfico rápido: números em [0,1) a partir de blocos de bytes aleatórios.
import { randomFillSync } from 'node:crypto';
const buf = new Uint32Array(4096);
let i = buf.length;
export function cryptoFloat() {
  if (i + 2 > buf.length) { randomFillSync(buf); i = 0; }
  // 53 bits a partir de dois inteiros de 32 bits
  const hi = buf[i++] >>> 5, lo = buf[i++] >>> 6;
  return (hi * 67108864 + lo) / 9007199254740992;
}
