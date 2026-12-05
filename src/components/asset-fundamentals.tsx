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
import { CRYPTO, STOCKS } from "@/lib/asset-fundamentals";
import { getStockFundamentals } from "@/lib/asset-fundamentals.functions";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

export function AssetFundamentals({
  category,
  search,
  hasMacroResults,
}: {
  category: string;
  search: string;
  hasMacroResults: boolean;
}) {
  const [selected, setSelected] = useState<
    (typeof STOCKS)[number] | (typeof CRYPTO)[number] | null
  >(null);
  const stock = selected && "cik" in selected ? selected : null;
  const crypto = selected && "facts" in selected ? selected : null;
  const fetchStock = useServerFn(getStockFundamentals);
  const metrics = useQuery({
    queryKey: ["stock-fundamentals", stock?.symbol],
    queryFn: () => fetchStock({ data: stock!.symbol }),
    enabled: stock !== null,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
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
                onClick={() => setSelected(asset)}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selected?.symbol} · {selected?.name}
            </DialogTitle>
            <DialogDescription>
              {stock ? "Annual financials from SEC EDGAR" : "Protocol fundamentals"}
            </DialogDescription>
          </DialogHeader>
          {crypto && (
            <>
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
                    Financials are temporarily unavailable. Open the filings directly below.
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
        </DialogContent>
      </Dialog>
    </>
  );
}
