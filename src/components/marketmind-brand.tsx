import { Link } from "@tanstack/react-router";

export function MarketmindBrand() {
  return (
    <Link
      to="/"
      aria-label="MARKETMIND home"
      className="inline-flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span className="size-9 shrink-0 overflow-hidden rounded-lg" aria-hidden="true">
        <img
          src="/marketmind-logo.webp"
          alt=""
          width={36}
          height={36}
          className="size-full scale-150"
        />
      </span>
      <span className="truncate font-display text-sm font-bold tracking-[0.12em] group-data-[collapsible=icon]:hidden">
        MARKETMIND
      </span>
    </Link>
  );
}
