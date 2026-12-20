import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 로그인 기반의 동적 화면만 있어 Cache Components 는 쓰지 않는다.
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // 휴대폰에서 같은 네트워크로 개발 서버에 접속할 때 허용
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // 임시 DB 이전 기능이 실행 중에 마이그레이션 SQL 파일을 읽는다
  outputFileTracingIncludes: {
    '/api/ops/migrate-db': ['./supabase/migrations/**/*'],
  },
};

export default nextConfig;
