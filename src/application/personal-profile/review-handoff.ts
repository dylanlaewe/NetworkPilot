/** Reference matcher for the Personal offline review packet. Application records belong to the consumer. */
export type ApplicationReference = {
  employerDomain: string;
  source: string;
  role: string;
} & (
  { receiptId: string; requisitionId?: string } |
  { receiptId?: never; requisitionId: string }
);

const roleLabel = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function matchReviewApplication<T extends ApplicationReference>(
  target: ApplicationReference, applications: readonly T[],
): T | undefined {
  const { employerDomain, source, role, receiptId, requisitionId } = target;
  if (!employerDomain.trim() || !source.trim() || !roleLabel(role) || (!receiptId && !requisitionId) ||
      (receiptId !== undefined && !receiptId.trim()) || (requisitionId !== undefined && !requisitionId.trim())) return;
  const matches = applications.filter(application =>
    application.employerDomain === employerDomain && application.source === source &&
    (receiptId !== undefined ? application.receiptId === receiptId : application.requisitionId === requisitionId));
  if (matches.length !== 1) return;
  const [match] = matches;
  if ((requisitionId !== undefined && match.requisitionId !== requisitionId) ||
      roleLabel(match.role) !== roleLabel(role)) return;
  return match;
}
