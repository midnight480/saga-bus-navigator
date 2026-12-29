/**
 * お知らせ機能改善のパフォーマンステスト
 * Feature: alert-enhancement
 * Validates: Requirements 6.4 (URL解析処理を100ms以内に完了)
 * 
 * タスク7.1: パフォーマンステスト実装
 * - URL解析処理時間（100ms以内）の検証
 */
import { describe, it, expect } from 'vitest';

// url-parser.jsを読み込み
const fs = await import('fs');
const path = await import('path');
const urlParserCode = fs.readFileSync(
  path.join(process.cwd(), 'js/url-parser.js'),
  'utf-8'
);
eval(urlParserCode);

const URLParser = global.URLParser;

describe('お知らせ機能改善 - パフォーマンステスト', () => {
  describe('URL解析処理時間（要件6.4: 100ms以内）', () => {
    /**
     * 短いテキストのURL解析が100ms以内に完了する
     */
    it('短いテキスト（100文字以下）のURL解析が100ms以内に完了する', () => {
      const shortText = 'お知らせ: https://example.com/info をご確認ください。';
      
      const startTime = performance.now();
      const result = URLParser.parseURLs(shortText);
      const endTime = performance.now();
      
      const duration = endTime - startTime;
      
      expect(duration).toBeLessThan(100);
      expect(result).toContain('<a href="');
    });

    /**
     * 中程度のテキストのURL解析が100ms以内に完了する
     */
    it('中程度のテキスト（500文字程度）のURL解析が100ms以内に完了する', () => {
      // 500文字程度のテキストを生成
      const baseText = 'お知らせ内容です。詳細は https://example.com/detail をご確認ください。';
      const mediumText = baseText.repeat(10);
      
      const startTime = performance.now();
      const result = URLParser.parseURLs(mediumText);
      const endTime = performance.now();
      
      const duration = endTime - startTime;
      
      expect(duration).toBeLessThan(100);
      expect(result).toContain('<a href="');
    });

    /**
     * 長いテキストのURL解析が100ms以内に完了する
     */
    it('長いテキスト（1000文字以上）のURL解析が100ms以内に完了する', () => {
      // 1000文字以上のテキストを生成
      const baseText = 'お知らせ: https://example.com/page1 と https://example.com/page2 をご確認ください。';
      const longText = baseText.repeat(20);
      
      const startTime = performance.now();
      const result = URLParser.parseURLs(longText);
      const endTime = performance.now();
      
      const duration = endTime - startTime;
      
      expect(duration).toBeLessThan(100);
      expect(result).toContain('<a href="');
    });

    /**
     * 複数URLを含むテキストの解析が100ms以内に完了する
     */
    it('複数URL（10個）を含むテキストの解析が100ms以内に完了する', () => {
      // 10個のURLを含むテキストを生成
      const urls = [];
      for (let i = 0; i < 10; i++) {
        urls.push(`https://example.com/page${i}`);
      }
      const multiUrlText = urls.join(' テキスト ');
      
      const startTime = performance.now();
      const result = URLParser.parseURLs(multiUrlText);
      const endTime = performance.now();
      
      const duration = endTime - startTime;
      
      expect(duration).toBeLessThan(100);
      
      // 全てのURLがハイパーリンク化されていることを確認
      const anchorCount = (result.match(/<a href="/g) || []).length;
      expect(anchorCount).toBe(10);
    });

    /**
     * URLを含まないテキストの解析が100ms以内に完了する
     */
    it('URLを含まないテキストの解析が100ms以内に完了する', () => {
      const noUrlText = 'これはURLを含まないお知らせテキストです。'.repeat(50);
      
      const startTime = performance.now();
      const result = URLParser.parseURLs(noUrlText);
      const endTime = performance.now();
      
      const duration = endTime - startTime;
      
      expect(duration).toBeLessThan(100);
      expect(result).not.toContain('<a href="');
    });

    /**
     * 空文字列の解析が100ms以内に完了する
     */
    it('空文字列の解析が100ms以内に完了する', () => {
      const startTime = performance.now();
      const result = URLParser.parseURLs('');
      const endTime = performance.now();
      
      const duration = endTime - startTime;
      
      expect(duration).toBeLessThan(100);
      expect(result).toBe('');
    });

    /**
     * 連続実行時のパフォーマンス（100回実行）
     */
    it('連続100回実行の平均処理時間が100ms以内', () => {
      const testText = 'お知らせ: https://example.com/info をご確認ください。詳細は https://example.com/detail にあります。';
      const iterations = 100;
      
      const startTime = performance.now();
      for (let i = 0; i < iterations; i++) {
        URLParser.parseURLs(testText);
      }
      const endTime = performance.now();
      
      const totalDuration = endTime - startTime;
      const averageDuration = totalDuration / iterations;
      
      expect(averageDuration).toBeLessThan(100);
    });
  });
});
