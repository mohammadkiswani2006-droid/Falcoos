// Crisp, offline-first artistic cover banners for course cards (matching Ascend's visual card headers).
import { Code2, Cpu, Database, Globe, Layers, Lock, Network, Sigma, Sparkles, Terminal } from 'lucide-react';
import { normalizeArabic } from '../lib/text';

interface Theme {
  bg: string;
  accent: string;
  pattern: string;
  Icon: typeof Code2;
}

function pickTheme(name: string, code: string): Theme {
  const n = normalizeArabic(name);
  if (n.includes('قواعد البيانات') || n.includes('بيانات'))
    return {
      bg: 'from-amber-400 via-orange-400 to-amber-500',
      accent: 'text-amber-950/20',
      pattern: 'radial-gradient(circle at 80% 25%, rgba(255,255,255,0.35), transparent 55%)',
      Icon: Database,
    };
  if (n.includes('ذكاء') || n.includes('تعلم') || n.includes('خوارزميات'))
    return {
      bg: 'from-sky-500 via-blue-600 to-indigo-700',
      accent: 'text-white/20',
      pattern: 'radial-gradient(circle at 20% 20%, rgba(186,230,253,0.45), transparent 55%)',
      Icon: Sparkles,
    };
  if (n.includes('امن') || n.includes('تشفير') || n.includes('اختراق'))
    return {
      bg: 'from-slate-800 via-slate-900 to-sky-950',
      accent: 'text-sky-300/20',
      pattern: 'radial-gradient(circle at 75% 30%, rgba(56,189,248,0.32), transparent 60%)',
      Icon: Lock,
    };
  if (n.includes('شبكات') || n.includes('انترنت') || n.includes('ويب') || n.includes('سحاب'))
    return {
      bg: 'from-cyan-500 via-sky-500 to-blue-600',
      accent: 'text-white/20',
      pattern: 'radial-gradient(circle at 85% 75%, rgba(255,255,255,0.3), transparent 55%)',
      Icon: Globe,
    };
  if (n.includes('تنظيم') || n.includes('هيكل') || n.includes('منطقي') || n.includes('تشغيل') || n.includes('معمار'))
    return {
      bg: 'from-slate-700 via-zinc-800 to-slate-900',
      accent: 'text-amber-300/20',
      pattern: 'radial-gradient(circle at 25% 75%, rgba(251,191,36,0.22), transparent 55%)',
      Icon: Cpu,
    };
  if (n.includes('رياضيات') || n.includes('تفاضل') || n.includes('جبر') || n.includes('احصاء') || n.includes('عدديه'))
    return {
      bg: 'from-emerald-400 via-teal-500 to-cyan-600',
      accent: 'text-white/20',
      pattern: 'radial-gradient(circle at 80% 20%, rgba(255,255,255,0.3), transparent 55%)',
      Icon: Sigma,
    };
  if (n.includes('مختبر') || n.includes('تدريب') || n.includes('مشروع'))
    return {
      bg: 'from-teal-500 via-emerald-500 to-green-600',
      accent: 'text-white/20',
      pattern: 'radial-gradient(circle at 20% 80%, rgba(255,255,255,0.32), transparent 55%)',
      Icon: Terminal,
    };
  if (n.includes('هندسه') || n.includes('تحليل') || n.includes('نظم') || n.includes('تفاعل'))
    return {
      bg: 'from-indigo-500 via-sky-600 to-cyan-500',
      accent: 'text-white/20',
      pattern: 'radial-gradient(circle at 70% 30%, rgba(255,255,255,0.3), transparent 55%)',
      Icon: Layers,
    };

  // Fallback deterministic palette from code
  const idx = code.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
  if (idx === 0)
    return {
      bg: 'from-sky-400 via-blue-500 to-blue-600',
      accent: 'text-white/20',
      pattern: 'radial-gradient(circle at 80% 20%, rgba(255,255,255,0.32), transparent 55%)',
      Icon: Code2,
    };
  if (idx === 1)
    return {
      bg: 'from-amber-400 via-yellow-400 to-orange-400',
      accent: 'text-amber-950/15',
      pattern: 'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.4), transparent 55%)',
      Icon: Network,
    };
  return {
    bg: 'from-violet-500 via-indigo-500 to-sky-500',
    accent: 'text-white/20',
    pattern: 'radial-gradient(circle at 75% 75%, rgba(255,255,255,0.3), transparent 55%)',
    Icon: Code2,
  };
}

export function CourseCover({
  name,
  code,
  badge,
  height = 'h-32',
}: {
  name: string;
  code: string;
  badge?: string;
  height?: string;
}) {
  const { bg, accent, pattern, Icon } = pickTheme(name, code);
  return (
    <div
      className={`relative ${height} w-full overflow-hidden rounded-t-2xl bg-gradient-to-br ${bg} p-4 flex flex-col justify-between select-none`}
    >
      <div className="absolute inset-0" style={{ backgroundImage: pattern }} />
      {/* Subtle geometric rings matching Ascend's modern graphic cards */}
      <svg
        className="absolute -end-6 -bottom-6 h-32 w-32 opacity-15 text-white"
        viewBox="0 0 120 120"
        fill="none"
      >
        <circle cx="60" cy="60" r="48" stroke="currentColor" strokeWidth="8" />
        <circle cx="60" cy="60" r="26" stroke="currentColor" strokeWidth="6" />
        <path d="M12 60 H108 M60 12 V108" stroke="currentColor" strokeWidth="2" />
      </svg>

      <div className="relative flex items-center justify-between">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-xs text-white shadow-2xs">
          <Icon className="h-5 w-5" />
        </span>
        {badge && (
          <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold text-slate-800 shadow-2xs">
            {badge}
          </span>
        )}
      </div>

      <Icon className={`absolute end-3 top-1/2 -translate-y-1/2 h-20 w-20 ${accent}`} />
    </div>
  );
}
