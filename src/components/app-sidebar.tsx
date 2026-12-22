import { paidTools, usePlan } from "@/components/paid-tool";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Brain,
  LockKeyhole,
  CodeXml,
  BookOpen,
  ListChecks,
  ScanLine,
  ShieldCheck,
  Tags,
  FlaskConical,
  MessageSquareText,
  CandlestickChart,
  Newspaper,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

import { MarketmindBrand } from "@/components/marketmind-brand";

const analysisItems = [
  { title: "AI market analysis", url: "/analyza", icon: Brain },
  { title: "Charts", url: "/grafy", icon: CandlestickChart },
  { title: "News", url: "/news", icon: Newspaper },
  { title: "AI chat", url: "/ai-chat", icon: MessageSquareText },
];

const tradingItems = [
  { title: "AI Indicator Builder", url: "/indicator-builder", icon: CodeXml },
  { title: "AI Setup Scanner", url: "/setup-scanner", icon: ScanLine },
  { title: "Trade Checklist", url: "/checklist", icon: ListChecks },
  { title: "Journal", url: "/journal", icon: BookOpen },
  { title: "Backtesting Lab", url: "/backtesting", icon: FlaskConical },
  { title: "Risk manager", url: "/risk", icon: ShieldCheck },
  { title: "Pricing", url: "/cennik", icon: Tags },
];

export const workspaceGroups = [
  { title: "Analysis", items: analysisItems },
  { title: "Trading", items: tradingItems },
] as const;

export function AppSidebar() {
  const plan = usePlan();
  const pathname = useRouterState({ select: (r) => r.location.pathname.replace(/\/$/, "") });

  const renderItems = (items: typeof analysisItems) => (
    <SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.url}>
          <SidebarMenuButton
            asChild
            isActive={pathname === item.url}
            tooltip={item.title}
            className="h-9 gap-2.5 rounded-md data-[active=true]:bg-primary/10 data-[active=true]:text-primary"
          >
            <Link
              to={item.url}
              aria-current={pathname === item.url ? "page" : undefined}
              aria-label={item.title}
              className="flex items-center gap-2"
            >
              <item.icon className="size-4 shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
              {plan !== "paid" && plan !== "loading" && paidTools.has(item.url) && (
                <LockKeyhole aria-label="Paid plan required" className="ml-auto size-3.5 text-muted-foreground group-data-[collapsible=icon]:hidden" />
              )}
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border p-3 group-data-[collapsible=icon]:px-1.5">
        <MarketmindBrand />
      </SidebarHeader>
      <SidebarContent className="gap-1 pt-2">
        {workspaceGroups.map(({ title, items }) => (
          <SidebarGroup key={title}>
            <SidebarGroupLabel className="font-mono text-[10px] uppercase tracking-[0.13em]">
              {title}
            </SidebarGroupLabel>
            <SidebarGroupContent>{renderItems(items)}</SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}
