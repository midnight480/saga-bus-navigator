/**
 * StopPicker - スマートフォン用の停留所えらび
 * 「のる」「おりる」を押すと入力欄を全画面に広げ、最近えらんだ停留所と五十音順の一覧を出す。
 * 文字入力の候補はUIControllerの処理をそのまま使う。パソコンでは何もしない。
 */
class StopPicker {
  constructor({ stopGroups }) {
    this.stopGroups = stopGroups;
    this.RECENT_KEY = 'recentStops';
    this.mobile = window.matchMedia('(max-width: 899px)');
    this.type = null;
    this.previous = null;
    this.listLanguage = null;

    const { h } = ViewUtils;
    this.title = h('strong', { id: 'stop-picker-title' });
    this.closeButton = h('button.picker-close', { onclick: () => this.cancel() }, '×');
    this.head = h('div.picker-head', {}, this.closeButton, this.title);
    this.recent = h('div', {});
    this.all = h('div', {});
    this.index = h('div.picker-index', {});
    this.list = h('div.picker-list', {}, this.recent, this.all);
    this.body = h('div.picker-body', {}, this.list, this.index);

    this.fields = {};
    ['departure', 'arrival'].forEach(type => {
      const input = document.getElementById(`${type}-stop`);
      const group = input.closest('.form-group');
      this.fields[type] = { input, group };
      // 最初のタップでは一覧を見せる。キーボードは、開いた後に入力欄を押したときに出す
      input.addEventListener('mousedown', event => {
        if (!this.mobile.matches || this.type) return;
        event.preventDefault();
        this.open(type);
      });
      input.addEventListener('focus', () => {
        if (this.mobile.matches && this.type !== type) this.open(type);
        input.select();
      });
      input.addEventListener('input', () => this.renderQuery());
      input.addEventListener('keydown', event => {
        if (event.key === 'Escape' && this.type) this.cancel();
      });
      document.getElementById(`map-select-${type}`).addEventListener('click', () => this.close());
    });

    window.addEventListener('searchStopsChanged', () => {
      if (this.type && this.selected(this.type)) this.close();
    });
    window.addEventListener('languageChanged', () => this.close());
    window.addEventListener('hashchange', () => this.close());
    this.mobile.addEventListener('change', () => this.close());
  }

  selected(type) {
    const ui = window.uiController;
    return type === 'departure' ? ui.selectedDepartureStop : ui.selectedArrivalStop;
  }

  open(type) {
    this.close();
    const { t } = ViewUtils;
    const { group } = this.fields[type];
    this.type = type;
    this.previous = this.selected(type);
    this.title.textContent = t(`picker.title_${type}`);
    this.closeButton.setAttribute('aria-label', t('picker.close'));
    group.prepend(this.head);
    group.append(this.body);
    group.classList.add('is-picking');
    group.setAttribute('role', 'dialog');
    group.setAttribute('aria-modal', 'true');
    group.setAttribute('aria-labelledby', 'stop-picker-title');
    document.body.classList.add('is-locked');
    this.renderQuery();
    this.renderRecent();
    this.renderAll();
    this.list.scrollTop = 0;
  }

  close() {
    if (!this.type) return;
    const { group, input } = this.fields[this.type];
    this.type = null;
    group.classList.remove('is-picking', 'has-query');
    ['role', 'aria-modal', 'aria-labelledby'].forEach(name => group.removeAttribute(name));
    this.head.remove();
    this.body.remove();
    document.body.classList.remove('is-locked');
    input.blur();
  }

  /** えらばずに閉じたときは、開く前の停留所に戻す */
  cancel() {
    const { type, previous } = this;
    this.close();
    if (previous && this.selected(type) !== previous) window.uiController.selectBusStop(previous, type);
    else if (previous) this.fields[type].input.value = ViewUtils.stopName(previous);
  }

  /** 入力中は一覧を隠して候補だけを見せる */
  renderQuery() {
    if (!this.type) return;
    const { group, input } = this.fields[this.type];
    const value = input.value.trim();
    const current = this.selected(this.type);
    group.classList.toggle('has-query', value !== '' && !(current && value === ViewUtils.stopName(current)));
  }

  row(name) {
    const { h, stopName } = ViewUtils;
    const reading = this.isJapanese() ? this.stopGroups.getReading(name) : '';
    return h('button.picker-row', { onclick: () => window.uiController.selectBusStop(name, this.type) },
      reading && h('small', {}, reading), h('span', {}, stopName(name)));
  }

  isJapanese() {
    const manager = window.uiController && window.uiController.translationManager;
    return !manager || manager.getLanguage() === 'ja';
  }

  getRecent() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.RECENT_KEY));
      return Array.isArray(saved) ? saved.filter(name => this.stopGroups.has(name)) : [];
    } catch (error) {
      return [];
    }
  }

  /** 検索に使った停留所を、新しい順に8件まで覚える */
  remember(...names) {
    const recent = [...new Set([...names, ...this.getRecent()])].filter(name => this.stopGroups.has(name)).slice(0, 8);
    try {
      localStorage.setItem(this.RECENT_KEY, JSON.stringify(recent));
    } catch (error) {
      // 保存できなくても検索には影響しない
    }
  }

  renderRecent() {
    const { h, t } = ViewUtils;
    const recent = this.getRecent();
    this.recent.replaceChildren(...(recent.length === 0 ? [] : [
      h('h3', {}, t('picker.recent')), ...recent.map(name => this.row(name))
    ]));
  }

  /** 全停留所の一覧。件数が多いので、言語か読みがなが変わったときだけ作り直す */
  renderAll() {
    const { h, t } = ViewUtils;
    const key = `${this.isJapanese()}:${this.stopGroups.hasReadings()}`;
    if (this.listLanguage === key) return;
    this.listLanguage = key;
    const sections = StopPicker.sections(this.stopGroups.getNames(), name =>
      this.isJapanese() ? this.stopGroups.getReading(name) : ViewUtils.stopName(name));
    this.all.replaceChildren();
    this.index.replaceChildren();
    sections.forEach(({ label, names }) => {
      const heading = h('h3', {}, label || t('picker.others'));
      this.all.append(h('section', {}, heading, ...names.map(name => this.row(name))));
      if (label) {
        this.index.append(h('button', {
          'aria-label': t('picker.jump', { name: label }),
          onclick: () => heading.scrollIntoView({ block: 'start' })
        }, label));
      }
    });
  }

  /** 読みの先頭で、あ・か・さ…（英語はA・B・C…）に分ける。読みがない停留所は最後にまとめる */
  static sections(names, readingOf) {
    const groups = new Map();
    names.map(name => ({ name, reading: readingOf(name) || '' }))
      .sort((a, b) => a.reading.localeCompare(b.reading, 'ja') || a.name.localeCompare(b.name, 'ja'))
      .forEach(({ name, reading }) => {
        const label = StopPicker.labelOf(reading);
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(name);
      });
    return Array.from(groups, ([label, list]) => ({ label, names: list }))
      .sort((a, b) => (a.label === '') - (b.label === '') || a.label.localeCompare(b.label, 'ja'));
  }

  static labelOf(reading) {
    // 濁点・半濁点を外してから行を調べる（が→か）
    const first = reading.normalize('NFKD').charAt(0);
    if (/[a-z]/i.test(first)) return first.toUpperCase();
    const code = first.charCodeAt(0);
    const hiragana = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : first;
    const rows = ['あぁいぃうぅえぇおぉ', 'かきくけこ', 'さしすせそ', 'たちつってと', 'なにぬねの',
      'はひふへほ', 'まみむめも', 'やゃゆゅよょ', 'らりるれろ', 'わをん'];
    const row = hiragana && rows.find(chars => chars.includes(hiragana));
    return row ? row[0] : '';
  }
}

if (typeof window !== 'undefined') window.StopPicker = StopPicker;
if (typeof module !== 'undefined' && module.exports) module.exports = StopPicker;
