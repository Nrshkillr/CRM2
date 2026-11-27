import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonClasses } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-ink-100 text-ink-400">
        <SearchX className="h-7 w-7" />
      </span>
      <h1 className="mt-4 text-xl font-semibold text-ink-900">Page not found</h1>
      <p className="mt-1 max-w-sm text-sm text-ink-500">
        The record may have been removed in a newer backup, or the link is incorrect.
      </p>
      <Link href="/dashboard" className={buttonClasses("primary", "md", "mt-5")}>
        Back to dashboard
      </Link>
    </div>
  );
}
