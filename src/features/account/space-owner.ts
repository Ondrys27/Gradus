import type { Db } from "@/lib/ops";

/**
 * Whether the signed-in account owns `spaceId` (38.1): its own space, or a
 * company it added (owner through a membership, is_space_owner() in the
 * database). "Am I the owner here" never means `spaceId === userId` any more;
 * that is only the account's own, original space.
 */
export async function ownsSpace(db: Pick<Db, "rpc">, userId: string, spaceId: string): Promise<boolean> {
  if (spaceId === userId) return true;
  const { data, error } = await db.rpc("is_space_owner", { _space: spaceId });
  if (error) throw error;
  return data === true;
}
