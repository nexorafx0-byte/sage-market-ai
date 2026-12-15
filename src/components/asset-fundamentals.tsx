import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AssetOverall } from "@/components/asset-overall";
import { cryptoScores, stockScores } from "@/lib/asset-overall";
import { CotOverview } from "@/components/cot-overview";
import { InstrumentBankReports, InstrumentCalendar } from "@/components/instrument-extra-tabs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { InstrumentDetailReal } from "@/lib/market-types";
import { CRYPTO, STOCKS } from "@/lib/asset-fundamentals";
import { getStockFundamentals } from "@/lib/asset-fundamentals.functions";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

export function AssetFundamentals({
  openDetail,
  category,
  search,
  hasMacroResults,
  marketDetails,
}: {
  openDetail: (show: () => void) => void;
  category: string;
  search: string;
  hasMacroResults: boolean;
  marketDetails?: Record<string, InstrumentDetailReal>;
}) {
  const [selected, setSelected] = useState<
    (typeof STOCKS)[number] | (typeof CRYPTO)[number] | null
  >(null);
  const stock = selected && "cik" in selected ? selected : null;
  const crypto = selected && "facts" in selected ? selected : null;
  const cryptoPair = crypto ? `${crypto.symbol}USD` : null;
  const cryptoCot = cryptoPair ? marketDetails?.[cryptoPair] : undefined;
  const latestCot = cryptoCot?.cot.noncommercial[0];
  const fetchStock = useServerFn(getStockFundamentals);
  const metrics = useQuery({
    queryKey: ["stock-fundamentals", stock?.symbol],
    queryFn: () => fetchStock({ data: stock!.symbol }),
    enabled: stock !== null,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
  const scores = stock
    ? stockScores(metrics.data ?? [])
    : cryptoScores(cryptoCot?.cot.noncommercial ?? []);
  const groups = [
    { title: "Crypto", assets: CRYPTO },
    { title: "Stocks", assets: STOCKS },
  ]
    .filter((group) => category === "All" || category === group.title)
    .map(({ title, assets }) => ({
      title,
      assets: [...assets].filter(({ symbol, name }) =>
        `${symbol} ${name}`.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    }))
    .filter(({ assets }) => assets.length);

  return (
    <>
      {groups.map(({ title, assets }) => (
        <section key={title}>
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {assets.map((asset) => (
              <button
                key={asset.symbol}
                type="button"
                onClick={() => openDetail(() => setSelected(asset))}
                className="card-luxe rounded-lg border border-border p-3 text-left hover:bg-secondary"
              >
                <span className="block font-mono text-sm font-medium">{asset.symbol}</span>
                <span className="text-xs text-muted-foreground">{asset.name}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length &&
        (category === "Crypto" ||
          category === "Stocks" ||
          (category === "All" && !hasMacroResults)) && (
          <p className="text-sm text-muted-foreground">No instrument matches the filter.</p>
        )}
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        {selected && (
          <DialogContent className="inset-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:rounded-none">
            <DialogHeader className="shrink-0 border-b border-border p-4 pr-14 sm:p-6 sm:pr-16">
              <DialogTitle>
                {selected?.symbol} · {selected?.name}
              </DialogTitle>
              <DialogDescription>
                {stock ? "Annual financials from SEC EDGAR" : "Protocol fundamentals"}
              </DialogDescription>
            </DialogHeader>
            <Tabs
              key={selected.symbol}
              defaultValue="overall"
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="shrink-0 overflow-x-auto border-b border-border px-4 py-2 sm:px-6">
                <TabsList className="w-max">
                  <TabsTrigger value="overall">Overall</TabsTrigger>
                  <TabsTrigger value="cot">COT</TabsTrigger>
                  <TabsTrigger value="seasonality">Seasonality</TabsTrigger>
                  <TabsTrigger value="bank">Bank reports</TabsTrigger>
                  <TabsTrigger value="calendar">News &amp; calendar</TabsTrigger>
                </TabsList>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
                <TabsContent value="overall" className="m-0 -mx-4 -mt-4 sm:-mx-6 sm:-mt-6">
                  <AssetOverall symbol={selected.symbol} scores={scores} stock={Boolean(stock)}>
                    {crypto && (
                      <>
                        {latestCot && (
                          <p className="rounded-lg border border-border p-3 text-sm">
                            CFTC non-commercial net position ·{" "}
                            {latestCot.net.toLocaleString("en-US")} contracts · {latestCot.date}
                          </p>
                        )}
                        <dl className="space-y-3">
                          {crypto.facts.map(([label, text]) => (
                            <div key={label}>
                              <dt className="text-sm font-medium">{label}</dt>
                              <dd className="text-sm text-muted-foreground">{text}</dd>
                            </div>
                          ))}
                        </dl>
                        <a
                          className="text-sm text-primary underline"
                          href={crypto.source}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {crypto.sourceLabel}
                        </a>
                      </>
                    )}
                    {stock && (
                      <>
                        <div aria-live="polite">
                          {metrics.isPending && (
                            <p className="text-sm text-muted-foreground">Loading filings…</p>
                          )}
                          {metrics.isError && (
                            <p className="text-sm text-muted-foreground">
                              Financials are temporarily unavailable. Open the filings directly
                              below.
                            </p>
                          )}
                          {metrics.data?.length === 0 && (
                            <p className="text-sm text-muted-foreground">
                              No comparable annual figures are available.
                            </p>
                          )}
                          {Boolean(metrics.data?.length) && (
                            <dl className="divide-y divide-border">
                              {metrics.data?.map(({ label, value, periodEnd }) => (
                                <div
                                  key={label}
                                  className="flex items-center justify-between gap-4 py-2 text-sm"
                                >
                                  <dt>{label}</dt>
                                  <dd className="text-right">
                                    <span className="font-mono">{currency.format(value)}</span>
                                    <span className="block text-xs text-muted-foreground">
                                      FY end {periodEnd}
                                    </span>
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </div>
                        <a
                          className="text-sm text-primary underline"
                          href={`https://www.sec.gov/edgar/browse/?CIK=${stock.cik}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View SEC filings
                        </a>
                      </>
                    )}
                  </AssetOverall>
                </TabsContent>
                <TabsContent value="cot" className="m-0 space-y-4">
                  {cryptoPair ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        CME {crypto?.name} futures positioning from the weekly CFTC report.
                      </p>
                      <CotOverview
                        row={{ pair: cryptoPair, category: "Commodities" }}
                        detail={cryptoCot}
                      />
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      CFTC COT reports cover futures markets. Individual shares have no stock-level
                      COT data here.
                    </p>
                  )}
                </TabsContent>
                <TabsContent value="seasonality" className="m-0">
                  <p className="text-sm text-muted-foreground">
                    Seasonality is unavailable for {selected.symbol}. It requires a price history
                    cleared for reuse in MARKETMIND.
                  </p>
                </TabsContent>
                <TabsContent value="bank" className="m-0 space-y-4">
                  <p className="text-sm text-muted-foreground">
                    US monetary policy context for this USD-quoted market.
                  </p>
                  <InstrumentBankReports row={{ pair: "USD" }} />
                </TabsContent>
                <TabsContent value="calendar" className="m-0 space-y-4">
                  <p className="text-sm text-muted-foreground">
                    US macroeconomic releases and central bank events for the month.
                  </p>
                  <InstrumentCalendar row={{ pair: "USD" }} />
                  {stock && (
                    <a
                      className="inline-block text-sm text-primary underline"
                      href={`https://www.sec.gov/edgar/browse/?CIK=${stock.cik}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Company announcements and filings · SEC EDGAR
                    </a>
                  )}
                </TabsContent>
              </div>
            </Tabs>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
