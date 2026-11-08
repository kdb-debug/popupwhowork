import { describe, it, expect } from 'vitest';
import { distanceM, judgeGeo } from '@/lib/geo';
import { normalizePhone, formatPhone } from '@/lib/phone';

const store = { lat: 37.4979, lng: 127.0276, radius_m: 150 }; // 강남역 부근

describe('위치 판정', () => {
  it('거리 계산 (위도 0.001도 ≈ 111m)', () => {
    expect(distanceM(37.4979, 127.0276, 37.4989, 127.0276)).toBeGreaterThan(105);
    expect(distanceM(37.4979, 127.0276, 37.4989, 127.0276)).toBeLessThan(117);
  });
  it('반경 안이면 정상', () => {
    expect(judgeGeo({ lat: 37.4985, lng: 127.0276, accuracy: 20 }, store).status).toBe('ok');
  });
  it('반경 밖이면 위치 불일치', () => {
    expect(judgeGeo({ lat: 37.51, lng: 127.0276, accuracy: 20 }, store).status).toBe('outside');
  });
  it('반경 밖인데 정확도가 300m 초과면 정확도 낮음', () => {
    expect(judgeGeo({ lat: 37.51, lng: 127.0276, accuracy: 800 }, store).status).toBe('low_accuracy');
  });
  it('위치가 없으면 위치 없음', () => {
    expect(judgeGeo({}, store)).toEqual({ status: 'none', distance: null });
  });
});

describe('휴대폰 번호', () => {
  it('여러 입력 형식을 같은 값으로', () => {
    for (const v of ['010-1234-5678', '01012345678', '+82 10 1234 5678', '821012345678']) {
      expect(normalizePhone(v)).toBe('821012345678');
    }
  });
  it('휴대폰 번호가 아니면 null', () => {
    expect(normalizePhone('02-123-4567')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
  });
  it('표시 형식', () => {
    expect(formatPhone('821012345678')).toBe('010-1234-5678');
  });
});
