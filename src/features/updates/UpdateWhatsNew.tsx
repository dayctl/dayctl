import * as Popover from "@radix-ui/react-popover";

import { Button } from "../../design-system/components";
import type { ChangelogEntry } from "../changelog/changelog.types";

interface UpdateWhatsNewProps {
  version: string;
  notes: readonly ChangelogEntry[] | string;
}

export function UpdateWhatsNew({ version, notes }: UpdateWhatsNewProps) {
  const types = typeof notes === "string" ? [] : [...new Set(notes.map((entry) => entry.type))];

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button size="compact" variant="quiet">
          What’s new
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="ds-popover update-notes"
          side="top"
          sideOffset={18}
          collisionPadding={16}
          aria-label={`What’s new in ${version}`}
          data-keyboard-isolated
        >
          <h2 className="update-notes__title">What’s new in {version}</h2>
          <div className="update-notes__body" tabIndex={0} role="group" aria-label="Release notes">
            {typeof notes === "string" ? (
              <p className="update-notes__text">{notes}</p>
            ) : (
              types.map((type) => (
                <section key={type}>
                  <h3 className="update-notes__type">{type}</h3>
                  <ul className="update-notes__list">
                    {notes
                      .filter((entry) => entry.type === type)
                      .map((entry) => (
                        <li key={entry.description}>{entry.description.replace(/`/g, "")}</li>
                      ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
