// 強化画面で使うアイコンを game-icons.net(CC BY 3.0)から取り、src/icons.json にまとめる
// 使い方: node scripts/fetch-icons.mjs
import fs from 'node:fs';
const USE = {
  coin: 'delapouite/two-coins', lock: 'lorc/padlock', bed: 'delapouite/bed', door: 'delapouite/door', look: 'delapouite/binoculars', seedbag: 'delapouite/plant-seed',
  carrot: 'delapouite/carrot', gloves: 'delapouite/gloves', hand: 'lorc/hand', fist: 'lorc/fist', biceps: 'delapouite/biceps', slash: 'lorc/quick-slash', swap: 'lorc/swap-bag', crown: 'lorc/crown',
  basket: 'delapouite/basket', pack1: 'delapouite/light-backpack', pack2: 'delapouite/backpack', barrow: 'delapouite/wheelbarrow', crate: 'delapouite/wooden-crate', box: 'delapouite/cardboard-box', boots: 'lorc/boots', magnet: 'lorc/magnet', run: 'lorc/run', star: 'lorc/star-swirl',
  fork: 'delapouite/pitchfork', rake: 'delapouite/rake', slash2: 'delapouite/gardening-shears', trident: 'lorc/trident', oil: 'delapouite/oil-can', spade: 'lorc/spade', plow: 'delapouite/plow', blades: 'lorc/spinning-blades', vacuum: 'delapouite/vacuum-cleaner', tractor: 'delapouite/farm-tractor', cycle: 'lorc/cycle',
  beam: 'lorc/ringed-beam', wind: 'lorc/windy-stripes', cone: 'lorc/wind-hole', gears: 'lorc/gears', tornado: 'lorc/tornado',
  seed: 'delapouite/plant-seed', expand: 'delapouite/expand', fert: 'delapouite/fertilizer-bag', wheat: 'delapouite/tree-growth', sprout: 'lorc/sprout', leaves: 'lorc/three-leaves', hills: 'delapouite/hills', dig: 'lorc/dig-dug', root: 'lorc/root-tip', village: 'delapouite/village', farmer: 'delapouite/farmer', rain: 'lorc/raining', mountains: 'lorc/mountains', whirl: 'lorc/whirlwind', fruit: 'lorc/fruiting', dwarf: 'delapouite/dwarf-face',
  greenhouse: 'delapouite/greenhouse', brush: 'delapouite/paint-brush', bee: 'lorc/bee', potplant: 'lorc/flower-pot', dna: 'lorc/dna1', microscope: 'lorc/microscope-lens', medal: 'delapouite/laurels-trophy',
  wheat2: 'lorc/wheat', bread: 'delapouite/bread', pot: 'delapouite/cooking-pot', fries: 'delapouite/french-fries', ketchup: 'delapouite/ketchup', corn: 'delapouite/corn', pumpkin: 'delapouite/pumpkin', sparkles: 'delapouite/sparkles', apple: 'lorc/shiny-apple', goldstack: 'delapouite/gold-stack',
  talk: 'lorc/conversation', soap: 'delapouite/soap', chest: 'delapouite/full-folder', tag: 'delapouite/price-tag', drop: 'delapouite/meal', horn: 'delapouite/megaphone', laurels: 'lorc/laurels', crate2: 'delapouite/pay-money', mug: 'lorc/coffee-mug', trophy: 'lorc/trophy', shop: 'delapouite/shop', chalice: 'lorc/jeweled-chalice', mail: 'delapouite/mailbox', world: 'lorc/world',
  alarm: 'delapouite/alarm-clock', glass: 'lorc/hourglass', sunset: 'delapouite/sunset', cloud: 'delapouite/sun-cloud', coffee: 'delapouite/coffee-cup', moon: 'lorc/moon', sun: 'lorc/sun', dew: 'lorc/drop', lantern: 'lorc/lantern-flame', rays: 'lorc/sunbeams', lamp: 'delapouite/street-light', sunrise: 'delapouite/sunrise',
  twohands: 'lorc/gift-trap', juggle: 'lorc/juggler', handtruck: 'delapouite/hand-truck', cargo: 'delapouite/cargo-crate', crane: 'lorc/cargo-crane', cycle2: 'lorc/return-arrow', crate3: 'delapouite/stockpiles', throw: 'delapouite/throwing-ball', spear: 'lorc/thrown-spear', splash: 'lorc/splash', lever: 'lorc/lever',
  hole: 'delapouite/hole', coins: 'delapouite/coins-pile', echo: 'lorc/echo-ripples', funnel: 'delapouite/funnel', vortex: 'lorc/vortex', cog: 'lorc/cog', pokecog: 'lorc/pokecog', generator: 'delapouite/power-generator', overdrive: 'lorc/overdrive', nightshift: 'delapouite/night-sleep', wash: 'delapouite/washing-machine', boxup: 'delapouite/box-unpacking', ribbon: 'delapouite/ribbon-medal', present: 'delapouite/present',
  belt: 'delapouite/fast-forward-button', robot: 'lorc/vintage-robot', factory: 'delapouite/factory', arm: 'delapouite/factory-arm', bounce: 'lorc/bubbles', spring: 'delapouite/bouncing-spring', plasma: 'lorc/plasma-bolt', windslap: 'lorc/wind-slap', sprint: 'lorc/sprint', watergun: 'delapouite/water-gun',
  onion: 'delapouite/garlic', potato: 'delapouite/potato', tomato: 'delapouite/tomato', popcorn: 'delapouite/popcorn', ghost: 'lorc/pumpkin-lantern', clock: 'lorc/clockwork',
  battery: 'delapouite/car-battery', battery2: 'lorc/lightning-arc', charge: 'delapouite/plug', claw: 'delapouite/robot-grab', hammer: 'delapouite/wood-club', hammer2: 'lorc/flat-hammer', quake: 'lorc/quake-stomp', cart: 'delapouite/old-wagon', engine: 'lorc/cogsplosion', giant: 'delapouite/giant', axe: 'lorc/wood-axe', horizon: 'delapouite/horizon-road', giantcrop: 'delapouite/beet', bomb: 'lorc/unlit-bomb', boom: 'lorc/bright-explosion',
  rings: 'lorc/linked-rings', spiral: 'lorc/spiral-arrow', twirl: 'lorc/twirly-flower', fire: 'lorc/campfire', grail: 'lorc/holy-grail', vine: 'lorc/vine-whip',
  onigiri: 'delapouite/onigori', bottle: 'delapouite/water-bottle', lungs: 'delapouite/lungs', calm: 'lorc/meditation', lift: 'delapouite/weight-lifting-up', heart: 'lorc/heart-organ', nap: 'delapouite/person-in-bed',
  tap: 'delapouite/tap', shower: 'delapouite/shower', tank: 'delapouite/water-tank', sprinkle: 'delapouite/plant-watering', splash2: 'lorc/water-splash', downpour: 'lorc/heavy-rain', flask: 'lorc/bubbling-flask', recycle: 'lorc/recycle', worm: 'delapouite/dig-hole', check: 'delapouite/checklist', stamp: 'delapouite/stamper', loupe: 'lorc/magnifying-glass', diploma: 'delapouite/diploma',
};
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
const run = promisify(execFile), out = {}, all = Object.entries(USE), svgs = [];
for (let i = 0; i < all.length; i += 12) svgs.push(...(await Promise.all(all.slice(i, i + 12).map(([, n]) => run('curl', ['-sf', '-m', '20', `https://game-icons.net/icons/ffffff/transparent/1x1/${n}.svg`])))).map((r) => r.stdout));
for (const [i, [k, n]] of all.entries()) {
  const svg = svgs[i];
  out[k] = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]).join('');
  if (!out[k]) throw new Error('パスがありません: ' + n);
}
fs.writeFileSync('src/icons.json', JSON.stringify(out, null, 1));
