/**
 * The cap of own companies per account (38.1): the administration sets it,
 * valid_owned_spaces_cap() checks the same range, owned_spaces_cap() reads it
 * (10 without a value). The account's own space counts.
 */
export const OWNED_SPACES_CAP_DEFAULT = 10;
export const OWNED_SPACES_CAP_MIN = 1;
export const OWNED_SPACES_CAP_MAX = 100;

export function validOwnedSpacesCap(value: number): boolean {
  return Number.isInteger(value) && value >= OWNED_SPACES_CAP_MIN && value <= OWNED_SPACES_CAP_MAX;
}
