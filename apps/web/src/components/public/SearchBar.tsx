'use client';

export function SearchBar({
  id = 'site-search',
  defaultQuery = '',
  onSearch,
}: {
  id?: string;
  defaultQuery?: string;
  onSearch?: () => void;
}) {
  return (
    <form
      role="search"
      action="/search"
      onSubmit={onSearch}
      className="flex w-full min-w-0 items-center rounded-full border border-line-soft bg-surface focus-within:border-brand"
    >
      <label htmlFor={id} className="sr-only">
        Search articles
      </label>
      <input
        id={id}
        name="q"
        type="search"
        required
        maxLength={100}
        defaultValue={defaultQuery}
        placeholder="Search articles…"
        className="min-h-11 w-full min-w-0 rounded-full bg-transparent pr-1 pl-4 text-sm text-fg placeholder:text-fg-muted focus:outline-none"
      />
      <button
        type="submit"
        aria-label="Submit search"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand-strong hover:bg-ok/15"
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 5 5" />
        </svg>
      </button>
    </form>
  );
}
