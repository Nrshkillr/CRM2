"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="max-w-md p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-ink-900">Something went wrong</h1>
        <p className="mt-2 text-sm text-ink-500">
          The page could not be loaded. Your data is safe — nothing was written to the source system.
        </p>
        {error.digest ? <p className="mt-2 font-mono text-[10px] text-ink-400">Ref: {error.digest}</p> : null}
        <Button className="mt-5" onClick={reset}>
          <RotateCcw className="h-4 w-4" /> Try again
        </Button>
      </Card>
    </div>
  );
}
