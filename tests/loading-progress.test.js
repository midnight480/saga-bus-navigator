/**
 * 読み込み進捗の表示と、読み込み処理の計算量に関するテスト
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import '../js/data-loader.js';

const LoadingScreenController = require('../js/loading-screen-controller.js');
const DirectionDetector = require('../js/direction-detector.js');

describe('進捗バー', () => {
  let controller;
  const bar = () => document.querySelector('.loading-progress').getAttribute('aria-valuenow');

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="loading-screen">
        <p class="loading-message"></p><span class="loading-percent"></span>
        <div class="loading-progress"><div class="loading-progress-fill"></div></div>
      </div>`;
    controller = new LoadingScreenController();
    controller.show();
  });

  it('割合を数値とARIA属性に反映する', () => {
    controller.updateProgress('読み取り中', 42.4);
    expect(bar()).toBe('42');
    expect(document.querySelector('.loading-percent').textContent).toBe('42%');
  });

  it('バーは実際の進捗より少し先まで伸び、100%を超えない', () => {
    const scale = () => Number(document.querySelector('.loading-progress-fill').style.transform.match(/[\d.]+/)[0]);
    expect(scale()).toBe(0);
    controller.updateProgress('a', 50);
    expect(scale()).toBeCloseTo(0.54);
    controller.updateProgress('b', 100);
    expect(scale()).toBe(1);
  });

  it('後戻りせず、割合を省略した場合は文言だけを変える', () => {
    controller.updateProgress('a', 50);
    controller.updateProgress('b', 10);
    controller.updateProgress('c');
    expect(bar()).toBe('50');
    expect(document.querySelector('.loading-message').textContent).toBe('c');
  });

  it('再試行で0%に戻る', () => {
    controller.updateProgress('a', 50);
    controller.show();
    expect(bar()).toBe('0');
  });
});

describe('データ読み込み', () => {
  it('分割パースの結果は一括パースと一致する', async () => {
    const text = 'id,name\n' + Array.from({ length: 45000 }, (_, i) => `${i},"駅,${i}"`).join('\n');
    const ratios = [];
    const rows = await window.GTFSParser.parseInChunks(text, ratio => ratios.push(ratio));
    expect(rows).toEqual(window.GTFSParser.parse(text));
    expect(ratios).toHaveLength(3);
    expect(ratios.at(-1)).toBe(1);
  });

  it('ダウンロードの進捗を通知し、本文を欠けなく返す', async () => {
    const loader = new window.DataLoader();
    loader.onProgress = vi.fn();
    const chunks = [new Uint8Array([1, 2]), new Uint8Array([3, 4])];
    const buffer = await loader.readWithProgress({
      headers: new Headers({ 'Content-Length': '4' }),
      body: { getReader: () => ({ read: async () => ({ done: !chunks.length, value: chunks.shift() }) }) }
    });
    expect([...new Uint8Array(buffer)]).toEqual([1, 2, 3, 4]);
    expect(loader.onProgress.mock.calls.map(call => call[1])).toEqual([20, 35]);
  });

  it('方向判定は停車時刻ごとではなく便ごとに1回だけ行う', () => {
    const detect = vi.spyOn(DirectionDetector, 'detectDirection');
    window.DirectionDetector = DirectionDetector;
    const trips = [
      { trip_id: 't1', route_id: 'r', service_id: 's', trip_headsign: 'A' },
      { trip_id: 't2', route_id: 'r', service_id: 's', trip_headsign: 'B' }
    ];
    const stopTimes = trips.flatMap(trip => Array.from({ length: 50 }, (_, i) => (
      { trip_id: trip.trip_id, stop_id: 'x', stop_sequence: String(i), arrival_time: '08:00:00' }
    )));
    const rows = window.DataTransformer.transformTimetable(stopTimes, trips, [{ route_id: 'r', agency_id: 'a' }], [], [], []);
    expect(detect).toHaveBeenCalledTimes(2);
    expect(rows[0].direction).toBe('0');
    expect(rows[99].direction).toBe('1');
  });
});

describe('ダウンロードと並行した展開', () => {
  const read = async (options, names, chunkSize = 7) => {
    const JSZip = require('jszip');
    const zip = new JSZip();
    zip.file('skip.txt', 'x'.repeat(500));
    zip.file('a.txt', '\ufeff"id","name"\r\n"1","佐賀,駅"\r\n"2","県庁前"\r\n');
    zip.file('b.txt', 'id\n3');
    zip.file('later.txt', 'y'.repeat(500));
    const bytes = await zip.generateAsync({ type: 'uint8array', ...options });
    let position = 0;
    const body = {
      getReader: () => ({
        read: async () => {
          const value = bytes.subarray(position, position + chunkSize);
          position += value.length;
          return { done: value.length === 0, value };
        }
      })
    };
    const reader = new window.GTFSStreamReader(body);
    return { files: await reader.read(names), consumed: reader.consumed, total: bytes.length };
  };

  it.each(['DEFLATE', 'STORE'])('細切れに届いても正しく読み、必要な分がそろえば返す (%s)', async compression => {
    const { files, consumed, total } = await read({ compression }, ['a.txt', 'b.txt']);
    expect(files.get('a.txt')).toEqual([{ id: '1', name: '佐賀,駅' }, { id: '2', name: '県庁前' }]);
    expect(files.get('b.txt')).toEqual([{ id: '3' }]);
    expect(consumed).toBeLessThan(total);
  });

  it('存在しないファイルは結果に含めない', async () => {
    const { files } = await read({}, ['a.txt', 'none.txt']);
    expect([...files.keys()]).toEqual(['a.txt']);
  });

  it('先頭から順に読めないZIPはエラーにし、読み込み側は通常の方法に切り替える', async () => {
    await expect(read({ streamFiles: true }, ['a.txt'])).rejects.toThrow('対応していない');

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: new Headers(),
      body: { getReader: () => ({ read: async () => ({ done: true }) }) }
    })));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await new window.DataLoader().loadGTFSWhileDownloading('x.zip')).toBeNull();
    vi.unstubAllGlobals();
  });
});
