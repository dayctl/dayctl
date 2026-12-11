import type { CalendarAccount, CalendarProviderInfo, GoogleSetupStatus } from "../account.types";
import type { AccountRepository } from "../accountRepository";

export function loadAccountSnapshot(
  repository: AccountRepository,
): Promise<[CalendarAccount[], GoogleSetupStatus, CalendarProviderInfo[]]> {
  return Promise.all([repository.list(), repository.setupStatus(), repository.providerInfo()]);
}
