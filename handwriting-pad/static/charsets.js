// 学習用の文字セット(iPad と PC の両方で使う)
window.CHARSETS = {
  // 書き癖を学ぶための最小セット。これだけで、ほかの文字も推定して書けます
  minimal: { label: '最小セット(おすすめ)', chars: '永東書力心あのるさアンツ257agR' },
  hiragana: { label: 'ひらがな', chars: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉっゃゅょー' },
  katakana: { label: 'カタカナ', chars: 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポァィゥェォッャュョヴ' },
  digits: { label: '数字', chars: '0123456789' },
  lower: { label: '英小文字', chars: 'abcdefghijklmnopqrstuvwxyz' },
  upper: { label: '英大文字', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  symbols: { label: '記号', chars: '、。・「」！？（）.,!?-:;/%+=@#' },
  kanji: { label: 'よく使う漢字', chars: '日月火水木金土年時分今週先後前上下左右中大小人名私何行来見言話書読思出入会社学校本円万千百一二三四五六七八九十天気雨電車駅家国語文字手紙朝昼夜午東西南北' },
};
