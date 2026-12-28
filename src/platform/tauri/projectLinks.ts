import type { MouseEvent } from "react";
import { invoke } from "@tauri-apps/api/core";

export const PROJECT_LINKS = {
  website: "https://dayctl.github.io/web/",
  privacy: "https://dayctl.github.io/web/privacy/",
  repository: "https://github.com/dayctl/dayctl",
} as const;

export type ProjectPage = keyof typeof PROJECT_LINKS;

export async function openProjectLink(event: MouseEvent, page: ProjectPage): Promise<void> {
  event.preventDefault();

  try {
    await invoke("open_project_page", { page });
  } catch {
    window.open(PROJECT_LINKS[page], "_blank", "noopener,noreferrer");
  }
}
