import { ArrowUpRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";

import { workspaceGroups } from "@/components/app-sidebar";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { DialogTitle } from "@/components/ui/dialog";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function WorkspaceNav() {
  const [open, setOpen] = useState(false);
  const [shortcut, setShortcut] = useState("Ctrl K");
  const path = useRouterState({ select: (state) => state.location.pathname.replace(/\/$/, "") });
  const navigate = useNavigate();
  const group = workspaceGroups.find(({ items }) => items.some(({ url }) => url === path));
  const active = group?.items.find(({ url }) => url === path);

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘ K");
    const handleKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== "k")
        return;
      event.preventDefault();
      if (!event.repeat) setOpen((value) => !value);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur-md sm:gap-4 sm:px-5">
      <SidebarTrigger aria-label="Toggle navigation" />
      {active && (
        <div className="flex min-w-0 items-center gap-2 text-sm" aria-label="Current page">
          <span className="hidden text-muted-foreground lg:inline">{group?.title}</span>
          <span className="hidden text-muted-foreground/60 lg:inline" aria-hidden="true">
            /
          </span>
          <span className="truncate font-medium">{active.title}</span>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        className="ml-auto flex h-8 shrink-0 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
      >
        <Search className="size-3.5" />
        <span>Find a tool</span>
        <kbd className="ml-3 hidden rounded border border-border px-1 font-mono text-[10px] sm:inline">
          {shortcut}
        </kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <DialogTitle className="sr-only">Find a MARKETMIND tool</DialogTitle>
        <CommandInput placeholder="Search analysis, charts, backtesting…" />
        <CommandList>
          <CommandEmpty>No tools match your search.</CommandEmpty>
          {workspaceGroups.map(({ title, items }) => (
            <CommandGroup key={title} heading={title}>
              {items.map(({ url, title: label, icon: Icon }) => (
                <CommandItem
                  key={url}
                  value={`${label} ${title}`}
                  onSelect={() => {
                    setOpen(false);
                    void navigate({ to: url });
                  }}
                >
                  <Icon className="text-primary" />
                  <span>{label}</span>
                  <ArrowUpRight className="ml-auto text-muted-foreground" />
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </header>
  );
}
