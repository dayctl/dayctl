import type { SearchDialogProps } from "./searchDialog.types";

export function SearchDialogStatus({
  loading,
  error,
  notice,
  empty,
}: Pick<SearchDialogProps, "loading" | "error" | "notice"> & { empty: string | null }) {
  const messages = [
    loading && "Loading local events…",
    error,
    notice,
    !loading && !error && !notice && empty,
  ].filter(Boolean);

  return messages.map((message) => (
    <div key={String(message)} role="status" className="search-dialog__empty">
      {message}
    </div>
  ));
}
