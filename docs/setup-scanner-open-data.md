# AI Setup Scanner — no paid market-data feed

The scanner runs independently of the old backtesting data pipeline. It does not import the Yahoo or FRED data-fetching modules, reuse synthetic OHLC bars, or make paid market-data API calls. The existing Lovable AI gateway is still necessary for natural-language compilation and multi-agent reviews; existing AI-service usage charges are separate from market-data costs.

## Automatic data sources

| Feed | Scope and cadence | Source and conditions |
| --- | --- | --- |
| ECB exchange reference rates | Configured FX pairs, daily reference observations, up to 26 years requested for seasonal calculations; derives crosses from matching observations | [ECB reuse policy](https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html). Attribute ECB; calculated cross rates/indicators are explicitly MARKETMIND calculations, not official or executable quotes. |
| CFTC Legacy Futures Only | Weekly futures positioning, open interest, normalized long/short shares, net changes and explicit lookback COT index; matched dates on both FX legs | [CFTC dataset](https://publicreporting.cftc.gov/Commitments-of-Traders/Legacy-Futures-Only/6dca-aqww), [CFTC web policy](https://www.cftc.gov/WebPolicy/index.htm). Commercial positions by default for commodities; non-commercial otherwise. Government CFTC information credited. |
| World Bank WDI | Annual GDP growth, CPI inflation, unemployment; same observation year for cross-country comparisons | [WDI terms](https://www.worldbank.org/ext/en/legal/terms-conditions/datasets), [GDP](https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG), [Inflation](https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG), [Unemployment](https://data.worldbank.org/indicator/SL.UEM.TOTL.ZS). These indicators are marked CC BY 4.0 with source attribution; original data providers also credited. The optional explicit openScore is a separate, derived annual heuristic, not the existing MARKETMIND composite or a weekly bias. |
| SEC EDGAR | Existing supported US-listed company symbols, annual XBRL financial facts (revenue, operating income, net income, operating cash flow) | [SEC APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces), [fair access](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data). No API key; use existing cached annual-facts integration. |

No new provider registration or payment is required for these automatic sources. Source attribution and published reuse conditions still apply. Review conditions before changing or expanding the feeds.

## Intraday, daily and weekly candles

No automatically available, free and verified commercial-use quote feed covering all instruments was identified. The application therefore accepts a permitted CSV rather than using unlicensed data or a demo fallback. Required columns:

`instrument,timeframe,time,open,high,low,close[,volume]`

- Use exact scanner symbol IDs and timeframes M1/M5/M15/M30/H1/H4/D1/W1.
- The time is the UTC candle start, ISO timestamp ending in Z or Unix seconds/milliseconds.
- A file may contain several instrument/timeframe combinations, with a 2 MB input cap and up to 2,000 candles retained per combination.
- The user must confirm permission to use their data for analysis. The file is not persisted by the scanner; requests send it to the scanner server to calculate evidence. Only derived checks and source/date descriptions reach the AI agents.
- Missing, stale, future, incomplete, duplicate, or inconsistent data cannot produce verified setup matches. Specifically, uploaded data is not independently authenticated and is never represented as a live executable quote.
- ECB daily reference rates can support reference indicators but **cannot substitute** for true OHLC candles, volume, pivots, S&D, BOS, ATR, or trend lines.
- Intraday data (even if freely downloadable) does not imply public commercial redistribution rights. Do not silently add an external price source until the terms permit the intended use.

The price engine supports EMA, SMA, RSI, ATR, rolling highs/lows, Fibonacci from a defined prior range, round levels, strictly confirmed swings, projected trendlines, a specifically defined swing wick-to-body zone, plus comparisons and aligned crossovers. Missing strategy parameters remain unresolved instead of being inferred. No OR rule rewriting, automatic orders, prediction probabilities, or comparison of unmatched timeframes for crossovers.

## Validation

Tests cover the pure rule engine, input validation, completed seasonal periods, same-date/same-year comparisons, stale or missing data, and the four independent agent consensus guard. Run:
```sh
bunx vitest run src/lib/setup-scanner-team.test.ts src/lib/setup-scanner-open-data.test.ts
bun run build
```
Live provider availability, hosted request timeouts, the full project build and live Lovable model responses must be verified in the deployment environment.
