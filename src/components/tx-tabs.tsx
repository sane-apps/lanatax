"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart3, Clock, FileDown } from "lucide-react";
import { OverviewTab } from "./overview-tab";
import { TimelineTab } from "./timeline-tab";
import { TaxExportTab } from "./tax-export-tab";
import type { CsvFile } from "@/lib/csv";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";

interface TxTabsProps {
  transactions: HeliusTransaction[];
  events: TaxEvent[];
  view: string;
  onViewChange: (view: string) => void;
  file: CsvFile;
  /** False until the prices have arrived, so no file is saved without them. */
  ready: boolean;
}

export function TxTabs({
  transactions,
  events,
  view,
  onViewChange,
  file,
  ready,
}: TxTabsProps) {
  return (
    <Tabs value={view} onValueChange={onViewChange} className="w-full">
      <TabsList className="glass mb-[21px] h-auto w-full gap-[8px] rounded-xl border-0 p-[8px]">
        <TabsTrigger
          value="overview"
          className="flex-1 gap-[8px] rounded-lg py-[13px] text-sm text-white/90 data-[state=active]:!bg-[#06B6D4]/10 data-[state=active]:!text-[#06B6D4] data-[state=active]:!border-[#06B6D4]/20"
        >
          <BarChart3 className="h-4 w-4" />
          <span className="text-xs sm:text-sm">Overview</span>
        </TabsTrigger>
        <TabsTrigger
          value="timeline"
          className="flex-1 gap-[8px] rounded-lg py-[13px] text-sm text-white/90 data-[state=active]:!bg-[#06B6D4]/10 data-[state=active]:!text-[#06B6D4] data-[state=active]:!border-[#06B6D4]/20"
        >
          <Clock className="h-4 w-4" />
          <span className="text-xs sm:text-sm">Timeline</span>
        </TabsTrigger>
        <TabsTrigger
          value="export"
          className="flex-1 gap-[8px] rounded-lg py-[13px] text-sm text-white/90 data-[state=active]:!bg-[#06B6D4]/10 data-[state=active]:!text-[#06B6D4] data-[state=active]:!border-[#06B6D4]/20"
        >
          <FileDown className="h-4 w-4" />
          <span className="text-xs sm:text-sm">Tax Export</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="mt-0">
        <OverviewTab transactions={transactions} events={events} />
      </TabsContent>

      <TabsContent value="timeline" className="mt-0">
        <TimelineTab
          key={file.choice}
          transactions={transactions}
          events={events}
        />
      </TabsContent>

      <TabsContent value="export" className="mt-0">
        <TaxExportTab
          transactions={transactions}
          events={events}
          file={file}
          ready={ready}
        />
      </TabsContent>
    </Tabs>
  );
}
