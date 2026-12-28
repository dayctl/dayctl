import type { ConfigurationFileController } from "../../../../app/configuration/configurationFile.types";
import { Button } from "../../../../design-system/components";
import { SettingsSection } from "../SettingsSection";

export function SettingsConfigurationStatus({
  configuration: { error, issues, recovered, unsaved, resetKey },
}: {
  configuration: ConfigurationFileController;
}) {
  if (!error && issues.length === 0) {
    return (
      <p role="status" className="settings-notice">
        {unsaved ? "Saving changes…" : "All changes are saved."}
      </p>
    );
  }

  return (
    <SettingsSection title="Needs attention">
      {error && (
        <div className="settings-issue" role="alert">
          <p className="settings-issue__message">{error.message}</p>
          <p className="settings-field__description">
            {recovered && "Using the last valid settings. "}
            {unsaved
              ? "Your changes are not saved. They are lost if you quit before the file is fixed."
              : "Changes can’t be saved until the file is fixed."}
          </p>
        </div>
      )}
      {issues.length > 0 && (
        <ul aria-label="Settings that need attention" className="settings-issues">
          {issues.map(({ path, message }) => (
            <li key={path.join("\n")} className="settings-issue" data-action>
              <span className="settings-issue__message">{message}</span>
              <Button
                size="compact"
                aria-label={`Use the default for ${path.join(".")}`}
                onClick={() => resetKey(path)}
              >
                Use default
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
