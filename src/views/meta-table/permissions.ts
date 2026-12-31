import { hasPerms } from "@/utils/auth";

export type MetaAction =
  "list" | "add" | "edit" | "remove" | "import" | "export";

export function hasMetaPermission(
  tableCode: string,
  action: MetaAction
): boolean {
  return (
    /^[a-z][a-z0-9_]{0,63}$/.test(tableCode) &&
    (hasPerms(`${tableCode}:${action}`) || hasPerms(`${tableCode}:*`))
  );
}
