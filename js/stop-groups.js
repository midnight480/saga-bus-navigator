/**
 * StopGroups - のりば単位の停留所を、停留所名（親停留所）単位にまとめる
 *
 * GTFSでは「佐賀駅バスセンター 1番のりば」「佐賀県庁前(2)」のように、のりばごとに
 * 別の停留所として登録されている。利用者はのりばを知らないことが多いため、
 * 検索では親停留所の名前でまとめて扱えるようにする。
 */
class StopGroups {
  /**
   * @param {Array<Object>} gtfsStops - stops.txtの行（location_type, parent_stationを含む）
   */
  constructor(gtfsStops = []) {
    // グループ名 -> のりば名のSet
    this.members = new Map();
    // のりば名 -> グループ名
    this.groupByStopName = new Map();

    const parentNames = new Map();
    gtfsStops.forEach(stop => {
      if (stop.location_type === '1') parentNames.set(stop.stop_id, stop.stop_name);
    });

    gtfsStops.forEach(stop => {
      if (stop.location_type === '1') return;
      const group = parentNames.get(stop.parent_station) || stop.stop_name;
      if (!this.members.has(group)) this.members.set(group, new Set());
      this.members.get(group).add(stop.stop_name);
      if (!this.groupByStopName.has(stop.stop_name)) {
        this.groupByStopName.set(stop.stop_name, group);
      }
    });
  }

  /** グループ名の一覧 */
  getNames() {
    return Array.from(this.members.keys());
  }

  /** グループ名として存在するか */
  has(name) {
    return this.members.has(name);
  }

  /** のりば名（またはグループ名）からグループ名を返す。不明な場合はそのまま返す */
  toGroup(name) {
    if (this.members.has(name)) return name;
    return this.groupByStopName.get(name) || name;
  }

  /** グループ名を、含まれるのりば名のSetに展開する。グループでなければその名前のみ */
  expand(name) {
    return this.members.get(name) || new Set([name]);
  }

  /**
   * 部分一致でグループを検索する（完全一致 > 前方一致 > 部分一致の順）
   */
  search(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const rank = name => {
      const n = name.toLowerCase();
      if (n === q) return 0;
      if (n.startsWith(q)) return 1;
      return n.includes(q) ? 2 : 3;
    };
    return this.getNames()
      .map((name, index) => ({ name, index, rank: rank(name) }))
      .filter(item => item.rank < 3)
      .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.index - b.index)
      .map(item => item.name);
  }
}

if (typeof window !== 'undefined') window.StopGroups = StopGroups;
if (typeof module !== 'undefined' && module.exports) module.exports = StopGroups;
