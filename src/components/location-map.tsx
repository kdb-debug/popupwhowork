'use client';
import { Map, MapMarker, Circle, useKakaoLoader } from 'react-kakao-maps-sdk';

const KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY ?? '';

/** 매장 반경과 실제 출근 위치. 카카오맵 키가 없으면 지도 링크만 보여준다. */
export function LocationMap(props: { store: { lat: number; lng: number; radius_m: number; name: string }; point: { lat: number; lng: number; accuracy?: number | null } }) {
  if (!KEY) {
    const { point, store } = props;
    return (
      <div className="flex flex-wrap gap-2 text-xs">
        <a className="underline" target="_blank" rel="noreferrer" href={`https://map.kakao.com/link/map/출근위치,${point.lat},${point.lng}`}>
          출근 위치 지도로 보기
        </a>
        <a className="underline" target="_blank" rel="noreferrer" href={`https://map.kakao.com/link/map/${encodeURIComponent(store.name)},${store.lat},${store.lng}`}>
          매장 위치
        </a>
      </div>
    );
  }
  return <KakaoMap {...props} />;
}

function KakaoMap({ store, point }: { store: { lat: number; lng: number; radius_m: number; name: string }; point: { lat: number; lng: number; accuracy?: number | null } }) {
  const [loading, error] = useKakaoLoader({ appkey: KEY });
  if (loading) return <div className="h-56 animate-pulse rounded-lg bg-sand-soft" />;
  if (error) return <p className="text-xs text-red">지도를 불러오지 못했습니다.</p>;
  return (
    <Map center={{ lat: (store.lat + point.lat) / 2, lng: (store.lng + point.lng) / 2 }} style={{ width: '100%', height: 240 }} level={5} className="rounded-lg">
      <Circle center={{ lat: store.lat, lng: store.lng }} radius={store.radius_m} strokeWeight={2} strokeColor="#3D441E" fillColor="#B1C789" fillOpacity={0.3} />
      <MapMarker position={{ lat: store.lat, lng: store.lng }} title={store.name} />
      {point.accuracy ? <Circle center={point} radius={point.accuracy} strokeWeight={1} strokeColor="#B42318" fillColor="#B42318" fillOpacity={0.08} /> : null}
      <MapMarker position={point} title="출근 위치" image={{ src: 'https://t1.daumcdn.net/localimg/localimages/07/mapapidoc/markerStar.png', size: { width: 24, height: 35 } }} />
    </Map>
  );
}
