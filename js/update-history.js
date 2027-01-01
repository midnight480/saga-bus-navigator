/**
 * UPDATE_HISTORY - ヘルプの「更新履歴」に載せる内容
 *
 * 利用者に見える変更を公開したら、一番上に書き足す（同じ日の分は同じ日付にまとめる）。
 * 内部の改修、テスト、文書だけの変更は載せない。
 */
const UPDATE_HISTORY = [
  {
    date: '2027-01-01',
    items: [
      { ja: '運行を終えた便を追跡すると、まだ走っているように表示される不具合を直しました。', en: 'Fixed an issue where tracking a bus that had finished its trip showed it as still running.' }
    ]
  },
  {
    date: '2026-12-30',
    items: [
      { ja: 'バスの追跡で、乗車の10分前と、降車する停留所の1つ前で通知を受け取れるようにしました。', en: 'When tracking a bus, you can now get notifications 10 minutes before boarding and one stop before yours.' },
      { ja: '時刻表を2026年12月11日版に更新し、年末年始の特別ダイヤを反映しました。', en: 'Updated the timetable to the December 11, 2026 edition, including the New Year holiday schedules.' },
      { ja: '運行情報を最初に取得できなかったとき、そのことを表示しない不具合を直しました。', en: 'Fixed an issue where no message appeared when live bus information could not be loaded at first.' },
      { ja: 'ヘルプに「更新履歴」を追加しました。', en: 'Added What\'s New to Help.' },
      { ja: 'iPhoneとAndroidで、ホーム画面に追加する方法を案内するようにしました。', en: 'Added a guide to adding the app to the home screen on iPhone and Android.' },
      { ja: '停留所名の英語の誤りを直しました。', en: 'Corrected mistakes in the English stop names.' },
      { ja: '「追跡」などで、便の停留所が表示されないことがある不具合を直しました。', en: 'Fixed an issue where the stops of a trip sometimes did not appear, for example when tracking a bus.' },
      { ja: 'iPhoneのSafariで表示していた警告をなくしました。', en: 'Removed the warning shown in Safari on iPhone.' }
    ]
  },
  {
    date: '2026-12-29',
    items: [
      { ja: 'お気に入りをバックアップし、ほかの端末でも復元できるようにしました。', en: 'You can now back up your favorites and restore them on another device.' },
      { ja: '路線の停留所を順番に並べ、次のバスの時刻と走行中のバスの位置を示す「停留所の一覧」を追加しました。', en: 'Added a stop list that shows the stops of a route in order, with the next bus times and the buses now running.' },
      { ja: 'バスの追跡で、現在地と通過済みの停留所が分かるようにしました。', en: 'Bus tracking now shows where the bus is and which stops it has passed.' },
      { ja: '英語表示で日本語のままだった路線名、事業者名、行き先、お知らせを英語にしました。', en: 'Route names, operators, destinations, and service alerts that stayed in Japanese are now shown in English.' },
      { ja: 'バスの遅れが実際と大きく違って表示されることがある不具合を直しました。', en: 'Fixed an issue where bus delays were sometimes far from the actual delay.' },
      { ja: 'スマートフォンのブラウザで、ヘルプの閉じるボタンが隠れる不具合を直しました。', en: 'Fixed the close button in Help being hidden in mobile browsers.' }
    ]
  },
  {
    date: '2026-12-28',
    items: [
      { ja: '画面をメニューで分け、「路線図」「バス位置」「お気に入り」「ヘルプ」を追加しました。', en: 'Split the app into menus and added Route map, Live buses, Favorites, and Help.' },
      { ja: '検索画面のボタンを大きくし、停留所をひらがなや五十音順の一覧からも選べるようにしました。', en: 'Made the search buttons larger, and added stop selection by hiragana and from a list in Japanese syllabary order.' },
      { ja: '地図の現在地ボタンを見やすくしました。', en: 'Made the My location button on the map easier to find.' },
      { ja: '読み込みを速くし、進み具合を表示するようにしました。', en: 'Made loading faster and added a progress bar.' }
    ]
  },
  {
    date: '2026-12-01',
    items: [
      { ja: '時刻表を2026年11月14日版に更新しました。', en: 'Updated the timetable to the November 14, 2026 version.' },
      { ja: 'アプリのURLを bus.saga-city.link に変更しました。', en: 'Changed the app URL to bus.saga-city.link.' }
    ]
  },
  {
    date: '2026-11-01',
    items: [{ ja: '時刻表を2026年10月25日版に更新しました。', en: 'Updated the timetable to the October 25, 2026 version.' }]
  },
  {
    date: '2026-10-17',
    items: [{ ja: '時刻表を2026年10月1日版に更新しました。', en: 'Updated the timetable to the October 1, 2026 version.' }]
  },
  {
    date: '2026-05-25',
    items: [{ ja: '画面を暗い配色に切り替えられるようにしました。', en: 'Added a dark mode.' }]
  },
  {
    date: '2026-04-18',
    items: [{ ja: '時刻表を2026年4月4日の改正に合わせて更新しました。', en: 'Updated the timetable for the April 4, 2026 revision.' }]
  },
  {
    date: '2026-03-23',
    items: [{ ja: 'ページの読み込みを速くしました。', en: 'Made the page load faster.' }]
  }
];

if (typeof window !== 'undefined') {
  window.UPDATE_HISTORY = UPDATE_HISTORY;
}
