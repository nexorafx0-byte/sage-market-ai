import { cotScoringGroup } from "./cot-scoring";
import { addCalendarDays, calendarDay, calendarWeek, eventDay } from "./economic-calendar";
import { getOfficialCalendar } from "./economic-calendar.server";
import { instrumentBiasSummary, positioningChange } from "./instrument-bias-summary";
import { cotCurrencyPanels } from "./instrument-detail";
import { explainRelease, releaseIndicator } from "./market-chat-release";
import type { MarketAnalysis } from "./market-types";
import { fundamentScore, type FundamentRow } from "./mock-data";
import { buildMarketAnalysisSafe } from "./real-market.server";

type Message = { role: "user" | "assistant"; content: string };

const currencies = "USD EUR GBP JPY CHF AUD NZD CAD CNY MXN NOK SEK PLN TRY ZAR".split(" ");
const knownSymbols = new Map(fundamentScore.map((row) => [row.pair.split(" ")[0]!, row.pair]));
const assets = [
  [/\b(?:gold|zlato)\b/, "XAUUSD"],
  [/\b(?:silver|striebro)\b/, "XAGUSD"],
  [/\b(?:nasdaq|usi?100|nas100)\b/, "US100 (Nasdaq)"],
  [/\b(?:us30|dow jones)\b/, "US30 (Dow)"],
] as const;

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join("\n");
const signed = (number: number) => `${number > 0 ? "+" : ""}${number.toLocaleString("en-GB")}`;

function subjects(value: string) {
  const tokens = value.toUpperCase().match(/\b[A-Z]{1,6}(?:[\s/-]+[A-Z]{3})?\b/g) ?? [];
  const symbols = new Set<string>();
  const codes = new Set<string>();
  for (const token of tokens) {
    const compact = token.replace(/[\s/-]/g, "");
    if (
      knownSymbols.has(compact) ||
      (compact.length === 6 &&
        currencies.includes(compact.slice(0, 3)) &&
        currencies.includes(compact.slice(3)))
    ) {
      symbols.add(knownSymbols.get(compact) ?? compact);
      continue;
    }
    for (const word of token.split(/[\s/-]+/)) {
      if (knownSymbols.has(word)) symbols.add(knownSymbols.get(word)!);
      if (currencies.includes(word)) codes.add(word);
    }
  }
  for (const token of value.toUpperCase().match(/\b[A-Z]{1,5}\d{1,4}\b/g) ?? []) {
    if (knownSymbols.has(token)) symbols.add(knownSymbols.get(token)!);
  }
  for (const [pattern, symbol] of assets) if (pattern.test(normalize(value))) symbols.add(symbol);
  return { symbols: [...symbols].slice(0, 3), currencies: [...codes].slice(0, 3) };
}

function getIntent(question: string) {
  return {
    calendar:
      /\b(news|calendar|sprav\w*|kalendar\w*|udalost\w*|release\w*|fomc|najbliz\w*|zverejn\w*)\b/.test(
        question,
      ),
    cot: /\b(cot|positioning|pozici\w*|spekulant\w*)\b/.test(question),
    trend: /\b(trend\w*|seasonal\w*|sezonn\w*)\b/.test(question),
    compare:
      /\b(strongest|weakest|ranking|rank|divergence|najsilnejs\w*|najslabs\w*|porovnaj|compare)\b/.test(
        question,
      ),
    overview:
      /\b(outlook|bias|short|long|fundamental\w*|fundament\w*|score|skore|vyhlad\w*|preco|trend\w*|rast\w*|kles\w*|bullish|bearish)\b/.test(
        question,
      ),
  };
}

function calendarReply(
  data: Awaited<ReturnType<typeof getOfficialCalendar>>,
  codes: string[],
  question: string,
  sk: boolean,
) {
  const now = new Date();
  const day = calendarDay(now);
  const recent = /\b(recent|past|last|minul\w*|posledn\w*|prebeh\w*|vysled\w*)\b/.test(question);
  const week = calendarWeek(day);
  const month = /\b(month\w*|mesiac\w*)\b/.test(question);
  const todayOnly = /\b(today|dnes)\b/.test(question);
  const thisWeek = /\b(this week|tento tyzden)\b/.test(question);
  const start = todayOnly ? day : thisWeek ? week.start : recent ? addCalendarDays(day, -7) : day;
  const end = todayOnly
    ? day
    : thisWeek
      ? week.end
      : recent
        ? day
        : addCalendarDays(day, month ? 29 : 6);
  const relevantSources = data.calendarSources.filter(
    (source) => !codes.length || codes.includes(source.currency),
  );
  if (
    relevantSources.length > 0 &&
    relevantSources.every((source) => !source.available) &&
    !data.calendar.length
  ) {
    return sk
      ? "Oficiálny ekonomický kalendár je momentálne nedostupný."
      : "The official economic calendar is temporarily unavailable.";
  }

  const events = data.calendar
    .filter((event) => {
      const date = eventDay(event);
      const passed = event.timeConfirmed ? Date.parse(event.date) <= now.getTime() : date < day;
      return (
        (!codes.length || codes.includes(event.country)) &&
        date >= start &&
        date <= end &&
        event.impact === "High" &&
        passed === recent
      );
    })
    .sort((a, b) => (recent ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)))
    .slice(0, 8);

  if (!events.length)
    return sk
      ? "Pre zadané meny a obdobie nemám v oficiálnom kalendári dostupnú udalosť s vysokým dopadom."
      : "The available official calendar has no high-impact events for those currencies and dates.";

  const time = new Intl.DateTimeFormat(sk ? "sk-SK" : "en-GB", {
    timeZone: "Europe/Bratislava",
    hour: "2-digit",
    minute: "2-digit",
  });
  return [
    `**${sk ? "Udalosti s vysokým dopadom" : "High-impact calendar"} · ${start} – ${end}**`,
    bullets(
      events.map((event) => {
        const hour = event.timeConfirmed
          ? time.format(new Date(event.date))
          : sk
            ? "čas nepotvrdený"
            : "time TBA";
        const actual = event.actual
          ? ` · ${sk ? "výsledok" : "actual"} ${event.actual}${event.previous ? `, ${sk ? "predtým" : "previous"} ${event.previous}` : ""}`
          : "";
        return `${eventDay(event)} ${hour} · ${event.country} · [${event.title}](${event.releaseUrl ?? event.sourceUrl})${actual}`;
      }),
    ),
    sk ? "Časy sú v pásme Bratislavy." : "Times are shown in Bratislava time.",
  ].join("\n\n");
}

function instrumentReply(
  row: FundamentRow,
  analysis: MarketAnalysis,
  intent: ReturnType<typeof getIntent>,
  sk: boolean,
) {
  const summary = instrumentBiasSummary(row, row.factors ?? []);
  const lines = [`### ${row.pair} · ${summary.bias} · ${signed(row.score)}/10`];
  if ((!intent.cot && !intent.trend) || intent.overview) {
    const strongest =
      row.bias === "Bearish"
        ? summary.pressure[0]
        : row.bias === "Bullish"
          ? summary.support[0]
          : undefined;
    if (strongest)
      lines.push(
        sk
          ? `Najsilnejší faktor v smere biasu je **${strongest.label}**. Hodnota ${strongest.value} prispieva ${signed(strongest.score)} bodmi do hodnotenia.`
          : `**${strongest.label}** is the strongest factor aligned with the bias. Its reading of ${strongest.value} contributes a factor score of ${signed(strongest.score)}.`,
      );
    const format = (items: typeof summary.support) =>
      items.map((item) => `${item.label} (${item.value})`).join(", ");
    if (summary.support.length)
      lines.push(`**${sk ? "Podpora rastu" : "Upside factors"}** · ${format(summary.support)}`);
    if (summary.pressure.length)
      lines.push(`**${sk ? "Tlak nadol" : "Downside factors"}** · ${format(summary.pressure)}`);
    if (!summary.support.length && !summary.pressure.length)
      lines.push(
        sk ? "Dostupné faktory neukazujú smer." : "The available factors do not show a direction.",
      );
  }
  if (intent.cot) {
    const commercial = cotScoringGroup(row.category, row.pair) === "commercial";
    const detail = analysis.details[row.pair];
    const panels = detail
      ? cotCurrencyPanels(row, detail).flatMap(({ currency, cot }) => {
          const latest = positioningChange(cot[commercial ? "commercial" : "noncommercial"]);
          if (!latest) return [];
          return [
            `${currency} · ${latest.date} · ${commercial ? (sk ? "čistá pozícia skupiny Commercial" : "commercial traders’ net position") : (sk ? "čistá pozícia špekulantov" : "speculators’ net position")} ${signed(latest.net)}${latest.change === null ? "" : ` · ${sk ? "zmena od predošlého reportu" : "change since previous report"} ${signed(latest.change)}`}`,
          ];
        })
      : [];
    lines.push(
      panels.length
        ? bullets(panels)
        : sk
          ? "Zverejnené COT pozície pre tento trh nemám k dispozícii."
          : "Published COT positioning is unavailable for this market.",
    );
  }
  if (intent.trend) {
    const context = (row.factors ?? []).filter(
      (item) => ["trend", "season"].includes(item.key) && item.value.toLowerCase() !== "n/a",
    );
    lines.push(
      context.length
        ? bullets(context.map((item) => `**${item.label}** · ${item.value} (${item.source})`))
        : sk
          ? "Trend a sezónnosť pre tento trh momentálne nie sú dostupné."
          : "Trend and seasonality are currently unavailable for this market.",
    );
  }
  return lines.join("\n\n");
}

export async function answerMarketChat(messages: readonly Message[]) {
  const users = messages.filter((message) => message.role === "user");
  const original = users.at(-1)?.content.trim() ?? "";
  const question = normalize(original);
  const sk =
    /[áäčďéíĺľňóôŕšťúýž]|\b(ako|preco|aky|ake|co|je|mi|povedz|ukaz|spravy|porovnaj|dnes|tyzden|vysvetli|zhrn|najsilnejs\w*|sezonn\w*)\b/i.test(
      original,
    );
  const intent = getIntent(question);
  let current = subjects(original);
  if (
    !current.symbols.length &&
    !current.currencies.length &&
    users.length > 1 &&
    /\b(and|that|it|a co|tomto|tom|tomu|teraz|cot|trend|seasonal\w*|sezonn\w*)\b/.test(question)
  ) {
    for (const prior of users.slice(0, -1).reverse()) {
      const match = subjects(prior.content);
      if (match.symbols.length || match.currencies.length) {
        current = match;
        break;
      }
    }
  }

  const followup =
    /\b(konsenzus|consensus|ocakav\w*|forecast|actual|vyslo|bullish|bearish|a co)\b/.test(question);
  const priorRelease = followup
    ? users
        .slice(0, -1)
        .reverse()
        .find((user) => releaseIndicator(normalize(user.content)))
    : undefined;
  const indicator =
    releaseIndicator(question) ??
    (priorRelease ? releaseIndicator(normalize(priorRelease.content)) : null);
  if (
    indicator &&
    (!intent.calendar ||
      intent.overview ||
      (/\b(cpi|unemployment|nezamestnan\w*|inflaci\w*)\b/.test(question) &&
        /\b(vysled\w*|vyslo|actual|rozlust\w*)\b/.test(question)))
  ) {
    const priorSubject = priorRelease
      ? subjects(priorRelease.content)
      : { symbols: [], currencies: [] };
    const releaseSubject = {
      symbols: current.symbols.length ? current.symbols : priorSubject.symbols,
      currencies: current.currencies.length ? current.currencies : priorSubject.currencies,
    };
    const data = await getOfficialCalendar();
    const context =
      priorRelease && !releaseIndicator(question)
        ? `${question} ${normalize(priorRelease.content)}`
        : question;
    return explainRelease(indicator, context, releaseSubject, data.calendar, new Date(), sk);
  }

  const hasSubject = Boolean(current.symbols.length || current.currencies.length);
  const help = sk
    ? "Viem odpovedať na otázky o skóre, COT, trende, sezónnosti a ekonomickom kalendári. Skús „Prečo má EUR/USD short bias?“, „Ukáž COT pre EURUSD“ alebo „Aké správy sú tento týždeň pre USD?“."
    : "I can explain scores, COT, trend, seasonality and the economic calendar. Try “Why does EUR/USD have a short bias?”, “Show EURUSD COT” or “What USD events are scheduled this week?”.";
  if (!intent.calendar && !intent.compare && !hasSubject) {
    if (/\b(what is|what does|co je|co znamena|vysvetli|explain)\b/.test(question)) {
      if (intent.cot)
        return sk
          ? "COT je týždenný prehľad pozícií na futures trhoch. Čistá pozícia je počet long kontraktov mínus short kontrakty. V MARKETMIND si môžeš pozrieť stav aj zmenu oproti predchádzajúcemu reportu."
          : "COT is a weekly report of futures positioning. Net positioning is long contracts minus short contracts. MARKETMIND shows the latest reading and the change from the previous report.";
      if (intent.trend)
        return sk
          ? "Trend opisuje, kde je cena oproti dlhšiemu priemeru. Sezónnosť ukazuje historický priemer pohybu v danom období. Ak napíšeš pár, ukážem jeho dostupné hodnoty."
          : "Trend compares prices with a longer-term average. Seasonality describes average historical behaviour for a period. Name a pair to get its available readings.";
      if (intent.overview)
        return sk
          ? "Fundamentálne skóre MARKETMIND je hodnotenie v rozsahu −10 až +10. Kladné hodnoty naznačujú podporu rastu, záporné tlak nadol. Napíš pár a ukážem ti, ktoré faktory ho ovplyvnili."
          : "The MARKETMIND fundamental score ranges from −10 to +10. Positive readings indicate upside support and negative readings indicate downside pressure. Name a pair to see its contributing factors.";
    }
    return help;
  }

  if (intent.calendar) {
    const codes = new Set(current.currencies);
    for (const symbol of current.symbols) {
      const base = symbol.slice(0, 3);
      const quote = symbol.slice(3);
      if (currencies.includes(base)) codes.add(base);
      if (currencies.includes(quote)) codes.add(quote);
      if (!currencies.includes(base) && !currencies.includes(quote)) codes.add("USD");
    }
    return calendarReply(await getOfficialCalendar(), [...codes], question, sk);
  }

  const analysis = await buildMarketAnalysisSafe();
  if (!analysis.fundament.length)
    return sk
      ? "Trhové dáta sa nepodarilo načítať. Skús otázku o chvíľu zopakovať."
      : "Market data could not be loaded. Try your question again in a moment.";

  const rows = current.symbols.flatMap((symbol) => {
    const row = analysis.fundament.find((item) => item.pair === symbol);
    return row ? [row] : [];
  });
  if (!rows.length && (intent.compare || current.currencies.length)) {
    const matches = analysis.fundament.filter(
      (row) =>
        row.category === "Forex" &&
        (!current.currencies.length ||
          current.currencies.some((code) => row.pair.startsWith(code) || row.pair.endsWith(code))),
    );
    const weakest = /\b(weakest|najslabs\w*)\b/.test(question);
    rows.push(
      ...matches
        .sort((a, b) => (weakest ? a.score - b.score : Math.abs(b.score) - Math.abs(a.score)))
        .slice(0, 3),
    );
  }
  if (!rows.length)
    return sk
      ? "Pre tento trh momentálne nemám v analýze dostupné údaje."
      : "The analysis has no available data for that market.";

  return [
    ...rows.map((row) => instrumentReply(row, analysis, intent, sk)),
    sk
      ? "Zdroj: posledný dostupný prehľad MARKETMIND."
      : "Source: latest available MARKETMIND snapshot.",
  ].join("\n\n");
}
