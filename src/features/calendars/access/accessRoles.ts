import type { AccessRule, GrantedRole } from "../calendar.types";

export const ACCESS_ROLES: readonly { value: GrantedRole; label: string }[] = [
  { value: "freeBusyReader", label: "See availability" },
  { value: "reader", label: "Can view" },
  { value: "writer", label: "Can edit" },
  { value: "owner", label: "Can manage" },
];

export const getRoleLabel = (role: string) =>
  ACCESS_ROLES.find(({ value }) => value === role)?.label ?? "Other access";

export function getRuleName({ kind, address }: AccessRule): string {
  if (address) return address;
  return kind === "everyone" ? "Anyone" : "Unknown person";
}

export function findRule(rules: readonly AccessRule[], address: string): AccessRule | undefined {
  return rules.find((rule) => rule.address?.toLowerCase() === address.toLowerCase());
}
