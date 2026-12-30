/**
 * 行き先（trip_headsign）と事業者名を英語にする
 * 行き先は「番号　地名・地名（経由地・経由地 経由）」の形なので、地名ごとに訳して組み立てる。
 * 地名の読みはGTFSのtranslations.txt（ja-Hrkt、en）に合わせている。
 */
const HeadsignTranslator = (() => {
  const OPERATORS = {
    '佐賀市交通局': 'Saga City Transportation Bureau',
    '昭和自動車株式会社': 'Showa Bus',
    '祐徳自動車株式会社': 'Yutoku Bus',
    '佐賀市': 'Saga City',
    '佐賀県嬉野市': 'Ureshino City'
  };

  // 決まった形に当てはまらない行き先
  const WHOLE = {
    // 元のデータが途中で切れている
    '1　佐賀駅バスセンター　※土曜日・祝日等の閉館日は、自動車試験場前発になります（憩いの広場・尼寺 経':
      "1 Saga Station Bus Center (via Ikoi no Hiroba, Niiji) – starts at the Driver's License Test Center on Saturdays, holidays and other closed days",
    '1　準急・佐賀駅バスセンター　【国内線到着ロビー前から発車】　※羽田便接続バス':
      '1 Semi-Express, Saga Station Bus Center – departs from the domestic arrivals lobby, connects with Haneda flights',
    '1　直行・佐賀駅バスセンター　【国際線到着ロビー前から発車】　※ソウル便接続バス':
      '1 Direct, Saga Station Bus Center – departs from the international arrivals lobby, connects with Seoul flights',
    '1　直行・佐賀駅バスセンター　【国際線到着ロビー前から発車】　※台北便接続バス':
      '1 Direct, Saga Station Bus Center – departs from the international arrivals lobby, connects with Taipei flights',
    '7　直行・佐賀空港（国際線）　※ソウル便接続バス':
      '7 Direct, Saga Airport (International) – connects with Seoul flights',
    '7　直行・佐賀空港（国際線）　※台北便接続バス':
      '7 Direct, Saga Airport (International) – connects with Taipei flights',
    '芥屋購買店(大門公園入口）（二見ヶ浦・野北 経由）':
      'Keya Kobaiten (Daimon Park Entrance) (via Futamigaura, Nogita)'
  };

  // 便の種類。【】の中と、行き先の先頭に付くもの
  const LABELS = {
    '準急': 'Semi-Express',
    '直行': 'Direct',
    '自動運転': 'Autonomous',
    'いと・しま号': 'Ito-Shima-go',
    'いまり号': 'Imari-go',
    'からつ号': 'Karatsu-go',
    'ウエストコーストライナー': 'West Coast Liner'
  };

  const PLACES = {
    'あごら': 'Agora',
    'うえむら病院前': 'Uemura Hospital',
    'くぼた特産物直売所': 'Kubota Special Product Sales Office',
    'ざうお本店前': 'Zauo Honten Mae',
    'どん３の森': 'Dondondon no Mori',
    'ひらまつ病院': 'Hiramatsu Hospital',
    'ほほえみ館': 'Hohoemikan',
    'まいづる999': 'Maizuru 999',
    'ゆめタウン': 'Youme Town',
    'ゆめタウン佐賀': 'Youme Town Saga',
    'ゆめタウン武雄': 'Youme Town Takeo',
    'イオン': 'AEON',
    'イオン佐賀大和': 'AEON Saga Yamato',
    'イオン糸島店': 'AEON Itoshima',
    'エスプラッツ': 'S-Platz',
    'エネP': 'Genkai Energy Park',
    'クレオパーク鍋島': 'Creo Park Nabeshima',
    'サンライズパーク': 'SAGA Sunrise Park',
    'シーサイド': 'Seaside',
    'シーサイド前': 'Seaside Mae',
    'バスセンター': 'Bus Center',
    'ブルースタジアム': 'Blue Stadium',
    'モラージュ佐賀': 'Mallage Saga',
    'ユニバーサルスタジオジャパン': 'Universal Studios Japan',
    'ユースポ入口': 'Yuspo Entrance',
    '一蘭の森': 'Ichiran no Mori',
    '七ツ釜': 'Nanatsugama',
    '七ツ釜入口': 'Nanatsugama Entrance',
    '七山市民センター前': 'Nanayama Civic Center',
    '三瀬保健センター': 'Mitsuse Health Center',
    '三瀬支所': 'Mitsuse Branch Office',
    '三重津海軍所': 'Mietsu Naval Dock',
    '三間坂駅前': 'Mimasaka Station',
    '上七ツ川内': 'Kami Nanatsugawachi',
    '上小田': 'Kamioda',
    '下和泉': 'Shimoizumi',
    '下西山': 'Shimonishiyama',
    '中の小路': 'Nakanokoji',
    '中央大通り': 'Chuo-odori',
    '中央病院': 'Chuo Hospital',
    '中川': 'Nakagawa',
    '中折': 'Nakaore',
    '中極': 'Chugoku',
    '中浦': 'Nakaura',
    '丸田池公園前': 'Marutaike Park',
    '久保山': 'Kuboyama',
    '久保泉工業団地': 'Kuboizumi Industrial Park',
    '久保田支所': 'Kubota Branch Office',
    '久里': 'Kuri',
    '九大イーストゾーン': 'Kyudai East Zone',
    '九大センターゾーン入口': 'Kyudai Center Zone Entrance',
    '九大伊都協奏館': 'Kyudai Ito Kyosokan',
    '九大学研都市駅': 'Kyudai-Gakkentoshi Station',
    '九大東ゲート': 'Kyudai East Gate',
    '九大総合G': 'Kyudai Sogo Ground',
    '九大総合グラウンド': 'Kyudai Sogo Ground',
    '九大農学部': 'Kyudai Faculty of Agriculture',
    '二俣': 'Futamata',
    '二見ヶ浦': 'Futamigaura',
    '井原山入口': 'Iwarayama Entrance',
    '今宿': 'Imashuku',
    '今宿町': 'Imashukumachi',
    '今宿駅前': 'Imajuku Station',
    '今津運動公園前': 'Imazu Sports Park',
    '仏青寮前': 'Bussei Dormitory',
    '伊万里営業所': 'Imari Bus Office',
    '伊万里駅前': 'Imari Station',
    '伊賀屋': 'Igaya',
    '伊都営業所': 'Ito Bus Office',
    '伊都国歴史博物館': 'Itokoku History Museum',
    '伏龍団地': 'Fukuryu Danchi',
    '佐嘉神社前': 'Saga Shrine',
    '佐賀中部病院': 'Saga Central Hospital',
    '佐賀中部病院前': 'Saga Central Hospital',
    '佐賀中部病院西': 'Saga Central Hospital West',
    '佐賀北警察署': 'Saga Kita Police Station',
    '佐賀北警察署前': 'Saga Kita Police Station',
    '佐賀営業所': 'Saga Bus Office',
    '佐賀城下ひなまつり周遊バス': 'Saga Castle Town Hinamatsuri Loop Bus',
    '佐賀城跡': 'Saga Castle Ruins',
    '佐賀大学': 'Saga University',
    '佐賀大学前': 'Saga University',
    '佐賀大学病院': 'Saga University Hospital',
    '佐賀女子短大': "Saga Women's Junior College",
    '佐賀工業': 'Saga Technical High School',
    '佐賀東高校': 'Saga Higashi High School',
    '佐賀清和学園前': 'Saga Seiwa Gakuen',
    '佐賀県庁前': 'Saga Prefectural Office',
    '佐賀空港': 'Saga Airport',
    '佐賀記念病院': 'Saga Memorial Hospital',
    '佐賀駅BC': 'Saga Station Bus Center',
    '佐賀駅バスセンター': 'Saga Station Bus Center',
    '佐賀駅北口': 'Saga Station North Exit',
    '値賀': 'Chika',
    '健康運動センター': 'Health & Sports Center',
    '元小路': 'Motokoji',
    '元岡': 'Motooka',
    '入野': 'Irino',
    '公立佐賀中央病院': 'Saga Chuo Public Hospital',
    '兵庫': 'Hyogo',
    '切木': 'Kirigo',
    '初': 'Hatsu',
    '前原': 'Maebaru',
    '前原コミュニティセンター': 'Maebaru Community Center',
    '前原中学校前': 'Maebaru Junior High School',
    '前原駅北口': 'Maebaru Station North Exit',
    '前原駅南口': 'Maebaru Station South Exit',
    '加布里': 'Kafuri',
    '加部島杉村': 'Kabeshima Sugimura',
    '北山湖': 'Kitayama Lake',
    '北川副小学校': 'Kitakawasoe Elementary School',
    '北方大崎': 'Kitagata Osaki',
    '北陵高校前': 'Hokuryo High School',
    '北高前': 'Saga Kita High School',
    '医大正門': 'Medical School Main Gate',
    '医学部入口': 'Faculty of Medicine Entrance',
    '医学部西': 'Faculty of Medicine West',
    '医療センター': 'Medical Center Koseikan',
    '医療センター好生館': 'Medical Center Koseikan',
    '千々賀': 'Chichika',
    '半導体センター': 'Semiconductor Center',
    '協奏館': 'Kyosokan',
    '南風台入口': 'Minakazedai Entrance',
    '南高下': 'Minamitakashita',
    '博多駅': 'Hakata Station',
    '博物館': 'Museum',
    '博物館前': 'Museum',
    '卸センター': 'Oroshi Center',
    '古湯温泉': 'Furuyu Onsen',
    '吉田': 'Yoshida',
    '名護屋城': 'Nagoya Castle',
    '名護屋城博物館': 'Nagoya Castle Museum',
    '名護屋浜': 'Nagoyahama',
    '呉服元町': 'Gofukumotomachi',
    '周船寺': 'Susenji',
    '周船寺小学校前': 'Susenji Elementary School',
    '周船寺駅': 'Susenji Station',
    '呼子': 'Yobuko',
    '呼子公民館': 'Yobuko Community Center',
    '呼子台場みなとプラザ': 'Yobuko Daiba Minato Plaza',
    '和崎': 'Wazaki',
    '唐人町': 'Tojinmachi',
    '唐津': 'Karatsu',
    '唐津FT': 'Karatsu Ferry Terminal',
    '唐津フェリーターミナル': 'Karatsu Ferry Terminal',
    '唐津城': 'Karatsu Castle',
    '唐津東中高前': 'Karatsu Higashi Junior & Senior High School',
    '唐津赤十字病院': 'Karatsu Red Cross Hospital',
    '唐津青翔高校前': 'Karatsu Seisho High School',
    '唐津駅': 'Karatsu Station',
    '商業校門前': 'Commercial High School Gate',
    '嘉瀬新町': 'Kaseshinmachi',
    '国内線': 'Domestic',
    '国際線': 'International',
    '城北団地': 'Johoku Danchi',
    '堀江通': 'Horie-dori',
    '塩田': 'Shiota',
    '多久': 'Taku',
    '多久駅北口': 'Taku Station North Exit',
    '夢咲コスモスタウン': 'Yumesaki Cosmos Town',
    '大崎': 'Osaki',
    '大手口': 'Oteguchi',
    '大津': 'Otsu',
    '大町駅前': 'Omachi Station',
    '大詫間': 'Odakuma',
    '大財町': 'Otakaramachi',
    '大野': 'Ono',
    '大阪': 'Osaka',
    '大隈重信記念館': 'Okuma Memorial Museum',
    '天神': 'Tenjin',
    '女子短大': "Women's Junior College",
    '好生館': 'Koseikan',
    '嬉野中学校前': 'Ureshino Junior High School',
    '嬉野温泉': 'Ureshino Onsen',
    '嬉野温泉バスセンター': 'Ureshino Onsen Bus Center',
    '嬉野温泉バスセンター前': 'Ureshino Onsen Bus Center Mae',
    '嬉野温泉駅': 'Ureshino-Onsen Station',
    '学園通': 'Gakuen-dori',
    '宇漬橋': 'Utsukebashi',
    '宝当桟橋': 'Hoto Pier',
    '富士大和温泉病院': 'Fuji Yamato Onsen Hospital',
    '富士小学校前': 'Fuji Elementary School',
    '小々森北': 'Kogomori Kita',
    '小切': 'Kogiri',
    '小加倉': 'Kogakura',
    '小城': 'Ogi',
    '小関橋': 'Ozekibashi',
    '尼寺': 'Niiji',
    '山中': 'Yamanaka',
    '山内': 'Yamauchi',
    '山内東小': 'Yamauchi Higashi Elementary School',
    '山本': 'Yamamoto',
    '岩野': 'Iwano',
    '岳': 'Take',
    '川久保': 'Kawakubo',
    '川副支所': 'Kawasoe Branch Office',
    '工業高校前': 'Technical High School',
    '市民病院きたはた': 'Municipal Hospital Kitahata',
    '師吉': 'Moroyoshi',
    '平松公民館': 'Hiramatsu Community Center',
    '平松循環線': 'Hiramatsu Loop Line',
    '平松老人センター': 'Hiramatsu Senior Center',
    '広島': 'Hiroshima',
    '広江': 'Hiroe',
    '広滝': 'Hirotaki',
    '御船ケ丘小': 'Mifunegaoka Elementary School',
    '御船ケ丘小学校前': 'Mifunegaoka Elementary School',
    '徳万': 'Tokuman',
    '徳永': 'Tokunaga',
    '徳須恵': 'Tokusue',
    '志摩中央公園前': 'Shima Central Park',
    '志登': 'Shito',
    '憩いの広場': 'Ikoi no Hiroba',
    '成章中学校西': 'Seisho Junior High School West',
    '打上': 'Uchiage',
    '新栄小前': 'Shinei Elementary School',
    '新栄小学校': 'Shinei Elementary School',
    '日出城': 'Hinodashiro',
    '早津江': 'Hayatsue',
    '早稲田佐賀中高前': 'Waseda Saga Junior & Senior High School',
    '旭ヶ丘一区': 'Asahigaoka 1-ku',
    '昭和橋': 'Showabashi',
    '曽根G': 'Sone Ground',
    '曽根グラウンド': 'Sone Ground',
    '有浦上': 'Ariurakami',
    '有田': 'Arita',
    '朝日町': 'Asahimachi',
    '本多久': 'Hontaku',
    '来迎寺': 'Raigoji',
    '東与賀': 'Higashiyoka',
    '東与賀支所': 'Higashiyoka Branch Office',
    '東佐賀': 'Higashisaga',
    '東千布': 'Higashichifu',
    '東風コミュニティセンター': 'Harukaze Community Center',
    '梅崎': 'Umezaki',
    '森林公園': 'Shinrin Park',
    '森林公園前': 'Shinrin Park',
    '横武': 'Yokotake',
    '横浜西': 'Yokohama Nishi',
    '橋津': 'Hashizu',
    '武雄市内循環線': 'Takeo City Loop Line',
    '武雄温泉駅': 'Takeo-Onsen Station',
    '武雄温泉駅前': 'Takeo-Onsen Station',
    '武雄観光周遊バス': 'Takeo Sightseeing Loop Bus',
    '武内': 'Takeuchi',
    '武内ルート': 'Takeuchi Route',
    '水素センター': 'Hydrogen Center',
    '江北小学校前': 'Kohoku Elementary School',
    '江北駅前': 'Kohoku Station',
    '泊': 'Tomari',
    '波呂': 'Haro',
    '波多江駅': 'Hatae Station',
    '波戸岬': 'Hadomisaki',
    '浜三ツ角': 'Hamamitsukado',
    '浜崎': 'Hamasaki',
    '浜崎駅北口': 'Hamasaki Station North Exit',
    '浜窪': 'Hamakubo',
    '清友病院': 'Seiyu Hospital',
    '清和学園前': 'Seiwa Gakuen',
    '湊': 'Minato',
    '湯の田': 'Yunota',
    '満越': 'Mitsukoshi',
    '熊の原': 'Kumanohara',
    '熊の川温泉': 'Kumanokawa Onsen',
    '片田江': 'Katatae',
    '牛の岳': 'Ushinotake',
    '牛津駅前': 'Ushizu Station',
    '犬井道': 'Inuido',
    '玄海エネルギーパーク': 'Genkai Energy Park',
    '産の宮': 'Sannomiya',
    '産の宮北': 'Sannomiya Kita',
    '産学連携': 'Sangaku Renkei',
    '産学連携交流センター': 'Sangaku Renkei Center',
    '産業団地': 'Industrial Park',
    '用尺南': 'Yojaku Minami',
    '白木': 'Shiraki',
    '白石': 'Shiroishi',
    '白糸': 'Shiraito',
    '百人町': 'Hyakuninmachi',
    '相知': 'Ochi',
    '相賀': 'Oka',
    '県庁前': 'Prefectural Office',
    '祐徳神社前': 'Yutoku Inari Shrine',
    '神埼駅前': 'Kanzaki Station',
    '神野公園': 'Kono Park',
    '福岡空港': 'Fukuoka Airport',
    '竹崎港': 'Takezaki Port',
    '竹木場': 'Takekoba',
    '筑前深江駅前': 'Chikuzen-Fukae Station',
    '篠原': 'Shinowara',
    '糸岐本町': 'Itoki Honmachi',
    '糸島市役所': 'Itoshima City Hall',
    '糸島市役所前': 'Itoshima City Hall',
    '糸島高校前駅北口': 'Itoshima-Kokomae Station North Exit',
    '糸島高校前駅南口': 'Itoshima-Kokomae Station South Exit',
    '紡績通': 'Boseki-dori',
    '紡績通り': 'Boseki-dori',
    '美咲が丘': 'Misakigaoka',
    '羽白越': 'Hajirogoe',
    '肥前大浦駅前': 'Hizen-Oura Station',
    '肥前鹿島駅前': 'Hizen-Kashima Station',
    '自動車試験場': "Driver's License Test Center",
    '船越': 'Funakoshi',
    '芥屋': 'Keya',
    '花祭': 'Hanamatsuri',
    '若木': 'Wakaki',
    '若楠': 'Wakakusu',
    '若楠小': 'Wakakusu Elementary School',
    '蓮池': 'Hasuike',
    '袋入口': 'Fukuro Entrance',
    '西の浦': 'Nishinoura',
    '西与賀': 'Nishiyoka',
    '西九大神園': 'Nishikyudai Kamizono',
    '西佐賀団地': 'Nishisaga Danchi',
    '西田代': 'Nishitashiro',
    '見借': 'Mirukashi',
    '観音下': 'Kannonshita',
    '諸富': 'Morodomi',
    '諸富支所前': 'Morodomi Branch Office',
    '諸富新村': 'Morodomi Shinmura',
    '護国神社前': 'Gokoku Shrine',
    '赤十字病院': 'Red Cross Hospital',
    '辰が橋': 'Tatsugabashi',
    '辻の堂': 'Tsujinodo',
    '運転免許センター': "Driver's License Center",
    '道崎': 'Michisaki',
    '道目木': 'Domeki',
    '野元': 'Nomoto',
    '野北': 'Nogita',
    '金の手': 'Kanenote',
    '金立': 'Kinryu',
    '金立公民館': 'Kinryu Community Center',
    '金立憩いの広場': 'Kinryu Ikoi no Hiroba',
    '鍋島小学校前': 'Nabeshima Elementary School',
    '鍋島東団地': 'Nabeshima Higashi Danchi',
    '鍋島駅北': 'Nabeshima Station North',
    '鍋島駅南': 'Nabeshima Station South',
    '鏡山下': 'Kagamiyamashita',
    '長瀬町': 'Nagasemachi',
    '長野': 'Nagano',
    '関所跡': 'Sekishoato',
    '雷山の森': 'Raizan no Mori',
    '雷山入口': 'Raizan Entrance',
    '雷山観音前': 'Raizan Kannon',
    '電通通り': 'Dentsu-dori',
    '青翔高校': 'Seisho High School',
    '馬場': 'Baba',
    '高尾': 'Takao',
    '高木瀬公民館前': 'Takakise Community Center',
    '高木瀬西': 'Takakise Nishi',
    '高校': 'High School',
    '鹿島市内循環線': 'Kashima City Loop Line',
    '黒髪ルート': 'Kurokami Route',
    '龍谷学園': 'Ryukoku Gakuen',
    'SAGAサンライズパーク': 'SAGA Sunrise Park',
    'ＳＡＧＡサンライズパーク': 'SAGA Sunrise Park',
    // 区切りやかっこを含む名前
    '佐賀女子短大＆高校': "Saga Women's Junior College & High School",
    '大手口（唐津BC）': 'Oteguchi (Karatsu BC)',
    '唐津駅（乗合タクシー）': 'Karatsu Station (shared taxi)',
    '産学連携（学内通過）': 'Sangaku Renkei (through campus)'
  };

  const has = (table, key) => Object.prototype.hasOwnProperty.call(table, key);

  /** 地名を1つ訳す。表にない地名は日本語のまま返す */
  function place(name) {
    const text = name.trim();
    if (has(PLACES, text)) return PLACES[text];
    const area = text.replace(/\s*方面$/, '');
    return area !== text && has(PLACES, area) ? `${PLACES[area]} area` : text;
  }

  /** 「・」などで並んだ地名を訳す。かっこの中の「・」では区切らない */
  function places(text) {
    const names = [''];
    let depth = 0;
    for (const char of text) {
      if (char === '（') depth += 1;
      if (char === '）') depth -= 1;
      if (depth === 0 && /[・/、]/.test(char)) names.push('');
      else names[names.length - 1] += char;
    }
    return names.map(place).join(', ');
  }

  /** 末尾のかっこを、入れ子を数えて切り離す */
  function splitLastParen(text) {
    if (!text.endsWith('）')) return null;
    let depth = 0;
    for (let i = text.length - 1; i >= 0; i -= 1) {
      if (text[i] === '）') depth += 1;
      if (text[i] === '（') depth -= 1;
      if (depth === 0) return { before: text.slice(0, i).trim(), inside: text.slice(i + 1, -1).trim() };
    }
    return null;
  }

  function translate(headsign) {
    const source = (headsign || '').trim();
    if (!source) return headsign || '';
    if (has(WHOLE, source)) return WHOLE[source];

    let rest = source
      .replace(/\(/g, '（').replace(/\)/g, '）')
      .replace('佐賀女子短大・高校', '佐賀女子短大＆高校'); // 1つの停留所の名前
    const head = [];
    const number = rest.match(/^([0-9]+[A-Z]?(?:-[0-9]+)?)(快速)?　+/);
    if (number) {
      head.push(number[1]);
      if (number[2]) head.push('Rapid');
      rest = rest.slice(number[0].length);
    }
    const label = rest.match(/^【([^】]+)】/) || rest.match(/^([^　・（]+)[　・]/);
    if (label && has(LABELS, label[1])) {
      head.push(`[${LABELS[label[1]]}]`);
      rest = rest.slice(label[0].length).trim();
    }

    const tail = [];
    for (let paren = splitLastParen(rest); paren && !has(PLACES, rest); paren = splitLastParen(rest)) {
      // 「大手口（唐津BC）」のように、かっこまでが名前のときは切り離さない
      const last = rest.split('・').pop();
      if (has(PLACES, last)) break;
      const via = paren.inside.match(/^(.*?)\s*経由$/);
      tail.unshift(via ? `(via ${places(via[1])})` : `(${places(paren.inside)})`);
      rest = paren.before;
    }
    return [...head, places(rest), ...tail].join(' ');
  }

  const operator = name => (has(OPERATORS, name) ? OPERATORS[name] : name);

  return { translate, operator };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HeadsignTranslator;
}
if (typeof window !== 'undefined') {
  window.HeadsignTranslator = HeadsignTranslator;
}
