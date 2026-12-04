import { Link } from "@tanstack/react-router";

export function MarketmindBrand() {
  return (
    <Link
      to="/"
      aria-label="MARKETMIND home"
      className="inline-flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span
        className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary"
        aria-hidden="true"
      >
        <span className="flex items-center gap-[3px]">
          <span className="h-[13px] w-[3px] rounded-sm bg-primary-foreground" />
          <span className="mb-[5px] h-[19px] w-[3px] rounded-sm bg-primary-foreground" />
          <span className="mt-[4px] h-[12px] w-[3px] rounded-sm bg-primary-foreground" />
          <span className="mb-[6px] h-[15px] w-[3px] rounded-sm bg-primary-foreground" />
        </span>
      </span>
      <span className="truncate font-display text-sm font-bold tracking-[0.12em] group-data-[collapsible=icon]:hidden">
        MARKETMIND
      </span>
    </Link>
  );
}
