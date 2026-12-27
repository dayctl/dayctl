import { TriangleAlert } from "lucide-react";

import { usePreferences } from "../preferences/PreferencesProvider";
import { Button } from "../../design-system/components";

export function ConfigurationNotice() {
  const { error, unsaved, reveal } = usePreferences().configuration;

  if (!error || !unsaved) return null;

  return (
    <aside
      className="ds-popover fixed right-4 bottom-12 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 p-3"
      aria-label="Unsaved settings"
    >
      <div className="flex items-start gap-3" role="alert">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />

        <div className="min-w-0">
          <p className="m-0 text-sm font-medium text-primary">Settings changes are not saved</p>
          <p className="mt-1 mb-0 text-xs text-secondary">
            dayctl can’t write its configuration file. Your changes are saved once the file is
            fixed, and are lost if you quit before that.
          </p>
        </div>
      </div>

      <div className="flex justify-end">
        <Button size="compact" variant="quiet" onClick={() => void reveal().catch(() => undefined)}>
          Show file
        </Button>
      </div>
    </aside>
  );
}
