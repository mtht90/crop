export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

/** ページ内の確認ダイアログ(confirm() はホーム画面アプリで使いにくいので自前) */
export function confirmDialog(text: string, yes = '削除'): Promise<boolean> {
  const box = $('confirm');
  $('confirmText').textContent = text;
  $('confirmYesText').textContent = yes;
  box.hidden = false;
  $('confirmNo').focus();
  return new Promise((resolve) => {
    const finish = (v: boolean) => {
      box.hidden = true;
      $('confirmYes').removeEventListener('click', onYes);
      $('confirmNo').removeEventListener('click', onNo);
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onYes = () => finish(true);
    const onNo = () => finish(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(false); };
    $('confirmYes').addEventListener('click', onYes);
    $('confirmNo').addEventListener('click', onNo);
    document.addEventListener('keydown', onKey);
  });
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
