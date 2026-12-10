import { deliverFile, exportZip, importZip } from './backup';
import { stats } from './db';
import { disablePush, enablePush, isIOS, isStandalone, pushState, syncPush, testPush } from './push';
import { loadSettings, saveSettings } from './settings';
import { $, formatBytes } from './ui';

const PUSH_TEXT: Record<string, string> = {
  unconfigured: '通知サーバーがまだ設定されていません(push-worker を公開して、ビルド時に VITE_PUSH_API と VITE_VAPID_PUBLIC_KEY を渡すと使えます)。',
  unsupported: 'このブラウザは通知に対応していません。',
  'needs-install': 'iPhone ではホーム画面に追加したアプリからだけ通知を受け取れます。',
  denied: '通知がブロックされています。端末の設定で、このアプリの通知を許可してください。',
};

export class SettingsView {
  private busy = false;

  constructor() {
    const time = $<HTMLInputElement>('time');
    time.addEventListener('change', () => void this.changeTime(time.value));
    $('pushOn').addEventListener('click', () => void this.run('pushStatus', async () => {
      const nextAt = await enablePush(loadSettings().reminderTime);
      saveSettings({ pushEnabled: true });
      return `オンにしました。次の通知: ${new Date(nextAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;
    }));
    $('pushOff').addEventListener('click', () => void this.run('pushStatus', async () => {
      await disablePush();
      saveSettings({ pushEnabled: false });
      return 'オフにしました。';
    }));
    $('pushTest').addEventListener('click', () => void this.run('pushStatus', async () => {
      await testPush();
      return 'テスト通知を送りました。数秒で届きます。';
    }));
    $('exportAll').addEventListener('click', () => void this.export({}));
    $('exportOne').addEventListener('click', () => {
      const v = $<HTMLInputElement>('exportMonth').value; // 'YYYY-MM'
      if (!v) return void ($('backupStatus').textContent = '月を選んでください。');
      void this.export({ from: `${v}-01`, to: `${v}-31` });
    });
    $<HTMLInputElement>('importFile').addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (file) void this.run('backupStatus', async () => {
        const r = await importZip(file, (m) => ($('backupStatus').textContent = m));
        void this.refreshStorage();
        return `${r.added}枚を復元しました${r.skipped ? `(${r.skipped}枚はすでにありました)` : ''}。`;
      });
    });
  }

  async open(): Promise<void> {
    const s = loadSettings();
    $<HTMLInputElement>('time').value = s.reminderTime;
    const now = new Date();
    $<HTMLInputElement>('exportMonth').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    $('backupStatus').textContent = '';
    $('install').hidden = !(isIOS() && !isStandalone());
    this.renderPush();
    await this.refreshStorage();
  }

  private renderPush(msg?: string): void {
    const st = pushState();
    const on = loadSettings().pushEnabled && st === 'available';
    $('pushStatus').textContent = msg ?? PUSH_TEXT[st] ?? (on ? `毎日 ${loadSettings().reminderTime} に通知します。` : 'オフ');
    $('pushOn').hidden = on || st !== 'available';
    $('pushOff').hidden = !on;
    $('pushTest').hidden = !on;
  }

  private async changeTime(v: string): Promise<void> {
    if (!/^\d{2}:\d{2}$/.test(v)) return;
    saveSettings({ reminderTime: v });
    if (loadSettings().pushEnabled && pushState() === 'available') {
      await this.run('pushStatus', async () => {
        await syncPush(v);
        return `毎日 ${v} に通知します。`;
      });
    } else this.renderPush();
  }

  private async export(range: { from?: string; to?: string }): Promise<void> {
    await this.run('backupStatus', async () => {
      const { blob, name, count } = await exportZip(range, (m) => ($('backupStatus').textContent = m));
      const how = await deliverFile(blob, name);
      return `${count}枚(${formatBytes(blob.size)})を${how === 'shared' ? '共有しました' : 'ダウンロードしました'}。`;
    });
  }

  private async refreshStorage(): Promise<void> {
    const { photos, days } = await stats();
    let text = `${days}日分・${photos}枚`;
    try {
      const est = await navigator.storage?.estimate?.();
      if (est?.usage != null) text += ` ・ 使用 ${formatBytes(est.usage)}${est.quota ? ` / 上限の目安 ${formatBytes(est.quota)}` : ''}`;
      const persisted = await navigator.storage?.persisted?.();
      text += persisted ? ' ・ 消えにくい保存: オン' : ' ・ 消えにくい保存: 未許可';
    } catch { /* 取れなくてもよい */ }
    $('storage').textContent = text;
  }

  /** ボタン処理の共通部分: 二重実行を防ぎ、結果かエラーを表示 */
  private async run(target: 'pushStatus' | 'backupStatus', fn: () => Promise<string>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    document.body.classList.add('busy');
    try {
      const msg = await fn();
      if (target === 'pushStatus') this.renderPush(msg);
      else $(target).textContent = msg;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (target === 'pushStatus') this.renderPush(msg);
      else $(target).textContent = msg;
    } finally {
      this.busy = false;
      document.body.classList.remove('busy');
    }
  }
}
