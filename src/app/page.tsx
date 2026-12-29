"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AnimatedBackground } from "@/components/animated-background";
import { Header } from "@/components/header";
import { WalletProvider } from "@/components/wallet-provider";
import { HeroInput } from "@/components/hero-input";
import { FetchProgress } from "@/components/fetch-progress";
import { Footer } from "@/components/footer";
import { EmptyState } from "@/components/empty-state";
import { HowItWorks } from "@/components/how-it-works";
import { SaneAppsShowcase } from "@/components/saneapps-showcase";
import { FAQSection } from "@/components/faq-section";
import { SupportSection } from "@/components/support-section";
import { StructuredData } from "@/components/structured-data";
import { Results } from "@/components/results";
import { useHistory } from "@/hooks/use-history";
import { useHydrated } from "@/hooks/use-hydrated";
import { getSaved, moveOldYear, removeSaved, save, useSavedString } from "@/hooks/use-local-storage";
import { OLD_STORAGE_KEYS, STORAGE_KEYS } from "@/lib/constants";
import { choiceCoverage, readSavedHistory } from "@/lib/history";
import { readChoice, saveChoice, type YearChoice } from "@/lib/years";

export default function Home() {
  return (
    <WalletProvider>
      <HomeContent />
    </WalletProvider>
  );
}

function HomeContent() {
  // The page is built ahead of time, so nothing that depends on today's date or
  // on this browser's storage is drawn until it is running in the browser.
  const hydrated = useHydrated();
  const [now] = useState(() => new Date());
  const [wallet, setWallet] = useSavedString(STORAGE_KEYS.WALLET);
  const [apiKey, setApiKey] = useSavedString(STORAGE_KEYS.API_KEY);
  const [savedChoice, setSavedChoice] = useSavedString(STORAGE_KEYS.YEAR_CHOICE);
  const choice = hydrated ? readChoice(savedChoice, now) : null;
  const { history, loading, stopped, progress, load, cancel, restore } = useHistory();

  const handleChoice = useCallback(
    (next: YearChoice) => setSavedChoice(saveChoice(next, now)),
    [now, setSavedChoice]
  );

  // Bring back what was loaded on the last visit
  useEffect(() => {
    moveOldYear();
    OLD_STORAGE_KEYS.UNUSED.forEach(removeSaved);
    const saved = readSavedHistory(getSaved(STORAGE_KEYS.HISTORY));
    if (saved) restore(saved);
  }, [restore]);

  const [oldHistory] = useSavedString(OLD_STORAGE_KEYS.HISTORY);
  const mustReload = hydrated && oldHistory !== "" && !history && !loading;

  const shown = history && history.transactions.length > 0 ? history : null;
  const mine = shown?.wallet === wallet ? shown : null;

  const handleLoad = useCallback(
    async (target: string) => {
      const rest = history?.wallet === target && !history.complete ? history : null;
      const result = await load(target, apiKey, rest);
      if (!result) return;
      const { transactions, complete } = result.history;
      // A reload that stopped part way does not replace a complete history.
      if (!complete && history?.wallet === target && history.complete) return;
      if (transactions.length === 0) {
        if (complete) toast.info("No transactions found for this wallet");
        removeSaved(STORAGE_KEYS.HISTORY);
        return;
      }
      // Replaced by this one, and it would take up the room this one needs.
      removeSaved(OLD_STORAGE_KEYS.HISTORY);
      if (!save(STORAGE_KEYS.HISTORY, JSON.stringify(result.history))) {
        // An older history must not come back in place of this one.
        removeSaved(STORAGE_KEYS.HISTORY);
        toast.warning("Too much history to keep in this browser. Download your CSV before you close the page.");
      }
      if (complete) toast.success(`Loaded ${transactions.length.toLocaleString()} transactions`);
    },
    [apiKey, history, load]
  );

  return (
    <>
      <AnimatedBackground />
      <Header />

      <main className="mx-auto min-h-screen max-w-6xl overflow-x-clip px-[21px] sm:px-[34px]">
        <HeroInput
          wallet={wallet}
          apiKey={apiKey}
          choice={choice}
          now={now}
          onWalletChange={setWallet}
          onApiKeyChange={setApiKey}
          onChoiceChange={handleChoice}
          onFetch={() => handleLoad(wallet)}
          onCancel={cancel}
          isLoading={loading}
          loaded={mine ? choiceCoverage(mine, "all") : "none"}
        />

        {mustReload && (
          <p
            role="status"
            className="mx-auto mb-[34px] max-w-2xl rounded-xl border border-amber-400/20 bg-amber-400/5 px-[21px] py-[13px] text-sm text-white"
          >
            Please load your history once more. LanaTax now reads details that your saved copy does not have,
            so its figures could be wrong.
          </p>
        )}

        <div role="alert">
          {!loading && stopped && (
            <div className="mx-auto mb-[34px] max-w-2xl animate-fade-in rounded-xl border border-red-500/20 bg-red-500/10 px-[21px] py-[13px]">
              <p className="text-sm text-red-200">
                {stopped}
                {shown && " What had already loaded is kept below."}
              </p>
            </div>
          )}
        </div>

        {loading && (
          <div className="mb-[34px]">
            <FetchProgress {...progress} />
          </div>
        )}

        {shown && choice !== null && (
          <Results
            key={shown.wallet}
            history={shown}
            apiKey={apiKey}
            choice={choice}
            now={now}
            loading={loading}
            onChoiceChange={handleChoice}
            onLoadRest={() => handleLoad(shown.wallet)}
          />
        )}
        {history?.complete && !shown && !loading && <EmptyState />}

        {/* Info sections — always visible */}
        <div className="space-y-[89px] pt-[89px]">
          <HowItWorks />
          <SaneAppsShowcase />
          <FAQSection />
          <SupportSection />
        </div>

        <Footer />
      </main>

      <StructuredData />
    </>
  );
}
