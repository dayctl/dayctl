import { createContext } from "react";

export const CalendarTaskToggleContext = createContext<(ids: readonly string[]) => void>(() => {});
