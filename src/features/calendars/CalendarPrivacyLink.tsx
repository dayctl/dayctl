import { PROJECT_LINKS, openProjectLink } from "../../platform/tauri/projectLinks";

export function CalendarPrivacyLink() {
  return (
    <a
      className="w-fit text-primary underline underline-offset-2"
      href={PROJECT_LINKS.privacy}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(event) => void openProjectLink(event, "privacy")}
    >
      Privacy Policy
    </a>
  );
}
