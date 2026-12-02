// チャームのアイコン:アニメ調のステッカー(主線つきの丸+アイコン+キラキラ)
import { sparkle } from '../render/coinArt.ts';

const RING = ['#5fd2ff', '#ff9a3a', '#ff5fa2'];

export function charmBadge(icon: string, rarity: 0 | 1 | 2, size = 96): string {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const C = size / 2, R = size * 0.44;
  x.fillStyle = '#1d0f33';
  x.beginPath();
  x.arc(C, C + size * 0.03, R + size * 0.04, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = RING[rarity];
  x.beginPath();
  x.arc(C, C, R, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#fffaf0';
  x.beginPath();
  x.arc(C, C, R * 0.8, 0, Math.PI * 2);
  x.fill();
  x.font = `${Math.round(R * 1.05)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(icon, C, C + R * 0.06);
  sparkle(x, C + R * 0.62, C - R * 0.62, R * 0.28);
  return c.toDataURL('image/png');
}
