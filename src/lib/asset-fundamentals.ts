export const STOCKS = [
  { symbol: "AAPL", name: "Apple", cik: "0000320193" },
  { symbol: "MSFT", name: "Microsoft", cik: "0000789019" },
  { symbol: "NVDA", name: "NVIDIA", cik: "0001045810" },
  { symbol: "AMZN", name: "Amazon", cik: "0001018724" },
  { symbol: "GOOGL", name: "Alphabet", cik: "0001652044" },
  { symbol: "META", name: "Meta Platforms", cik: "0001326801" },
  { symbol: "TSLA", name: "Tesla", cik: "0001318605" },
] as const;

export const CRYPTO = [
  {
    symbol: "BTC",
    name: "Bitcoin",
    source: "https://bitcoin.org/en/halving",
    sourceLabel: "Bitcoin supply and halvings",
    facts: [
      ["Supply", "Capped at 21 million BTC. The block subsidy halves every 210,000 blocks."],
      ["Network security", "Proof-of-work miners earn the block subsidy and transaction fees."],
      ["What to monitor", "Hash rate, fee revenue, exchange liquidity and demand for block space."],
    ],
  },
  {
    symbol: "ETH",
    name: "Ethereum",
    source: "https://ethereum.org/en/roadmap/merge/issuance/",
    sourceLabel: "Ethereum issuance documentation",
    facts: [
      [
        "Supply",
        "Net supply changes with ETH issued to validators and ETH burned through base fees.",
      ],
      [
        "Network security",
        "Proof of stake. Validators stake ETH to participate in securing the network.",
      ],
      [
        "What to monitor",
        "Staked ETH, fees burned and activity across Ethereum and its layer 2 networks.",
      ],
    ],
  },
  {
    symbol: "SOL",
    name: "Solana",
    source: "https://solana.com/staking",
    sourceLabel: "Solana staking documentation",
    facts: [
      ["Supply", "Scheduled inflation declines toward a long-term annual rate of 1.5%."],
      ["Network security", "SOL holders can delegate stake to validators that secure the network."],
      [
        "What to monitor",
        "Validator concentration, network uptime, fees and sustained application activity.",
      ],
    ],
  },
] as const;

export const STOCK_METRICS = [
  {
    label: "Revenue",
    tags: ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"],
  },
  { label: "Operating income", tags: ["OperatingIncomeLoss"] },
  { label: "Net income", tags: ["NetIncomeLoss", "ProfitLoss"] },
  { label: "Operating cash flow", tags: ["NetCashProvidedByUsedInOperatingActivities"] },
] as const;
