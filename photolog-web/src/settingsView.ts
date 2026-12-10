import { deliverFile, exportZip, importZip } from './backup';
import { stats } from './db';
import { disablePush, enablePush, isIOS, isStandalone, pushState, syncPush, testPush, type PushPrefs } from './push';
import { HOURLY_FROM, HOURLY_TO, loadSettings, saveSettings } from './settings';
import { $, formatBytes } from './ui';

const PUSH_TEXT: Record<string, string> = {
  unconfigured: '通知サーバーがまだ設定されていません(push-worker を公開して、ビルド時に VITE_PUSH_API と VITE_VAPID_PUBLIC_KEY を渡すと使えます)。カメラ画面のひと言とタイムラインはそのまま使えます。',
  unsupported: 'このブラウザは通知に対応していません。',
  'needs-install': 'iPhone ではホーム画面に追加したアプリからだけ通知を受け取れます。',
  denied: '通知がブロックされています。端末の設定で、このアプリの通知を許可してください。',
};

const when = (t: number) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

export class SettingsView {
  private busy = false;

  constructor() {
    const time = $<HTMLInputElement>('time');
    time.addEventListener('change', () => void this.changeTime(time.value));
    $('hourly').addEventListener('click', () => void this.toggle('hourlyOn'));
    $('daily').addEventListener('click', () => void this.toggle('dailyOn'));
    $('testHourly').addEventListener('click', () => void this.run('pushStatus', async () => {
      await testPush('hourly');
      return '声かけのテストを送りました。数秒で届きます。';
    }));
    $('testDaily').addEventListener('click', () => void this.run('pushStatus', async () => {
      await testPush('daily');
      return 'ログ通知のテストを送りました。数秒で届きます。';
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
    const ok = st === 'available';
    const s = loadSettings();
    const hourly = ok && s.hourlyOn;
    const daily = ok && s.dailyOn;
    $('pushState').hidden = ok;
    $('pushState').textContent = PUSH_TEXT[st] ?? '';
    for (const [id, on] of [['hourly', hourly], ['daily', daily]] as const) {
      $(id).setAttribute('aria-checked', String(on));
      $<HTMLButtonElement>(id).disabled = !ok;
    }
    $('testHourly').hidden = !hourly;
    $('testDaily').hidden = !daily;
    $('pushStatus').textContent = msg ?? (daily ? `毎日 ${s.reminderTime} に、その日のカットをつないだログが届きます。`
      : 'オフ(アプリを開いたときだけ「今日のログを再生」を出します)');
  }

  /** スイッチ: どちらかがオンなら購読して設定を送る、両方オフなら購読をやめる */
  private async toggle(key: 'hourlyOn' | 'dailyOn'): Promise<void> {
    const cur = loadSettings();
    const prefs: PushPrefs = { reminderTime: cur.reminderTime, hourlyOn: cur.hourlyOn, dailyOn: cur.dailyOn, [key]: !cur[key] };
    await this.run('pushStatus', async () => {
      if (!prefs.hourlyOn && !prefs.dailyOn) {
        await disablePush();
        saveSettings(prefs);
        return '通知をすべてオフにしました。';
      }
      const r = await enablePush(prefs);
      saveSettings(prefs);
      if (key === 'hourlyOn') {
        return prefs.hourlyOn ? `声かけをオンにしました(${HOURLY_FROM}〜${HOURLY_TO}時)。次: ${r.hourlyAt ? when(r.hourlyAt) : '-'}` : '声かけをオフにしました。';
      }
      return prefs.dailyOn ? `ログ通知をオンにしました。次: ${r.nextAt ? when(r.nextAt) : '-'}` : 'ログ通知をオフにしました。';
    });
  }

  private async changeTime(v: string): Promise<void> {
    if (!/^\d{2}:\d{2}$/.test(v)) return;
    const s = saveSettings({ reminderTime: v });
    if ((s.dailyOn || s.hourlyOn) && pushState() === 'available') {
      await this.run('pushStatus', async () => {
        await syncPush(s);
        return `毎日 ${v} に、その日のカットをつないだログが届きます。`;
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
    let text = `${days}日分・${photos}カット`;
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
