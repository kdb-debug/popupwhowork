import Link from 'next/link';
import { LinkPending } from './link-pending';

export function AppHeader({ name, links }: { name: string; links?: { href: string; label: string }[] }) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-brown text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="font-bold">
          근태관리
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto text-sm">
          {links?.map((l) => (
            <Link key={l.href} href={l.href} className="relative rounded-md px-2.5 py-1 whitespace-nowrap text-white/80 hover:bg-white/10 hover:text-white">
              {l.label}
              <LinkPending />
            </Link>
          ))}
        </nav>
        <span className="hidden text-sm text-sand sm:inline">{name}</span>
        <form action="/logout" method="post">
          <button className="rounded-md px-2 py-1 text-xs text-white/70 hover:bg-white/10">로그아웃</button>
        </form>
      </div>
    </header>
  );
}
