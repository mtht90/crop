// ブラウザの中(IndexedDB)に録音を保存する。ページを閉じても消えない。
const DB = 'utagoe-kit';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('takes', { keyPath: 'id' }); // 課題フレーズの記録(音声は audio に)
      d.createObjectStore('free', { keyPath: 'id' }); // じゆう録音の記録
      d.createObjectStore('audio', { keyPath: 'id' }); // 音声 { id, pcm: Int16Array, sampleRate }
      d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    const r = fn(s);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('保存できませんでした(空き容量が足りないかもしれません)'));
  });
}

export const store = {
  put: (name, value) => tx(name, 'readwrite', (s) => s.put(value)),
  get: (name, key) => tx(name, 'readonly', (s) => s.get(key)),
  del: (name, key) => tx(name, 'readwrite', (s) => s.delete(key)),
  all: (name) => tx(name, 'readonly', (s) => s.getAll()),
  keys: (name) => tx(name, 'readonly', (s) => s.getAllKeys()),
  setKV: (key, value) => tx('kv', 'readwrite', (s) => s.put(value, key)),
  getKV: (key) => tx('kv', 'readonly', (s) => s.get(key)),
  /** 記録と音声をいっしょに保存(どちらかだけ残ることがないように) */
  async putWithAudio(name, meta, audio) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction([name, 'audio'], 'readwrite');
      t.objectStore(name).put(meta);
      t.objectStore('audio').put(audio);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('保存できませんでした(空き容量が足りないかもしれません)'));
    });
  },
  async delWithAudio(name, id, audioId) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction([name, 'audio'], 'readwrite');
      t.objectStore(name).delete(id);
      t.objectStore('audio').delete(audioId);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  },
};
