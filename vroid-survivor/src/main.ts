import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import { Game } from './game';
import { Hero } from './hero';
import { $ } from './ui';
import { loadVRM, saveVRM } from './storage';

const game = new Game($<HTMLCanvasElement>('gl'), $<HTMLCanvasElement>('fx'));

function showAvatar(hero: Hero, isVRM: boolean): void {
  $('avatarName').textContent = hero.meta.name;
  $('avatarAuthor').textContent = isVRM
    ? hero.meta.author ? `作者:${hero.meta.author}` : 'VRMを読み込みました'
    : 'VRMを読み込むと、そのキャラで遊べます';
  $('resetAvatar').hidden = !isVRM;
}

async function useVRM(buf: ArrayBuffer, save: boolean): Promise<void> {
  $('loading').hidden = false;
  try {
    const hero = await Hero.fromVRM(buf.slice(0));
    game.setHero(hero);
    showAvatar(hero, true);
    if (save) await saveVRM(buf);
  } catch (e) {
    console.error(e);
    alert('VRMを読み込めませんでした。ファイルを確かめてください。');
  } finally {
    $('loading').hidden = true;
  }
}

$<HTMLInputElement>('vrmInput').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) await useVRM(await f.arrayBuffer(), true);
  (e.target as HTMLInputElement).value = '';
});

$('resetAvatar').addEventListener('click', async () => {
  const hero = Hero.placeholder();
  game.setHero(hero);
  showAvatar(hero, false);
  await saveVRM(null);
});

$('startBtn').addEventListener('click', () => game.start());

// ドラッグ&ドロップ
const title = $('title');
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (game.state === 'title') title.classList.add('dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) title.classList.remove('dragging');
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  title.classList.remove('dragging');
  const f = e.dataTransfer?.files?.[0];
  if (f && game.state === 'title') await useVRM(await f.arrayBuffer(), true);
});

// 前回のVRMを復元
void loadVRM().then((buf) => {
  if (buf) void useVRM(buf, false);
});

// 開発中だけ、動作確認用にコンソールから触れるようにする
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
