import { createServerFn } from "@tanstack/react-start";

export const getNewsFeed = createServerFn({ method: "GET" }).handler(async () => {
  const { getOfficialCalendar } = await import("./economic-calendar.server");
  const official = await getOfficialCalendar();
  return { ...official, updatedAt: new Date().toISOString() };
});
