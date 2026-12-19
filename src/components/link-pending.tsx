'use client';
import { useLinkStatus } from 'next/link';

/** 메뉴를 누르고 다음 화면을 기다리는 동안 아래에 노란 줄을 깜빡인다. 빠르게 넘어가면 보이지 않는다. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`link-pending${pending ? ' is-pending' : ''}`} />;
}
