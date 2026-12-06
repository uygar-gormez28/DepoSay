import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#e5e9f0] flex items-center justify-center p-4 text-center">
      <div className="space-y-3">
        <h2 className="text-2xl font-bold text-[#0f172a]">Sayfa Bulunamadı</h2>
        <p className="text-sm text-slate-500">Aradığınız sayfa mevcut değil.</p>
        <Link
          href="/"
          className="inline-block px-4 py-2 rounded-xl bg-[#0f172a] text-white font-semibold text-xs shadow-sm hover:bg-[#1e293b]"
        >
          Ana Sayfaya Dön
        </Link>
      </div>
    </div>
  );
}
