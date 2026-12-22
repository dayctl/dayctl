export function assertReleaseMetadata({ release, metadata, tag, version, notes }) {
  if (release.draft !== true || release.tag_name !== tag || release.body?.trim() !== notes.trim()) {
    throw new Error("Draft release body does not match changelog entries.");
  }

  if (metadata.version !== version || metadata.notes?.trim() !== notes.trim()) {
    throw new Error("Updater metadata does not match release version and changelog entries.");
  }
}
