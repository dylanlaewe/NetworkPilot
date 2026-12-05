export function personalApolloStatus(code?: string) {
  if (!code) return null;
  const messages: Record<string, string> = {
    verified: "Verified work email added. Open the candidate to review draft eligibility.",
    "details-updated": "Verified contacts are ready below.",
    "personal-apollo-no-verified-results": "Apollo did not return any new results with both a full name and a verified work email.",
    "personal-apollo-no-new-lookups": "There are no new matches eligible for verification on this page.",
    "personal-apollo-lookup-preflight-required": "Check the included-credit requirements before verifying work emails.",
    "personal-apollo-lookup-count-invalid": "Choose between 1 and 5 people to verify.",
    "personal-apollo-draft-recipient-unverified": "This result needs a full name and verified work email before you can create a draft.",
    "personal-apollo-filters-invalid": "Enter at least one job title and check the length of the search filters.",
    "personal-apollo-industry-unsupported": "Apollo rejected one or more industry names. Use the exact Apollo industry names or remove the industry filters and try again.",
    "personal-apollo-group-not-run": "Search paused before this group. Resolve the Apollo error above, then search this group again.",
    "personal-apollo-group-required": "Select at least one group in Who do you want to meet?",
    "balance-updated": "Apollo credit balance refreshed.",
    "provider-authentication-failed": "Apollo could not authenticate the existing key.",
    "provider-authorization-failed": "Apollo denied this endpoint. The key scope or account plan may not allow it.",
    "provider-rate-limited": "Apollo rate-limited this request. Wait before trying again. The rate limit is separate from credits.",
    "personal-apollo-rate-limited": "Apollo’s rate-limit wait is still active for this endpoint.",
    "personal-apollo-key-unavailable": "The existing Personal Apollo key is unavailable or disabled.",
    "personal-apollo-history-unavailable": "Personal contact and suppression history is unavailable. The request was stopped.",
    "personal-apollo-no-included-credits": "Apollo did not report an available lead credit. No enrichment was requested.",
    "personal-apollo-included-only-unverified": "Confirm included-only billing in Apollo usage before requesting enrichment.",
    "personal-apollo-work-email-unverified": "Apollo returned no trustworthy verified work address. The result cannot be used to send.",
    "personal-apollo-enrichment-already-attempted": "This person already had an enrichment request. Check Apollo usage before any manual follow-up.",
    "personal-apollo-enrichment-in-progress-or-uncertain": "An enrichment is active or needs reconciliation. Check Apollo usage.",
    "personal-apollo-enrichment-reconciliation-required": "An earlier work-email request has unknown cost or exceeded the expected charge. Check Apollo usage before further enrichment.",
    "personal-apollo-contact-blocked": "Existing contact history, suppression, or employer controls blocked this person.",
    "personal-apollo-employer-evidence-required": "This result lacks the employer evidence required by your search filters.",
    "personal-apollo-employment-changed": "The enrichment changed the employer or role evidence. No candidate was added.",
    "personal-apollo-early-career-unverified": "Apollo People Search does not verify early-career status. Clear Early-career only to browse this goal.",
  };
  return messages[code] ?? "Apollo did not complete this operation. Check Apollo usage for the recorded outcome.";
}
