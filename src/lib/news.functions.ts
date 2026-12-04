import { requireMarketmindAccess } from "./access-middleware";
import { createServerFn } from "@tanstack/react-start";

export const getNewsFeed = createServerFn({ method: "GET" })
  .middleware([requireMarketmindAccess])
  .handler(async () => {
    const { getOfficialCalendar } = await import("./economic-calendar.server");
    const official = await getOfficialCalendar();
    return { ...official, updatedAt: new Date().toISOString() };
  });
