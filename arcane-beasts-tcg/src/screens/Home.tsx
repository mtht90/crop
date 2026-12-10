import { CHAPTERS, episodeLabel } from '../story';
import { nextChapterIndex } from '../story/flow';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { activeDeck, collectionPct, extCtx, freePackState, useStore, RIVALS } from '../state/store';
import { card } from '../engine/cards';
import { canClaimLogin, claimableCount, expToNext } from '../state/progress';
import { PARTS } from '../story';
import { LoginTrack } from './Missions';
import { hasUnreadNews, newsAtStart, useNews } from './News';
import { NEWS } from '../state/news';
import { artUrl } from '../lib/assets';
import { Icon } from '../ui/Icon';
import { foley, playMusic, sfx } from '../audio/audio';
import type { Screen, Wallet } from '../state/store';

interface TileDef {
  to: Screen;
  title: string;
  sub: string;
  bg: string;
  fig: string;
  icon: string;
  badge?: string;
}

let loginShown = false;
/** UI preview variant (?ui=a|b|c) */
const UI = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('ui')) || 'b';
let newsShown = false;

export function Home() {
  const save = useStore((s) => s.save);
  const go = useStore((s) => s.go);
  useEffect(() => playMusic('menu'), []);
  const deck = activeDeck(save);
  const pct = Math.floor(collectionPct(save));
  const nextIdx = nextChapterIndex(save);
  const nextCh = CHAPTERS[nextIdx];
  const missionN = claimableCount(save.progress, extCtx(save));
  const p = save.progress;
  const newsOpen = useNews((s) => s.open);
  const showNews = useNews((s) => s.show);
  // お知らせ first (once per start, unless hidden for today), then the login bonus
  useEffect(() => {
    if (newsShown) return;
    newsShown = true;
    if (newsAtStart(save.newsHideDay)) showNews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [loginOpen, setLoginOpen] = useState(() => {
    // pop the login bonus once per session; afterwards it lives in ミッション
    return canClaimLogin(save.progress) && !loginShown;
  });
  useEffect(() => {
    loginShown = true;
  }, []);
  const tiles: TileDef[] = [
    { to: 'store', title: 'パック', sub: '毎日無料パック', bg: 'story/swamp-02', fig: 'monsters/jinn', icon: 'cards' },
    { to: 'missions', title: 'ミッション', sub: missionN ? '報酬を受け取れます' : 'デイリー・実績', bg: 'story/landscape-castle', fig: 'humans/mage-white+female', icon: 'trophy', badge: missionN ? `${missionN}` : undefined },
    { to: 'collection', title: 'コレクション', sub: `収集率 ${pct}%`, bg: 'story/landscape-mountains-01', fig: 'monsters/sea-serpent', icon: 'cards', badge: save.newCards.length ? `NEW ${save.newCards.length}` : undefined },
    { to: 'deck', title: 'デッキ', sub: deck ? deck.name : 'デッキを組もう', bg: 'story/grim-altar', fig: 'woses/ancient-wose', icon: 'deck' },
  ];
  const fp = freePackState(save);
  const partner = (() => { try { return deck ? card(deck.cover) : null; } catch { return null; } })();
  const partArt = partner?.art ?? 'monsters/fire-dragon';
  const partEp = save.story.cleared.filter((id) => CHAPTERS.find((c) => c.id === id && c.part === nextCh.part)).length;
  const partTotal = CHAPTERS.filter((c) => c.part === nextCh.part).length;
  const hhmm = (t: number) => { const m = Math.max(0, Math.ceil((t - Date.now()) / 60000)); return m >= 60 ? `あと${Math.floor(m / 60)}時間${m % 60}分` : `あと${m}分`; };
  const todos: { to: Screen; ico: string; t: string; s: string; on: boolean }[] = [
    { to: 'arena', ico: 'book', t: 'ストーリーの続き', s: `${episodeLabel(nextCh)}「${nextCh.title}」`, on: true },
    { to: 'store', ico: 'cards', t: '無料パック', s: fp.ready ? `今すぐ開けられます（残り${fp.left}）` : fp.readyAt ? `次は${hhmm(fp.readyAt)}` : '今日はおしまい', on: fp.ready },
    { to: 'missions', ico: 'trophy', t: 'ミッション', s: missionN ? `${missionN}件の報酬を受け取れます` : 'デイリーに挑戦中', on: missionN > 0 },
  ];
  const tap = (to: Screen) => {
    sfx('expand', 0.5);
    go(to);
  };

  return (
    <div className={`screen home3${UI ? ' ui-' + UI : ''}`}>
      <div className="page-bg" style={{ backgroundImage: `url(${artUrl('story/landscape-hills-02')})` }} />
      <div className="page-shade" />
      <div className="page">
        <header className="page-head home3-head">
          <div className="home3-logo">
            <b>ARCANE BEASTS</b>
            <small>TRADING CARD GAME</small>
          </div>
          <div className="page-head-right">
            <div className="lv-chip2" title="プレイヤーレベル">
              <b>Lv.{p.level}</b>
              <div className="xb">
                <div style={{ transform: `scaleX(${p.exp / expToNext(p.level)})` }} />
              </div>
            </div>
            <span className="coin-chip gem-chip">
              <Icon name="gem" /> {save.gems.toLocaleString()}
            </span>
          </div>
        </header>

        <div className="page-inner home3-grid">
          <button
            className="box home3-news"
            onClick={() => {
              sfx('expand', 0.4);
              showNews();
            }}
          >
            <span className="news-kind">お知らせ</span>
            <b>{NEWS[0].title}</b>
            {hasUnreadNews(save.newsSeen) && <i className="news-new">NEW</i>}
            <span className="news-caret">▶</span>
          </button>
          {UI === 'b' ? (
            <motion.div className="tile2 big home3-hero home3-partner" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <img className="bg" src={artUrl('story/landscape-lava')} alt="" />
              <div className="shade" />
              <img className="fig" src={artUrl(partArt)} alt="" />
              <div className="label">
                <span className="hp-kicker">{PARTS[nextCh.part - 1].name}「{PARTS[nextCh.part - 1].title}」</span>
                <h2>{nextCh.title}</h2>
                <div className="hp-prog"><i style={{ width: `${(partEp / partTotal) * 100}%` }} /></div>
                <p>第{partEp + 1}話 / 全{partTotal}話　相棒：{partner?.name ?? 'ヴォルカリオン'}</p>
                <div className="hp-btns">
                  <button className="hp-go" onClick={() => tap('arena')}><Icon name="swords" /> ストーリーを続ける</button>
                  <button className="hp-sub" onClick={() => tap('arena')}>ほかのバトル</button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div className="tile2 big home3-hero" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} onMouseEnter={() => foley.hover()} onClick={() => tap('arena')}>
              <img className="bg" src={artUrl('story/landscape-lava')} alt="" />
              <div className="shade" />
              <img className="fig" src={artUrl('monsters/fire-dragon')} alt="" />
              <div className="label">
                <div className="ico">
                  <Icon name="swords" />
                </div>
                <h2>バトル</h2>
                <p>{save.story.started ? `ストーリー ${episodeLabel(nextCh)}「${nextCh.title}」` : 'ストーリー・CPU対戦・オンライン対戦'}</p>
              </div>
            </motion.div>
          )}

          <div className="home3-tiles">
            {tiles.map((t, i) => (
              <motion.div
                key={t.to}
                className="tile2"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.06 + 0.05 * i, duration: 0.45 }}
                onMouseEnter={() => foley.hover()}
                onClick={() => tap(t.to)}
              >
                <img className="bg" src={artUrl(t.bg)} alt="" />
                <div className="shade" />
                <img className="fig" src={artUrl(t.fig)} alt="" />
                <div className="label">
                  <div className="ico">
                    <Icon name={t.icon} />
                  </div>
                  <h2>{t.title}</h2>
                  <p>{t.sub}</p>
                </div>
                {t.badge && <div className="badge">{t.badge}</div>}
              </motion.div>
            ))}
          </div>

          {UI && (
            <motion.div className="box home3-todo" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.45 }}>
              <div className="todo-h">今日やること</div>
              {todos.filter((t) => !(UI === 'b' && t.to === 'arena')).map((t) => (
                <button key={t.t} className={`todo-row${t.on ? ' on' : ''}`} onClick={() => tap(t.to)}>
                  <span className="todo-ico"><Icon name={t.ico} /></span>
                  <span className="todo-tx"><b>{t.t}</b><small>{t.s}</small></span>
                  <span className="todo-go">{t.on ? '▶' : ''}</span>
                </button>
              ))}
              <div className="todo-stats">
                <span>勝利 <b>{save.wins}</b></span>
                <span>強敵 <b>{save.beaten.length}/{RIVALS.length}</b></span>
                <span>収集 <b>{pct}%</b></span>
              </div>
            </motion.div>
          )}
          {!UI ? (<motion.div className="box home3-stats" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.45 }}>
            <div>
              <b>{save.wins}</b>
              <span>勝利</span>
            </div>
            <div>
              <b>
                {save.beaten.length}/{RIVALS.length}
              </b>
              <span>強敵撃破</span>
            </div>
            <div>
              <b>
                {save.story.cleared.length}/{CHAPTERS.length}
              </b>
              <span>ストーリー</span>
            </div>
            <div>
              <b>{pct}%</b>
              <span>コレクション</span>
            </div>
          </motion.div>) : null}
        </div>
      </div>
      <AnimatePresence>{loginOpen && !newsOpen && <LoginModal onClose={() => setLoginOpen(false)} />}</AnimatePresence>
    </div>
  );
}

function LoginModal({ onClose }: { onClose: () => void }) {
  const [got, setGot] = useState<Wallet | null>(null);
  return (
    <motion.div className="login-modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
      <motion.div
        className="panel login-modal"
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        style={{ position: 'relative' }}
      >
        <button className="icon-btn close" title="閉じる" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h2>ログインボーナス</h2>
        {got && <div className="sub">{`${got.gems} ジェムを受け取りました`}</div>}
        <LoginTrack
          compact
          onClaim={(c) => {
            if (!c.coins && !c.gems) return;
            setGot(c);
            foley.chime(6);
            sfx('gold', 0.6);
            setTimeout(onClose, 1700);
          }}
        />
      </motion.div>
    </motion.div>
  );
}
