import { calendarDay, type CalendarEvent } from "./economic-calendar";

export function releaseIndicator(question: string) {
  if (/\b(cpi|inflaci\w*|consumer price index)\b/.test(question)) return "cpi";
  if (/\b(unemployment|nezamestnan\w*)\b/.test(question)) return "jobs";
  return null;
}

type Indicator = NonNullable<ReturnType<typeof releaseIndicator>>;
type Subject = { symbols: string[]; currencies: string[] };

const numberAfter = (text: string, label: string) => {
  const match = new RegExp(`(?:${label})\\s*[:=]?\\s*([+-]?\\d+(?:[.,]\\d+)?)\\s*%`).exec(text);
  return match ? Number(match[1].replace(",", ".")) : null;
};
const format = (value: number, sk: boolean) => `${value.toLocaleString(sk ? "sk-SK" : "en-GB")}%`;

export function explainRelease(
  indicator: Indicator,
  question: string,
  subject: Subject,
  events: CalendarEvent[],
  now: Date,
  sk: boolean,
) {
  const currency =
    subject.currencies[0] ?? (/\b(eurozona|eurozone|hicp)\b/.test(question) ? "EUR" : "USD");
  const pair = subject.symbols[0] ?? currency;
  const title = indicator === "cpi" ? "CPI" : sk ? "Miera nezamestnanosti" : "Unemployment rate";
  const variant = /\b(core|jadrov\w*|yoy|year.over.year|medziroc\w*|hicp)\b/.test(question);
  const event = events
    .filter(
      (item) =>
        item.country === currency &&
        (!/\b(dnes|today)\b/.test(question) || item.eventDay === calendarDay(now)) &&
        (indicator === "cpi" ? /^Consumer Price Index\b/i : /^Employment Situation\b/i).test(
          item.title,
        ),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .find(
      (item) =>
        item.actual &&
        (item.timeConfirmed
          ? Date.parse(item.date) <= now.getTime()
          : item.eventDay < calendarDay(now)),
    );
  const supplied = numberAfter(question, "actual|skutocnost|skutocn\\w*|vyslo|vysledok");
  const expected = numberAfter(question, "forecast|expected|consensus|konsenzus|odhad|ocakav\\w*");
  const observed =
    !variant && event && /^[-+]?\d+(?:\.\d+)?%$/.test(event.actual)
      ? Number(event.actual.slice(0, -1))
      : null;
  const actual = supplied ?? observed;
  const isDefinition = /\b(co je|co znamena|what is|what does)\b/.test(question);
  if (isDefinition && !subject.symbols.length && !subject.currencies.length && supplied === null) {
    return indicator === "cpi"
      ? sk
        ? "CPI meria zmenu cien spotrebného koša. Pre reakciu trhu je dôležité, ako sa výsledok odchýlil od očakávaní. Pri porovnaní používaj rovnaký ukazovateľ, napríklad celkové CPI medzimesačne."
        : "CPI measures the change in consumer prices. For market interpretation, compare the release with expectations for the same measure, such as headline month-over-month CPI."
      : sk
        ? "Miera nezamestnanosti je podiel nezamestnaných v pracovnej sile. Trh ju zvykne čítať spolu s tvorbou pracovných miest a mzdami."
        : "The unemployment rate measures the share of the labour force that is unemployed. Markets often read it alongside job creation and wages.";
  }
  const lines = [`**${title} · ${currency} → ${pair}**`];
  if (actual !== null) {
    if (supplied !== null)
      lines.push(
        sk
          ? `Výsledok podľa tvojho zadania je **${format(actual, sk)}**.`
          : `The actual you supplied is **${format(actual, sk)}**.`,
      );
    else if (event)
      lines.push(
        sk
          ? `Oficiálny výsledok je **${format(actual, sk)}** (${event.referencePeriod ?? event.eventDay})${event.previous ? `, predtým **${event.previous}**` : ""}. [Zdroj](${event.releaseUrl ?? event.sourceUrl})`
          : `The official actual is **${format(actual, sk)}** (${event.referencePeriod ?? event.eventDay})${event.previous ? `, previously **${event.previous}**` : ""}. [Source](${event.releaseUrl ?? event.sourceUrl})`,
      );
  } else
    lines.push(
      sk
        ? "Pre tento ukazovateľ nemám potvrdenú hodnotu. Môžeš mi ju napísať."
        : "I don’t have a confirmed reading for this measure. You can provide it in the chat.",
    );

  const base = pair.slice(0, 3);
  const quote = pair.slice(3);
  const same = pair === currency || base === currency;
  const fx =
    /^[A-Z]{6}$/.test(pair) &&
    /^[A-Z]{3}$/.test(quote) &&
    ["XAU", "XAG", "BTC", "ETH", "SOL"].every((code) => base !== code);
  const usdAsset =
    currency === "USD" &&
    /^(XAUUSD|XAGUSD|BTCUSD|ETHUSD|SOLUSD|US100|US30|US500|SPX|NDX|DJI)/.test(pair);
  const directional = pair === currency || (fx && (same || quote === currency)) || usdAsset;
  const direction = (currencyStrengthens: boolean) =>
    directional ? (same === currencyStrengthens ? "bullish" : "bearish") : null;
  const reaction = (up: boolean) => {
    const bias = direction(up);
    return sk
      ? `${currency} môže ${up ? "posilniť" : "oslabiť"}${bias ? `, čo by bolo **${bias} pre ${pair}**` : ""}.`
      : `${currency} could ${up ? "strengthen" : "weaken"}${bias ? `, a potentially **${bias} signal for ${pair}**` : ""}.`;
  };
  if (actual !== null && expected !== null) {
    const diff = actual - expected;
    lines.push(
      sk
        ? `Očakávanie podľa tvojho zadania je **${format(expected, sk)}**.`
        : `Your supplied expectation is **${format(expected, sk)}**.`,
    );
    lines.push(
      Math.abs(diff) < 1e-8
        ? sk
          ? "Výsledok je v súlade s očakávaním. Z tohto čísla samotného nevyplýva jasný smer."
          : "The result is in line with expectations, which gives no clear directional signal on its own."
        : `${sk ? (diff > 0 ? "Výsledok je nad očakávaním." : "Výsledok je pod očakávaním.") : diff > 0 ? "The result is above expectations." : "The result is below expectations."} ${reaction(diff > 0 === (indicator === "cpi"))}`,
    );
  } else {
    lines.push(
      sk
        ? "Bez trhového konsenzu pre rovnaký ukazovateľ neviem potvrdiť, či výsledok trh prekvapil. Predchádzajúca hodnota ani odhad z News konsenzus nenahrádzajú."
        : "I need market consensus for the same measure to tell whether the result surprised the market. The previous reading and the News baseline are separate values.",
    );
    lines.push(
      `- **${sk ? "Nad očakávaniami" : "Above expectations"}:** ${reaction(indicator === "cpi")}\n- **${sk ? "Pod očakávaniami" : "Below expectations"}:** ${reaction(indicator !== "cpi")}`,
    );
  }
  lines.push(
    indicator === "cpi"
      ? sk
        ? "Tento scenár závisí od toho, či sa po správe zmenia očakávania úrokových sadzieb. Pri USD porovnaj reakciu dolára a amerických výnosov."
        : "This scenario depends on whether the release changes rate expectations. For USD, watch the dollar and Treasury yield reaction."
      : sk
        ? "Pri nezamestnanosti si pozri aj tvorbu pracovných miest a mzdy. Tieto údaje môžu smer reakcie zmeniť."
        : "Check payrolls and wages alongside unemployment. Those figures can change the market reaction.",
  );
  return lines.join("\n\n");
}
