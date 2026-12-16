import { PricingPlans } from "@/components/pricing-plans";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-shell";

const description =
  "Free forever with 3 daily instrument opens. Monthly €39, Yearly €429 or Lifetime €1,997.";
export const Route = createFileRoute("/cennik")({
  head: () => ({
    meta: [
      { title: "Pricing — MARKETMIND" },
      { name: "description", content: description },
      { property: "og:title", content: "Pricing — MARKETMIND" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PricingPage,
});

function PricingPage() {
  return (
    <>
      <PageHeader
        title="Pricing"
        subtitle="Free forever with 3 AI analyses per day. All paid plans include full access."
      />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <PricingPlans />
      </div>
    </>
  );
}
