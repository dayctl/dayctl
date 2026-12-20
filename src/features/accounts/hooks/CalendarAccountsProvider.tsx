import { createContext, useContext } from "react";
import type { ReactNode } from "react";

import type { CalendarAccountsController } from "../account.types";
import type { AccountRepository } from "../accountRepository";
import { useCalendarAccounts } from "./useCalendarAccounts";

const CalendarAccountsContext = createContext<CalendarAccountsController | null>(null);

export function CalendarAccountsProvider({
  repository,
  children,
}: {
  repository: AccountRepository;
  children: ReactNode;
}) {
  const controller = useCalendarAccounts(repository);
  return (
    <CalendarAccountsContext.Provider value={controller}>
      {children}
    </CalendarAccountsContext.Provider>
  );
}

export function useCalendarAccountsController() {
  const controller = useContext(CalendarAccountsContext);
  if (!controller) throw new Error("CalendarAccountsProvider is missing.");
  return controller;
}

export function useOptionalCalendarAccounts() {
  return useContext(CalendarAccountsContext);
}
