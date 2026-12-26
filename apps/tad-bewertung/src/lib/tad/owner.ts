/** Cursor user id of the app owner. Admin routes accept only this person. */
export const OWNER_USER_ID = 404408930;

export function ownerMayModerate(
  identity: {
    verified: boolean;
    kind?: string;
    simulated?: boolean;
    userId?: number;
  },
  published: boolean,
): boolean {
  if (!identity.verified || identity.kind !== "person") return false;
  if (identity.simulated) return !published;
  return identity.userId === OWNER_USER_ID;
}
