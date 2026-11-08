// 위치 판정
export type GeoStatus = 'ok' | 'outside' | 'low_accuracy' | 'none';

export const LOW_ACCURACY_M = 300;

/** 두 좌표 사이 거리(m), 하버사인 공식 */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface GeoInput {
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
}

export function judgeGeo(
  pos: GeoInput,
  store: { lat: number; lng: number; radius_m: number },
): { status: GeoStatus; distance: number | null } {
  if (pos.lat == null || pos.lng == null || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) {
    return { status: 'none', distance: null };
  }
  const distance = Math.round(distanceM(pos.lat, pos.lng, store.lat, store.lng));
  if (distance <= store.radius_m) return { status: 'ok', distance };
  // 반경 밖인데 정확도가 너무 낮으면 '정확도 낮음'으로 따로 표시
  if (pos.accuracy != null && pos.accuracy > LOW_ACCURACY_M) return { status: 'low_accuracy', distance };
  return { status: 'outside', distance };
}

export const GEO_LABEL: Record<GeoStatus, string> = {
  ok: '정상',
  outside: '위치 불일치',
  low_accuracy: '정확도 낮음',
  none: '위치 없음',
};
