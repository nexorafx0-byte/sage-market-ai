import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { syncOfficialCalendar } from "@/lib/economic-calendar.server";

export const Route = createFileRoute("/api/economic-calendar-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = await authenticateCronRequest(request);
        if (unauthorized) return unauthorized;
        try {
          const result = await syncOfficialCalendar();
          return Response.json(result, { status: result.failed.length ? 503 : 200 });
        } catch (error) {
          console.error("Economic calendar sync failed", error);
          return Response.json({ error: "Calendar synchronization failed." }, { status: 500 });
        }
      },
    },
  },
});
