import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  basePath,
  params,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) {
    return (
      <div className="flex items-center justify-between border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
        <span>
          {total} {total === 1 ? "record" : "records"}
        </span>
      </div>
    );
  }

  const hrefFor = (target: number) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "page") search.set(key, value);
    }
    if (target > 1) search.set("page", String(target));
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  const pages: (number | "…")[] = [];
  const push = (value: number | "…") => {
    if (pages[pages.length - 1] !== value) pages.push(value);
  };
  push(1);
  for (let p = page - 1; p <= page + 1; p += 1) {
    if (p > 1 && p < pageCount) push(p);
  }
  if (pageCount > 1) push(pageCount);
  const compact: (number | "…")[] = [];
  pages.forEach((value, index) => {
    if (index > 0 && typeof value === "number" && typeof pages[index - 1] === "number") {
      const prev = pages[index - 1] as number;
      if (value - prev > 1) compact.push("…");
    }
    compact.push(value);
  });

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 px-5 py-3">
      <p className="text-xs text-ink-500">
        Showing <span className="font-medium text-ink-700">{from}–{to}</span> of{" "}
        <span className="font-medium text-ink-700">{total}</span>
      </p>
      <nav className="flex items-center gap-1" aria-label="Pagination">
        <Link
          href={hrefFor(Math.max(1, page - 1))}
          aria-disabled={page === 1}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-lg border border-ink-200 px-2.5 text-xs font-medium text-ink-600 hover:bg-ink-50",
            page === 1 && "pointer-events-none opacity-40",
          )}
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </Link>
        {compact.map((value, index) =>
          value === "…" ? (
            <span key={`gap-${index}`} className="px-1 text-xs text-ink-400">
              …
            </span>
          ) : (
            <Link
              key={value}
              href={hrefFor(value)}
              className={cn(
                "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-medium",
                value === page
                  ? "bg-brand-700 text-white"
                  : "border border-transparent text-ink-600 hover:bg-ink-100",
              )}
            >
              {value}
            </Link>
          ),
        )}
        <Link
          href={hrefFor(Math.min(pageCount, page + 1))}
          aria-disabled={page === pageCount}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-lg border border-ink-200 px-2.5 text-xs font-medium text-ink-600 hover:bg-ink-50",
            page === pageCount && "pointer-events-none opacity-40",
          )}
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </nav>
    </div>
  );
}
