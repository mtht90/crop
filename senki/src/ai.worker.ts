// CPU の思考を別スレッドで行い、演出を止めないようにする。
import { think, type Level } from "./ai.ts";
import type { Action, State } from "./rules.ts";

self.onmessage = (e: MessageEvent<{ id: number; st: State; level: Level; avoid: Action | null }>) => {
  const { id, st, level, avoid } = e.data;
  const r = think(st, level, avoid);
  (self as unknown as Worker).postMessage({ id, ...r });
};
