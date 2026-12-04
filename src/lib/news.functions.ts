import { createServerFn } from "@tanstack/react-start";

import { fetchNews } from "./news.server";

export const getNewsFeed = createServerFn({ method: "GET" }).handler(async () => {
  const { getOfficialCalendar } = await import("./economic-calendar.server");
  const [official, news] = await Promise.all([getOfficialCalendar(), fetchNews()]);
  return { ...official, news, updatedAt: new Date().toISOString() };
});
