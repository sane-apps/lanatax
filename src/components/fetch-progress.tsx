"use client";

import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { FetchProgress as Status } from "@/lib/helius";
import { formatDateShort } from "@/lib/utils";



export function FetchProgress({ loaded, reached, failed }: Status) {
  return (
    <div className="glass-card mx-auto w-full max-w-2xl animate-fade-in rounded-xl p-[21px]">
      <div className="flex items-center gap-[13px]">
        <Loader2 className="h-5 w-5 animate-spin text-[#06B6D4]" />
        <div className="flex-1">
          <div className="mb-[8px] flex items-center justify-between text-sm">
            <span className="text-white">
              {failed ? "Reading fees of failed transactions..." : "Fetching transactions..."}
            </span>
            <span className="text-white/90">
              {failed
                ? `${failed.done.toLocaleString()} of ${failed.total.toLocaleString()}`
                : `${loaded.toLocaleString()} loaded${reached ? `, back to ${formatDateShort(reached)}` : ""}`}
            </span>
          </div>
          <Progress value={undefined} className="h-1.5 bg-white/5" />
          <p className="mt-[8px] text-sm text-white/80">
            Helius&apos;s free plan allows about two pages of 100 a second, so a very busy wallet can
            take a while. If you cancel, what has loaded is kept.
          </p>
        </div>
      </div>
    </div>
  );
}
