import Link from 'next/link';
import { Icon } from '@/components/icons';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-[400px] flex-col items-center px-4 py-24 text-center">
      <span className="sq r-lg grid h-16 w-16 place-items-center bg-surface-2 text-ink-2">
        <Icon name="search" size={28} strokeWidth={1.5} />
      </span>
      <h1 className="mt-5 text-[22px] font-semibold tracking-tight">Page not found</h1>
      <p className="mt-1.5 text-[15px] text-ink-2">The link may be old or mistyped.</p>
      <Link href="/" className="btn btn-primary sq mt-6">
        Go to Analyze
      </Link>
    </div>
  );
}
