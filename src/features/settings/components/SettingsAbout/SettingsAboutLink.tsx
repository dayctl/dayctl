import { ArrowUpRight } from "lucide-react";

import { PROJECT_LINKS, openProjectLink } from "../../../../platform/tauri/projectLinks";
import type { ProjectPage } from "../../../../platform/tauri/projectLinks";
import { SETTINGS_SEARCH_BY_ID } from "../../search/settingsSearchCatalog";
import type { SettingsSearchId } from "../../search/settingsSearchIds";

interface SettingsAboutLinkProps {
  id: SettingsSearchId;
  page: ProjectPage;
}

export function SettingsAboutLink({ id, page }: SettingsAboutLinkProps) {
  return (
    <a
      id={id}
      className="settings-action no-underline"
      href={PROJECT_LINKS[page]}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(event) => void openProjectLink(event, page)}
    >
      <span>{SETTINGS_SEARCH_BY_ID[id].label}</span>
      <ArrowUpRight className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
    </a>
  );
}
