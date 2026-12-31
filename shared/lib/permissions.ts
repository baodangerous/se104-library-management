import type { UserRole } from "../types/library";

// A matrix grant cannot turn a reader into staff or delegate control of the matrix.
export function mayGrant(role: UserRole, code: string): boolean {
  if (role === "ADMIN") return true;
  if (role === "READER") return code === "CATALOG_VIEW" || code === "ACQ_REQUEST";
  if (role === "LIBRARIAN") return code !== "ACCOUNT_MANAGE" && code !== "BACKUP_MANAGE";
  return true;
}
