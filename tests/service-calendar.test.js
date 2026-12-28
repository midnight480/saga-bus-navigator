import { describe, it, expect } from 'vitest';
import ServiceCalendar from '../js/service-calendar.js';

const days = { monday: '0', tuesday: '0', wednesday: '0', thursday: '0', friday: '0', saturday: '0', sunday: '0' };
const calendar = [
  { ...days, service_id: '平日', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', start_date: '20261001', end_date: '20270930' },
  { ...days, service_id: '日祝', sunday: '1', start_date: '20261001', end_date: '20270930' }
];
const dates = [
  { service_id: '平日', date: '20270101', exception_type: '2' },
  { service_id: '年末年始', date: '20270101', exception_type: '1' }
];

describe('ServiceCalendar', () => {
  const service = new ServiceCalendar(calendar, dates);

  it('曜日に合うサービスだけを返し、特別ダイヤは含めない', () => {
    expect([...service.activeServices(new Date(2026, 11, 28))]).toEqual(['平日']);
    expect([...service.activeServices(new Date(2026, 11, 27))]).toEqual(['日祝']);
  });

  it('日付指定の追加と運休を反映する', () => {
    expect([...service.activeServices(new Date(2027, 0, 1))]).toEqual(['年末年始']);
  });

  it('有効期間外はnullを返す', () => {
    expect(service.activeServices(new Date(2030, 0, 7))).toBeNull();
  });
});
