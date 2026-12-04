import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

const publicPages = ["/", "/cennik"];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const site = new URL(process.env["MARKETMIND_ORIGIN"] || request.url);
        const urls = publicPages.map((path) => {
          const loc = new URL(path, site.origin).href;
          return `  <url><loc>${loc}</loc></url>`;
        });
        return new Response(
          [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
            ...urls,
            "</urlset>",
          ].join("\n"),
          {
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=3600",
            },
          },
        );
      },
    },
  },
});
