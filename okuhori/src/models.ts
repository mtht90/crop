import * as T from 'three';
import raw from './assets/models.json';
type Raw = { p: string; n: string; c: string };
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export type ModelName = keyof typeof raw;
/** size: 一番長い辺の長さ。center: true なら中心、false なら底面が原点 */
export function model(name: string, size: number, center = false): T.BufferGeometry {
  const r = (raw as Record<string, Raw>)[name], g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(bytes(r.p).buffer), 3));
  g.setAttribute('normal', new T.BufferAttribute(new Int8Array(bytes(r.n).buffer), 3, true));
  g.setAttribute('color', new T.BufferAttribute(bytes(r.c), 3, true));
  g.computeBoundingBox();
  const b = g.boundingBox!, s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3()), k = size / Math.max(s.x, s.y, s.z);
  g.translate(-c.x, center ? -c.y : -b.min.y, -c.z).scale(k, k, k);
  return g;
}
