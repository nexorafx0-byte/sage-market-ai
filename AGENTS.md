<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
Instrument detail uses a full-viewport Radix dialog with internal scrolling and dismissal controls, preserving analysis filters and scroll position on return.

Homepage feature descriptions and usage guides live in HomepageGuide and HomepageWorkflow, keeping the landing route focused on page composition.

- Fundamental analysis (src/lib/real-market.server.ts) gets policy rates, US CPI and prices from FRED public CSV (fredgraph.csv, no key); Yahoo Finance and BIS are not used there. Why: user chose FRED as the source, and the API key was invalid.
- Seasonality (src/lib/seasonality.server.ts) uses key-free public CSV from FRED and the ECB; most crosses derive from FRED daily USD rates, while USDTRY and USDPLN derive from ECB daily euro reference rates. Why: every configured forex pair must be available without a market-data licence.
- COT forex views resolve panels by currency identity and preserve both sides with explicit unavailable states; never reuse aggregate or base positions for a missing quote currency. Why: partial and older cached responses must not mislabel CFTC positions.
