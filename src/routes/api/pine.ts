import { createFileRoute } from "@tanstack/react-router";
import { handlePine } from "@/lib/pine.server";
export const Route = createFileRoute("/api/pine")({
  server: { handlers: { POST: ({ request }) => handlePine(request) } },
});
