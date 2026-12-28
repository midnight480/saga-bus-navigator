import { describe, it, expect } from 'vitest';
import URLParser from '../js/url-parser.js';
import '../js/realtime-data-loader.js';

const render = text => {
  const div = document.createElement('div');
  div.appendChild(URLParser.parseURLsToNodes(text));
  return div;
};
const links = div => [...div.querySelectorAll('a')].map(a => [a.getAttribute('href'), a.textContent]);

describe('お知らせのリンク', () => {
  it('URLの直後に続く日本語や句読点をリンクに含めない', () => {
    const text = '詳細はhttps://example.com/a.htmlをご覧ください。(https://example.com/b)、https://example.com/c.';
    const div = render(text);
    expect(links(div).map(([href]) => href)).toEqual([
      'https://example.com/a.html', 'https://example.com/b', 'https://example.com/c'
    ]);
    expect(div.textContent).toBe(text);
  });

  it('HTMLの<a>をリンクとして表示する', () => {
    const div = render('運休します。<br><a href="https://example.com/?a=1&amp;b=2">お知らせはこちら</a>');
    expect(links(div)).toEqual([['https://example.com/?a=1&b=2', 'お知らせはこちら']]);
    expect(div.querySelector('a').rel).toBe('noopener noreferrer');
    expect(div.querySelectorAll('br')).toHaveLength(1);
    expect(div.textContent).toBe('運休します。お知らせはこちら');
  });

  it('危険なリンクやタグは文字だけを残す', () => {
    const div = render('<a href="javascript:alert(1)">A</a><img src=x onerror=alert(1)><script>alert(1)</script><b onclick="x()">B</b>');
    expect(div.innerHTML).toBe('AB');
  });

  it('タグではない「<」はそのまま表示する', () => {
    expect(render('遅延 < 10分').textContent).toBe('遅延 < 10分');
  });

  it('お知らせに付いているURLを取り込む', () => {
    const [alert] = new window.RealtimeDataLoader('/api').convertAlerts({
      entity: [{ id: '1', alert: {
        headerText: { translation: [{ text: '運休', language: 'ja' }] },
        url: { translation: [{ text: 'https://example.com/', language: 'ja' }] }
      } }]
    });
    expect(alert.url).toBe('https://example.com/');
  });
});
