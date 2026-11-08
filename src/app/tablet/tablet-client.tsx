'use client';
import dynamic from 'next/dynamic';

// 태블릿 화면은 localStorage·시계에 의존하므로 브라우저에서만 렌더링한다
const TabletApp = dynamic(() => import('./tablet-app'), { ssr: false });

export default function TabletClient() {
  return <TabletApp />;
}
