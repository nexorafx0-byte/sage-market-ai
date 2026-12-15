# PR #5 private-preview activation
- [ ] Confirm merged PR #5 and diagnose the unsuccessful-build status
- [ ] Apply the pending paid-backtests migration only if missing, preserving rows and ownership
- [ ] Verify server permissions and isolated Free/paid daily analysis limits
- [ ] Verify Free paid-tool blocks and access to Journal, Risk manager, Charts, News and Trade Checklist
- [ ] Fix only blockers, report actual results, and make no publish, billing or real-plan changes

# Indicator Builder repair
- [x] Diagnose current main including PR #4; build OK after the Pine migration and plan-rule regression coverage
- [x] Apply the pending Pine migration without changing data access
- [x] Verify the standalone builder, pine_claim, AI generation, library and plan mapping
- [x] Report exact remaining errors; no publish or billing changes

# Daily & weekly AI bias
- [x] AI generation, saved results, 10-min limit
- [x] Bias tab
- [x] Sidebar AI chat link, AI button on news events

# Instrument overview
- [x] Compact score overview with adjacent AI explanation
- [x] Remove COT overview from the Overall tab; retain dedicated COT tabs

# Instrument detail tabs
- [x] Remove COT history
- [x] Add Seasonality, Bank reports and Calendar
- [x] Verify tab switching and dismissal

# Removed pages
- [x] Delete Dashboard and Backtesting pages, sidebar links, landing/pricing/sitemap mentions

# Homepage guide
- [x] Add reference-inspired feature previews and accurate descriptions of all current tools
- [x] Explain usage and data limitations; verify homepage links and mobile layout
- [x] Verify Seasonality, Bank reports and Calendar in instrument detail

# Seasonality coverage
- [x] Offer all 34 configured forex pairs, adding USDTRY and USDPLN from key-free ECB daily rates
- [x] Verify both new pairs in the browser

# COT currency breakdown
- [x] Show separate CFTC currency donuts for both sides of each forex pair
- [x] Include Commercial, Non-commercial and Small traders for each currency
- [x] Verify pair-specific COT data and states in the browser

# Backtesting Lab
- [ ] Build responsive Backtesting Lab with market/setup controls and Lightweight Charts
- [ ] Add separate replay and trade engines with no future-candle leakage
- [ ] Add performance statistics, equity curve, drawings and notes
- [ ] Add user-owned Cloud persistence with secure access rules
- [ ] Verify real-data/demo states, replay, trading, saving and mobile layout

# Official economic calendar
- [x] Replace the third-party calendar with attributed official schedules for AUD, CAD, CHF, EUR, GBP, JPY, NZD and USD
- [x] Implement storage, source health, and a protected sync route and workflow
- [x] Add horizons, currency/impact filters, time zones, CPI release values and source links
- [x] Connect instrument calendars and AI context without consensus forecasts
- [ ] Verify the production scheduler after deployment and refresh the published RBNZ dates when it issues a new schedule

Apply migrations `0002_official_economic_calendar` and `0003_refresh_economic_calendar` through the project's migration runner. Set the GitHub Actions variable `MARKETMIND_ORIGIN` to the production HTTPS origin and set the Actions secret `LOVABLE_CRON_SECRET` to match the server's value. Run **Sync official economic calendar** manually once after deploying to check the connection. When stored data is unavailable, the calendar reads the official schedules directly.
