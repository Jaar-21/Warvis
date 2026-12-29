import { WarvisLoadingStatus } from "@/components/WarvisLoadingStatus";

export default function AppRouteLoading() {
  return (
    <div className="flex flex-col gap-5 pb-8" aria-busy="true" aria-label="Memuat halaman">
      <WarvisLoadingStatus variant="card" />
      <div className="flex flex-col gap-5 animate-pulse motion-reduce:animate-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-8 w-56 bg-slate-200 dark:bg-slate-700 rounded-sm" />
          <div className="h-9 w-36 bg-slate-200 dark:bg-slate-700 rounded-sm" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-[#0F2342] border-2 border-[#00142F]/25 dark:border-slate-600 rounded-md p-4 flex flex-col justify-between"
            >
              <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-sm" />
              <div className="h-7 w-32 bg-slate-300 dark:bg-slate-600 rounded-sm" />
            </div>
          ))}
        </div>
        <div className="h-72 bg-white dark:bg-[#0F2342] border-2 border-[#00142F]/25 dark:border-slate-600 rounded-md p-5 flex flex-col gap-3">
          <div className="h-5 w-44 bg-slate-300 dark:bg-slate-600 rounded-sm" />
          {[0, 1, 2, 3].map((r) => (
            <div key={r} className="h-10 w-full bg-slate-100 dark:bg-slate-800 rounded-sm" />
          ))}
        </div>
      </div>
    </div>
  );
}
