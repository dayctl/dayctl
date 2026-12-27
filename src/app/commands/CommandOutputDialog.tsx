import { Dialog } from "../../design-system/components";
import type { CommandOutput } from "./command.types";

interface CommandOutputDialogProps {
  output: CommandOutput | null;
  onClose: () => void;
}

export function CommandOutputDialog({ output, onClose }: CommandOutputDialogProps) {
  return (
    <Dialog
      open={output !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={output?.title ?? ""}
      description={output?.description ?? ""}
      wide
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        document.getElementById("main-content")?.focus({ preventScroll: true });
      }}
    >
      {output && output.rows.length > 0 && (
        <dl className="m-0 mb-4 grid max-h-[50dvh] grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1.5 overflow-y-auto text-sm">
          {output.rows.map(({ term, detail }, index) => (
            <div key={index} className="col-span-2 grid grid-cols-subgrid">
              <dt className="min-w-0 font-medium break-words text-primary">{term}</dt>
              <dd className="m-0 min-w-0 break-words text-secondary select-text">{detail}</dd>
            </div>
          ))}
        </dl>
      )}
    </Dialog>
  );
}
