import { Loader2 } from 'lucide-react';
import type { Lang } from '../lib/i18n';

export function Loading({ lang }: { lang: Lang }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm font-semibold text-slate-600">
      <Loader2 className="h-5 w-5 animate-spin text-[#0E3D68]" />
      {lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}
    </div>
  );
}
