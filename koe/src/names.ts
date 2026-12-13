// 部位名(Z-Anatomy の英語名 → 日本語)。左右の印(.l / .r)はここに入れずに付け直す。
export const JA: Record<string, string> = {
  // 骨
  'Atlas (C1)': '環椎(第1頸椎)',
  'Axis (C2)': '軸椎(第2頸椎)',
  'Vertebra C3': '第3頸椎',
  'Vertebra C4': '第4頸椎',
  'Vertebra C5': '第5頸椎',
  'Vertebra C6': '第6頸椎',
  'Vertebra C7': '第7頸椎',
  'Ethmoid bone': '篩骨',
  'Frontal bone': '前頭骨',
  'Parietal bone': '頭頂骨',
  'Occipital bone': '後頭骨',
  'Temporal bone': '側頭骨',
  'Sphenoid bone': '蝶形骨',
  'Hyoid bone': '舌骨',
  'Inferior nasal concha bone': '下鼻甲介',
  'Lacrimal bone': '涙骨',
  'Mandible': '下顎骨(したあご)',
  'Maxilla': '上顎骨(うわあご)',
  'Nasal bone': '鼻骨',
  'Palatine bone': '口蓋骨',
  'Vomer': '鋤骨',
  'Zygomatic bone': '頬骨',
  // 軟骨
  'Arytenoid cartilage': '披裂軟骨(声帯を動かす軟骨)',
  'Corniculate cartilage': '小角軟骨',
  'Cricoid cartilage': '輪状軟骨',
  'Thyroid cartilage': '甲状軟骨(のどぼとけ)',
  'Epiglottis': '喉頭蓋(気管のふた)',
  'Lateral process of nasal septal cartilage': '外側鼻軟骨',
  'Major alar cartilage': '大鼻翼軟骨',
  'Nasal septal cartilage': '鼻中隔軟骨',
  // 声の通り道
  'Tongue': '舌',
  'Soft palate': '軟口蓋',
  'Uvula of palate': '口蓋垂(のどちんこ)',
  'Nasopharynx': '上咽頭(鼻の奥)',
  'Oropharynx': '中咽頭(口の奥)',
  'Laryngopharynx': '下咽頭',
  'Mucosa of nasal cavity': '鼻腔の粘膜',
  'Gingiva': '歯ぐき',
  // 歯
  'Upper medial incisor': '上の中切歯',
  'Upper lateral incisor': '上の側切歯',
  'Upper canine': '上の犬歯',
  'Upper first premolar': '上の第1小臼歯',
  'Upper second premolar': '上の第2小臼歯',
  'Upper first molar tooth': '上の第1大臼歯',
  'Upper second molar tooth': '上の第2大臼歯',
  'Lower medial incisor': '下の中切歯',
  'Lower lateral incisor': '下の側切歯',
  'Lower canine': '下の犬歯',
  'Lower first premolar': '下の第1小臼歯',
  'Lower second premolar': '下の第2小臼歯',
  'Lower first molar tooth': '下の第1大臼歯',
  'Lower second molar tooth': '下の第2大臼歯',
  // 靭帯・膜
  'Articular disc of temporomandibular joint': '顎関節の関節円板',
  'Lateral thyrohyoid ligament': '外側甲状舌骨靭帯',
  'Median cricothyroid ligament': '正中輪状甲状靭帯',
  'Median thyrohyoid ligament': '正中甲状舌骨靭帯',
  'Quadrangular membrane': '四角膜',
  // 筋肉
  'Anterior belly of digastric muscle': '顎二腹筋(前腹)',
  'Posterior belly of digastric muscle': '顎二腹筋(後腹)',
  'Intermediate tendon of digastric muscle': '顎二腹筋の中間腱',
  'Ary-epiglottic part of oblique arytenoid muscle': '披裂喉頭蓋筋',
  'Transverse arytenoid muscle': '横披裂筋(声帯を閉じる)',
  'Lateral crico-arytenoid muscle': '外側輪状披裂筋(声帯を閉じる)',
  'Posterior crico-arytenoid muscle': '後輪状披裂筋(声帯を開く)',
  'Oblique part of cricothyroid muscle': '輪状甲状筋(斜部・声を高くする)',
  'Straight part of cricothyroid muscle': '輪状甲状筋(直部・声を高くする)',
  'External part of thyro-arytenoid muscle': '甲状披裂筋(声帯をゆるめる)',
  'Thyro-epiglottic part of thyro-arytenoid muscle': '甲状喉頭蓋筋',
  'Bucinator': '頬筋',
  'Deep part of masseter': '咬筋(深部)',
  'Superficial part of masseter': '咬筋(浅部)',
  'Masseteric fascia': '咬筋の筋膜',
  'Temporalis muscle': '側頭筋',
  'Medial pterygoid muscle': '内側翼突筋',
  'Inferior head of lateral pterygoid muscle': '外側翼突筋(下頭・口を開ける)',
  'Superior head of lateral pterygoid muscle': '外側翼突筋(上頭)',
  'Depressor anguli oris': '口角下制筋',
  'Depressor labii inferioris': '下唇下制筋',
  'Levator anguli oris': '口角挙筋',
  'Levator labii superioris': '上唇挙筋',
  'Mentalis muscle': 'オトガイ筋',
  'Orbicularis oris muscle': '口輪筋(唇をすぼめる)',
  'Risorius muscle': '笑筋',
  'Zygomaticus major muscle': '大頬骨筋',
  'Zygomaticus minor muscle': '小頬骨筋',
  'Genioglossus muscle': 'オトガイ舌筋(舌を前に出す)',
  'Hyoglossus muscle': '舌骨舌筋(舌を下げる)',
  'Styloglossus muscle': '茎突舌筋(舌を後ろ上へ引く)',
  'Geniohyoid muscle': 'オトガイ舌骨筋',
  'Mylohyoid muscle': '顎舌骨筋(口の底)',
  'Stylohyoid muscle': '茎突舌骨筋',
  'Thyrohyoid muscle': '甲状舌骨筋',
  'Sternohyoid muscle': '胸骨舌骨筋',
  'Sternothyroid muscle': '胸骨甲状筋',
  'Omohyoid muscle': '肩甲舌骨筋',
  'Sternocleidomastoid muscle': '胸鎖乳突筋',
  'Superior pharyngeal constrictor': '上咽頭収縮筋',
  'Middle pharyngeal constrictor': '中咽頭収縮筋',
  'Inferior pharyngeal constrictor': '下咽頭収縮筋',
  'Palatopharyngeus muscle': '口蓋咽頭筋',
  'Stylopharyngeus muscle': '茎突咽頭筋',
};

export type Group = 'bone' | 'teeth' | 'cartilage' | 'tongue' | 'tract' | 'muscle' | 'ligament' | 'folds';

export const GROUPS: { id: Group; label: string; color: number; opacity: number; on: boolean }[] = [
  { id: 'bone', label: '骨', color: 0xe8dcc4, opacity: 1, on: true },
  { id: 'teeth', label: '歯', color: 0xfbf7ee, opacity: 1, on: true },
  { id: 'cartilage', label: '軟骨', color: 0x9fd3e0, opacity: 1, on: true },
  { id: 'tongue', label: '舌', color: 0xff9a6e, opacity: 1, on: true },
  { id: 'tract', label: 'のど・鼻・軟口蓋', color: 0xa8566a, opacity: 1, on: true },
  { id: 'folds', label: '声帯', color: 0xfff0f0, opacity: 1, on: true },
  { id: 'muscle', label: '筋肉', color: 0xb8433f, opacity: 0.35, on: false },
  { id: 'ligament', label: '靭帯・膜', color: 0xd9c27a, opacity: 0.8, on: false },
];

/** "muscle|Genioglossus muscle.r" → { group, base: 'Genioglossus muscle', side: '右' } */
export function parseName(node: string): { group: Group; base: string; side: string } {
  const [g, raw] = node.split('|');
  let base = raw ?? node;
  let side = '';
  const m = base.match(/^(.*)\.(l|r)$/);
  if (m) {
    base = m[1];
    side = m[2] === 'r' ? '右' : '左';
  }
  // 舌は動きがよく見えるように、のどの壁とは別の色にする
  return { group: base === 'Tongue' ? 'tongue' : (g as Group), base, side };
}

export function jaName(node: string): { ja: string; en: string } {
  const { base, side } = parseName(node);
  const ja = JA[base] ?? base;
  return { ja: side ? `${side}の${ja}` : ja, en: base };
}
