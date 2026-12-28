/**
 * ServiceCalendar - 指定した日に実際に運行するサービス（ダイヤ）を調べる
 * calendar.txt（曜日）に、calendar_dates.txt（祝日・年末年始・特別ダイヤの日付指定）を反映する。
 */
class ServiceCalendar {
  constructor(calendar, calendarDates) {
    this.calendar = calendar;
    this.exceptionsByDate = new Map();
    calendarDates.forEach(row => {
      if (!this.exceptionsByDate.has(row.date)) this.exceptionsByDate.set(row.date, []);
      this.exceptionsByDate.get(row.date).push(row);
    });
  }

  /**
   * @param {Date} date
   * @returns {Set<string>|null} 運行するservice_id。データの有効期間外などで1つもない場合はnull
   */
  activeServices(date) {
    const pad = value => String(value).padStart(2, '0');
    const key = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][date.getDay()];
    const active = new Set(this.calendar
      .filter(row => row[day] === '1' && row.start_date <= key && key <= row.end_date)
      .map(row => row.service_id));
    (this.exceptionsByDate.get(key) || []).forEach(({ service_id: id, exception_type: type }) => {
      if (type === '1') active.add(id);
      else if (type === '2') active.delete(id);
    });
    return active.size > 0 ? active : null;
  }

  /** 読み込めない場合はnullを返す（従来どおり曜日区分だけで検索する） */
  static async load(dataLoader) {
    try {
      return new ServiceCalendar(dataLoader.calendar, await ServiceCalendar.loadDates(dataLoader));
    } catch (error) {
      console.warn('[ServiceCalendar] 運行日の例外を読み込めませんでした。曜日区分だけで検索します:', error);
      return null;
    }
  }

  static async loadDates(dataLoader) {
    try {
      const response = await fetch('data/processed/calendar_dates.json');
      if (response.ok) return await response.json();
    } catch (error) {
      // 前処理済みデータがない環境では、下でZIPから読み込む
    }
    const zip = await dataLoader.loadGTFSZip(await dataLoader.findGTFSZipFile());
    return GTFSParser.parse(await dataLoader.extractGTFSFile(zip, 'calendar_dates.txt'));
  }
}

if (typeof window !== 'undefined') window.ServiceCalendar = ServiceCalendar;
if (typeof module !== 'undefined' && module.exports) module.exports = ServiceCalendar;
