"use client";

import Link from "next/link";
import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useFormStatus } from "react-dom";
import { saveLivePersonalDraftEdit } from "@/app/personal-apollo-actions";
import type { PersonalDraftChoice, PersonalDraftEdit } from "@/application/personal-profile/draft-copy";
import { DraftAIEditControl, type DraftEditModel } from "./draft-ai-edit";
import { PersonalDraftIntentControl } from "./personal-draft-intent";
import {
  confirmAlreadySent,
  approveAndCreateGmailDraft,
  createGmailDraft,
  generateMoreDraftsInline,
  permanentlyExcludeDraft,
  reconcileGmailSendStatus,
  replaceDraft,
  resolveBucketCorrection,
  sendDraft,
  skipDraft,
} from "@/app/today/actions";
import {
  initialDraftAdditionActionState,
  type DraftAdditionActionState,
} from "./draft-addition-state";
import {
  workspacePrimaryBlockReason,
  type WorkspaceDraft,
  type WorkspaceDraftState,
  type WorkspaceResume,
} from "./workspace-data";
import {
  RecipientBucketNavigation,
  type BucketNavigationData,
  type BucketSelection,
} from "@/app/recipient-bucket-navigation";
import { hasResumeAttachmentClaim } from "@/application/resumes/attachment-claims";
import { NetworkNavigation } from "@/app/network-command-shell";
import { Icon } from "@/app/ui/glyph";
import styles from "./drafts-workspace.module.css";
import transactionStyles from "@/app/transactional-surface.module.css";
import {
  closeDetailsOnEscape,
  useDismissibleLayer,
  useOwnedScrollState,
} from "@/app/use-transactional-surface";

const stateOrder: WorkspaceDraftState[] = [
  "ready",
  "approved",
  "gmail-draft-created",
  "needs-send-verification",
];
const stateLabels: Record<WorkspaceDraftState, string> = {
  ready: "Drafts",
  approved: "Ready to send",
  "gmail-draft-created": "Ready to send",
  "needs-send-verification": "Needs verification",
};
const actionLabels: Record<WorkspaceDraftState, string> = {
  ready: "Send",
  approved: "Send",
  "gmail-draft-created": "Send",
  "needs-send-verification": "Resolve send status",
};
const queueGroups: {
  key: string;
  label: string;
  states: WorkspaceDraftState[];
}[] = [
  { key: "drafts", label: "Drafts", states: ["ready"] },
  {
    key: "ready-to-send",
    label: "Ready to send",
    states: ["approved", "gmail-draft-created"],
  },
  {
    key: "needs-verification",
    label: "Needs verification",
    states: ["needs-send-verification"],
  },
];

type Feedback = {
  tone: "success" | "caution" | "error";
  message: string;
} | null;
type DraftEdit = {
  subject: string;
  body: string;
  resumeId: string;
  continueWithoutAttachment: boolean;
  choice?: PersonalDraftChoice;
  baseRevision?: string;
};
function sameDraftEdit(left: PersonalDraftEdit, right: PersonalDraftEdit) {
  return left.subject === right.subject && left.body.replace(/\r\n?/g, "\n") === right.body.replace(/\r\n?/g, "\n") &&
    (left.resumeId || "") === (right.resumeId || "") &&
    Boolean(left.continueWithoutAttachment) === Boolean(right.continueWithoutAttachment) &&
    left.choice?.intent === right.choice?.intent && left.choice?.ask === right.choice?.ask &&
    (left.choice?.targetRole || "") === (right.choice?.targetRole || "");
}
const draftEditsKey = "networkpilot.draft-edits.v1";
const savedDraftEditsKey = "networkpilot.saved-draft-edits.v1";
const recipientBucketLabels = {
  recruiters: "Recruiters",
  peers: "Peers & practitioners",
  managers: "Managers & team leaders",
  executives: "Executives",
  ceos: "CEOs & presidents",
} as const;
type DraftCreationBucket = keyof typeof recipientBucketLabels;
const draftCreationBuckets = Object.entries(recipientBucketLabels) as Array<
  [DraftCreationBucket, string]
>;
const bucketLabel = (bucket: string | null | undefined) =>
  bucket
    ? ((recipientBucketLabels as Record<string, string>)[bucket] ?? bucket)
    : "Legacy / unclassified";

export function draftsForBucket(drafts: WorkspaceDraft[], selection: BucketSelection, earlyCareerOnly = false) {
  if (selection === "all") return drafts;
  if (selection === "legacy") return drafts.filter((draft) => !draft.recipientBucket?.bucket);
  return drafts.filter((draft) => draft.recipientBucket?.bucket === selection && (!earlyCareerOnly || draft.recipientBucket.earlyCareer));
}

export function normalizedDraftAdditionState(
  state: DraftAdditionActionState | null | undefined,
): DraftAdditionActionState {
  return state && Array.isArray(state.reasons)
    ? state
    : initialDraftAdditionActionState;
}

function creationLanguage(value: string) {
  return value
    .replace(/No drafts could be added/g, "No drafts could be created")
    .replace(/drafts added/g, "drafts created")
    .replace(/draft added/g, "draft created")
    .replace(/actionable reserve/gi, "ready candidate pool")
    .replace(/qualified reserve/gi, "ready candidate pool")
    .replace(/\breserve\b/gi, "candidate pool");
}

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    target.matches("input,textarea,select,[contenteditable='true']")
  );
}

function SafeDialog({
  open,
  label,
  onClose,
  children,
  className,
  returnFocus,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
  className: string;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useDismissibleLayer<HTMLDivElement>(open, onClose, returnFocus);
  if (!open) return null;
  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <div
        ref={ref}
        className={`${className} ${transactionStyles.surface}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}

function SendSubmitButton({ simulated }: { simulated: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      className={transactionStyles.primary}
      name="confirmation"
      value="send-draft-now"
      disabled={pending}
      aria-disabled={pending}
      aria-busy={pending}
    >
      {pending ? "Sending…" : simulated ? "Simulate send" : "Send"}
    </button>
  );
}

export function DraftCreationForm({
  action,
  requestId,
  bucketEnabled,
  bucket,
  bucketLocked,
  earlyCareerOnly,
  capacity,
  countMode,
  customCount,
  pending,
  submitRef,
  onBucketChange,
  onCountModeChange,
  onCustomCountChange,
  maximumCount = 20,
}: {
  action: (payload: FormData) => void;
  requestId: string;
  bucketEnabled: boolean;
  bucket: DraftCreationBucket;
  bucketLocked: boolean;
  earlyCareerOnly: boolean;
  capacity: number;
  countMode: "5" | "10" | "custom";
  customCount: number;
  pending: boolean;
  submitRef?: RefObject<HTMLButtonElement | null>;
  onBucketChange: (bucket: DraftCreationBucket) => void;
  onCountModeChange: (mode: "5" | "10" | "custom") => void;
  onCustomCountChange: (count: number) => void;
  maximumCount?: number;
}) {
  const requested = countMode === "custom" ? customCount : Number(countMode);
  return (
    <form
      className={`${styles.createDrafts} ${transactionStyles.surface}`}
      action={action}
      aria-busy={pending}
    >
      <input type="hidden" name="requestId" value={requestId} />
      {bucketEnabled ? (
        <input type="hidden" name="bucket" value={bucket} />
      ) : null}
      <input type="hidden" name="additionalDraftCount" value={requested} />
      {earlyCareerOnly ? (
        <input type="hidden" name="earlyCareerOnly" value="true" />
      ) : null}
      <div className={styles.creationIntro}>
        <strong>From existing candidates</strong>
        <span>
          Uses ready candidates already in NetworkPilot. No Apollo or Gmail call.
        </span>
      </div>
      {bucketEnabled ? (
        <label className={styles.creationBucket}>
          <span>Recipient group</span>
          <select
            className={transactionStyles.field}
            value={bucket}
            disabled={bucketLocked || pending}
            onChange={(event) =>
              onBucketChange(event.currentTarget.value as DraftCreationBucket)
            }
          >
            {draftCreationBuckets.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className={styles.creationBucket}>
          <span>Recipient group</span>
          <strong>All ready candidates</strong>
        </div>
      )}
      <fieldset className={styles.creationQuantity} disabled={pending}>
        <legend>Quantity</legend>
        {(["5", "10", "custom"] as const).map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="draftQuantity"
              value={value}
              checked={countMode === value}
              onChange={() => onCountModeChange(value)}
            />
            <span>{value === "custom" ? "Custom" : value}</span>
          </label>
        ))}
      </fieldset>
      {countMode === "custom" ? (
        <label className={styles.customQuantity}>
          <span>Custom, 1–{maximumCount}</span>
          <input
            className={transactionStyles.field}
            type="number"
            min="1"
            max={maximumCount}
            value={customCount}
            required
            disabled={pending}
            onChange={(event) =>
              onCustomCountChange(Number(event.currentTarget.value))
            }
          />
        </label>
      ) : null}
      <div className={styles.creationSubmit}>
        <small>
          {capacity > 0
            ? `${capacity} ${capacity === 1 ? "candidate is" : "candidates are"} ready in this group.`
            : "No candidates are currently ready in this group."}
        </small>
        <button
          ref={submitRef}
          className={transactionStyles.primary}
          disabled={pending}
          aria-disabled={pending}
        >
          {pending ? "Creating drafts…" : "Create drafts"}
        </button>
      </div>
    </form>
  );
}

export function DraftsWorkspace({
  drafts,
  resumes,
  gmailAvailable,
  gmailReason,
  hasReserve,
  reserveCapacity,
  earlyCareerPeerCapacity,
  initialCandidateId,
  initialMobileReview = true,
  feedback,
  bucketNavigation,
  addRequestId,
  initialAddOpen = false,
  sendAction = sendDraft,
  simulated = false,
  personalLive = false,
  editModel,
  selectedReview,
}: {
  drafts: WorkspaceDraft[];
  resumes: WorkspaceResume[];
  gmailAvailable: boolean;
  gmailReason: string | null;
  hasReserve: boolean;
  reserveCapacity?: Partial<Record<Exclude<BucketSelection, "all" | "legacy">, number>>;
  earlyCareerPeerCapacity?: number;
  initialCandidateId?: string;
  initialMobileReview?: boolean;
  feedback: Feedback;
  bucketNavigation?: BucketNavigationData;
  addRequestId: string;
  initialAddOpen?: boolean;
  sendAction?: (formData: FormData) => void | Promise<void>;
  simulated?: boolean;
  personalLive?: boolean;
  editModel?: DraftEditModel;
  selectedReview?: readonly string[];
}) {
  const [bucketSelection, setBucketSelection] = useState<BucketSelection>(bucketNavigation?.selected ?? "all");
  const [earlyCareerOnly, setEarlyCareerOnly] = useState(Boolean(bucketNavigation?.earlyCareerOnly));
  const [reviewLater, setReviewLater] = useState<string[]>([]);
  const [reviewEnded, setReviewEnded] = useState(false);
  const reviewActive = Boolean(selectedReview?.length && !reviewEnded);
  const reviewDrafts = useMemo(() => selectedReview?.flatMap(id =>
    drafts.filter(draft => draft.candidateId === id && !reviewLater.includes(id))) ?? [], [drafts, reviewLater, selectedReview]);
  const viewDrafts = useMemo(() => {
    if (reviewActive) return reviewDrafts;
    if (!bucketNavigation) return drafts;
    return draftsForBucket(drafts, bucketSelection, earlyCareerOnly);
  }, [bucketNavigation, bucketSelection, drafts, earlyCareerOnly, reviewActive, reviewDrafts]);
  const initial =
    viewDrafts.find((draft) => draft.candidateId === initialCandidateId) ??
    viewDrafts[0] ??
    null;
  const [selectedId, setSelectedId] = useState(initial?.candidateId ?? "");
  const [mobileReview, setMobileReview] = useState(initialMobileReview);
  const [sendOpen, setSendOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [draftEdits, setDraftEdits] = useState<Record<string, DraftEdit>>({});
  const [savedEdits, setSavedEdits] = useState<Record<string, DraftEdit>>({});
  const [localRevisions, setLocalRevisions] = useState<Record<string, { previous: string; current: string }>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editsLoaded, setEditsLoaded] = useState(false);
  const [resumePrompt, setResumePrompt] = useState<string | null>(null);
  const [additionState, additionAction, additionPending] = useActionState(generateMoreDraftsInline, initialDraftAdditionActionState);
  const initialCreationBucket =
    bucketSelection !== "all" && bucketSelection !== "legacy"
      ? bucketSelection
      : initial?.recipientBucket?.bucket ??
        draftCreationBuckets.find(
          ([bucket]) => (reserveCapacity?.[bucket] ?? 0) > 0,
        )?.[0] ??
        "recruiters";
  const [creationBucket, setCreationBucket] =
    useState<DraftCreationBucket>(initialCreationBucket);
  const [creationCountMode, setCreationCountMode] = useState<
    "5" | "10" | "custom"
  >("5");
  const [customCreationCount, setCustomCreationCount] = useState(5);
  const [creationOpen, setCreationOpen] = useState(
    initialAddOpen || (viewDrafts.length === 0 && hasReserve),
  );
  const visibleAdditionState = normalizedDraftAdditionState(additionState);
  const queueRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLElement>(null);
  const recipientRef = useRef<HTMLHeadingElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const skipRef = useRef<HTMLFormElement>(null);
  const replaceRef = useRef<HTMLFormElement>(null);
  const createDraftsRef = useRef<HTMLButtonElement>(null);
  const createDraftsSummaryRef = useRef<HTMLElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const {
    ref: queueScrollRef,
    scrolled: queueScrolled,
    atEnd: queueAtEnd,
    onScroll: onQueueScroll,
  } = useOwnedScrollState<HTMLDivElement>(queueRef);
  const {
    ref: messageScrollRef,
    scrolled: messageScrolled,
    atEnd: messageAtEnd,
    onScroll: onMessageScroll,
  } = useOwnedScrollState<HTMLElement>(messageRef);
  const {
    ref: sendDialogScrollRef,
    scrolled: sendDialogScrolled,
    atEnd: sendDialogAtEnd,
    onScroll: onSendDialogScroll,
  } = useOwnedScrollState<HTMLDivElement>();
  useEffect(() => {
    if (initialAddOpen) createDraftsRef.current?.focus();
  }, [initialAddOpen]);
  const closeDraftCreation = useCallback(() => {
    setCreationOpen(false);
    requestAnimationFrame(() => createDraftsSummaryRef.current?.focus());
  }, []);
  const closeSend = useCallback(() => {
    setSendOpen(false);
    requestAnimationFrame(() => primaryRef.current?.focus());
  }, []);
  const closeReconcile = useCallback(() => {
    setReconcileOpen(false);
    requestAnimationFrame(() => primaryRef.current?.focus());
  }, []);
  const selected =
    viewDrafts.find((draft) => draft.candidateId === selectedId) ??
    viewDrafts[0] ??
    null;
  const closeMobileReview = useCallback(() => {
    const candidateId = selected?.candidateId;
    setMobileReview(false);
    requestAnimationFrame(() => {
      if (candidateId)
        document.getElementById(`queue-${candidateId}`)?.focus();
    });
  }, [selected?.candidateId]);
  const serverEdit = selected?.personalSavedEdit;
  const savedEdit = selected?.personalDraft
    ? savedEdits[selected.snapshotId] ?? serverEdit
    : selected ? savedEdits[selected.snapshotId] : undefined;
  const revision = selected?.personalEditRevision ?? "";
  const lastLocalSave = selected ? localRevisions[selected.snapshotId] : undefined;
  const currentRevision = lastLocalSave?.previous === revision ? lastLocalSave.current : revision;
  const openEdit = selected?.state === "ready" ? draftEdits[selected.snapshotId] : undefined;
  const selectedEdit = selected?.state === "ready" ? openEdit ?? savedEdit : undefined;
  const aiEditCurrent = openEdit?.baseRevision === undefined || openEdit.baseRevision === currentRevision;
  const draftSaved = Boolean(selectedEdit && (
    (savedEdit && sameDraftEdit(selectedEdit, savedEdit)) ||
    (selected?.personalDraft && serverEdit && sameDraftEdit(selectedEdit, serverEdit))
  ));
  const editedSubject = selectedEdit?.subject ?? selected?.subject ?? "";
  const editedBody = selectedEdit?.body ?? selected?.body ?? "";
  const requestedResumeId =
    selected?.state !== "ready"
      ? (selected?.attachment?.resumeId ?? "")
      : (selectedEdit?.resumeId ?? selected?.resumeSelection?.resumeId ?? "");
  const selectedResumeId =
    selected?.state !== "ready"
      ? requestedResumeId
      : resumes.some((resume) => resume.id === requestedResumeId)
        ? requestedResumeId
        : "";
  const continueWithoutAttachment = Boolean(
    selectedEdit?.continueWithoutAttachment,
  );
  const resumeDecisionRequired = Boolean(
    bucketNavigation && selected?.track === "recruiter",
  );
  const resumeDecisionResolved =
    !resumeDecisionRequired ||
    Boolean(selectedResumeId) ||
    continueWithoutAttachment;
  const selectedIndex = selected
    ? viewDrafts.findIndex(
        (draft) => draft.candidateId === selected.candidateId,
      )
    : -1;
  const counts = useMemo(
    () =>
      Object.fromEntries(
        stateOrder.map((state) => [
          state,
          viewDrafts.filter((draft) => draft.state === state).length,
        ]),
      ) as Record<WorkspaceDraftState, number>,
    [viewDrafts],
  );
  const nextCandidateId =
    selectedIndex >= 0
      ? ((viewDrafts[selectedIndex + 1] ?? viewDrafts[selectedIndex - 1])
          ?.candidateId ?? "")
      : "";
  const primaryReason = !editsLoaded
    ? "Restoring this draft’s local edits."
    : selected?.blockedReason === "personal-professional-recipient-required" ? selected.blockedMessage
    : resumeDecisionRequired && !resumeDecisionResolved
      ? "Choose an active resume or explicitly continue without an attachment before approval."
      : workspacePrimaryBlockReason(selected, gmailAvailable, gmailReason);
  const primaryBlocked = Boolean(primaryReason);

  const select = useCallback((candidateId: string, openReview = false) => {
    setSaveError(null);
    setSelectedId(candidateId);
    if (openReview) setMobileReview(true);
    const url = new URL(window.location.href);
    url.searchParams.set("candidate", candidateId);
    window.history.replaceState(null, "", url);
  }, []);
  const selectBucket = useCallback((next: BucketSelection, nextEarlyCareer: boolean) => {
    setReviewEnded(true);
    setSaveError(null);
    setBucketSelection(next);
    setEarlyCareerOnly(nextEarlyCareer);
    if (next !== "all" && next !== "legacy") setCreationBucket(next);
    const nextDrafts = draftsForBucket(drafts, next, nextEarlyCareer);
    const nextSelected = nextDrafts.some((draft) => draft.candidateId === selectedId) ? selectedId : (nextDrafts[0]?.candidateId ?? "");
    setSelectedId(nextSelected);
    setMobileReview(false);
    const url = new URL(window.location.href);
    for (const field of ["reviewRun", "reviewCandidate", "prepared", "unavailable"]) url.searchParams.delete(field);
    if (next === "all") url.searchParams.delete("bucket"); else url.searchParams.set("bucket", next);
    if (next === "peers" && nextEarlyCareer) url.searchParams.set("earlyCareerOnly", "true"); else url.searchParams.delete("earlyCareerOnly");
    if (nextSelected) url.searchParams.set("candidate", nextSelected); else url.searchParams.delete("candidate");
    window.history.replaceState(null, "", url);
  }, [drafts, selectedId]);
  function endSelectedReview() {
    selectBucket("all", false);
  }
  function skipInSelectedReview() {
    if (!selected) return;
    const next = reviewDrafts[reviewDrafts.indexOf(selected) + 1] ?? reviewDrafts.find(draft => draft !== selected);
    setReviewLater(current => [...current, selected.candidateId]);
    const url = new URL(window.location.href);
    const remaining = url.searchParams.getAll("reviewCandidate").filter(id => id !== selected.candidateId);
    url.searchParams.delete("reviewCandidate");
    for (const id of remaining) url.searchParams.append("reviewCandidate", id);
    window.history.replaceState(null, "", url);
    if (next) select(next.candidateId, true);
    else endSelectedReview();
  }
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = sessionStorage.getItem(draftEditsKey);
        if (saved)
          setDraftEdits(JSON.parse(saved) as Record<string, DraftEdit>);
      } catch {
        /* Keep editing available when session storage is unavailable. */
      }
      try {
        const saved = localStorage.getItem(savedDraftEditsKey);
        if (saved) {
          const local = JSON.parse(saved) as Record<string, DraftEdit>;
          setSavedEdits((current) => ({ ...local, ...current }));
        }
      } catch {
        /* Local saving remains optional when browser storage is unavailable. */
      }
      setEditsLoaded(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!mobileReview || !window.matchMedia("(max-width: 760px)").matches) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      recipientRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [mobileReview, selected?.candidateId]);

  const saveDraftEdits = async () => {
    if (!selected || !selectedEdit) return;
    try {
      if (selected.personalDraft) {
        setSaving(true);
        const payload = new FormData();
        const choice = selectedEdit.choice;
        const expectedRevision = "baseRevision" in selectedEdit ? String(selectedEdit.baseRevision ?? currentRevision) : currentRevision;
        for (const [key, value] of Object.entries({
          subject: selectedEdit.subject, body: selectedEdit.body, resumeId: selectedEdit.resumeId,
          continueWithoutAttachment: selectedEdit.continueWithoutAttachment,
          candidateId: selected.candidateId, snapshotId: selected.snapshotId, expectedRevision, ...choice,
        })) if (value !== undefined) payload.set(key, String(value));
        const result = await saveLivePersonalDraftEdit(payload);
        if ("error" in result) {
          setSaveError(result.error ?? "This draft couldn’t be saved.");
          return;
        }
        setLocalRevisions(current => ({ ...current, [selected.snapshotId]: { previous: revision, current: result.revision } }));
        setSavedEdits(current => ({ ...current, [selected.snapshotId]: {
          ...selectedEdit, resumeId: selectedEdit.resumeId ?? "", continueWithoutAttachment: Boolean(selectedEdit.continueWithoutAttachment),
        } }));
        setDraftEdits(current => {
          const openEdit = current[selected.snapshotId];
          if (!openEdit || openEdit.baseRevision !== expectedRevision) return current;
          const next = { ...current };
          if (sameDraftEdit(openEdit, selectedEdit)) delete next[selected.snapshotId];
          else next[selected.snapshotId] = { ...openEdit, baseRevision: result.revision };
          try { sessionStorage.setItem(draftEditsKey, JSON.stringify(next)); } catch { /* State is retained in this tab. */ }
          return next;
        });
        setSaveError(null);
        return;
      }
      const existing = localStorage.getItem(savedDraftEditsKey);
      const next = {
        ...(existing ? JSON.parse(existing) as Record<string, DraftEdit> : {}),
        [selected.snapshotId]: selectedEdit,
      };
      localStorage.setItem(savedDraftEditsKey, JSON.stringify(next));
      setSavedEdits(next);
      setSaveError(null);
    } catch { setSaveError(selected.personalDraft ? "This draft couldn’t be saved. Your changes are still in the editor." : "This browser couldn’t save your changes. Keep this tab open to retain them."); }
    finally { setSaving(false); }
  };
  const updateSelectedEdit = useCallback(
    (patch: Partial<DraftEdit>) => {
      if (!selected) return;
      setDraftEdits((current) => {
        const next = {
          ...current,
          [selected.snapshotId]: {
            subject: current[selected.snapshotId]?.subject ?? selectedEdit?.subject ?? selected.subject,
            body: current[selected.snapshotId]?.body ?? selectedEdit?.body ?? selected.body,
            resumeId:
              current[selected.snapshotId]?.resumeId ??
              selectedEdit?.resumeId ??
              selected.resumeSelection?.resumeId ??
              "",
            continueWithoutAttachment:
              current[selected.snapshotId]?.continueWithoutAttachment ?? selectedEdit?.continueWithoutAttachment ?? false,
            choice: current[selected.snapshotId]?.choice ?? selectedEdit?.choice,
            baseRevision: selected.personalDraft ? current[selected.snapshotId]?.baseRevision ?? currentRevision : undefined,
            ...patch,
          },
        };
        try {
          sessionStorage.setItem(draftEditsKey, JSON.stringify(next));
        } catch {
          /* State remains available for this mounted workspace. */
        }
        return next;
      });
      setResumePrompt(null);
      setSaveError(null);
    },
    [selected, selectedEdit, currentRevision],
  );
  const move = useCallback(
    (step: 1 | -1) => {
      if (!viewDrafts.length) return;
      const index = Math.max(
        0,
        viewDrafts.findIndex((draft) => draft.candidateId === selectedId),
      );
      const next =
        viewDrafts[Math.min(viewDrafts.length - 1, Math.max(0, index + step))];
      if (next) {
        select(next.candidateId);
        requestAnimationFrame(() =>
          document
            .getElementById(`queue-${next.candidateId}`)
            ?.scrollIntoView({ block: "nearest" }),
        );
      }
    },
    [viewDrafts, select, selectedId],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        event.key === "Escape" &&
        event.target instanceof Element &&
        event.target.closest("details")
      )
        return;
      if (event.key === "Escape") {
        if (sendOpen) closeSend();
        else if (reconcileOpen) closeReconcile();
        else if (mobileReview) closeMobileReview();
        return;
      }
      if (sendOpen || reconcileOpen) return;
      if (
        isTypingTarget(event.target) ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      const key = event.key.toLowerCase();
      if (key === "j" || key === "k") {
        event.preventDefault();
        move(key === "j" ? 1 : -1);
      } else if (key === "enter" && selected &&
        !(event.target instanceof Element && event.target.closest("a,button,summary,[role=button]"))) {
        event.preventDefault();
        setMobileReview(true);
        subjectRef.current?.focus();
      } else if (key === "e" && selected?.state === "ready") {
        event.preventDefault();
        subjectRef.current?.focus();
      } else if (key === "s" && selected && !primaryBlocked) {
        event.preventDefault();
        if (selected.state === "needs-send-verification") setReconcileOpen(true);
        else setSendOpen(true);
      } else if (
        key === "r" &&
        selected &&
        selected.state !== "needs-send-verification" &&
        (!bucketNavigation ||
          (bucketSelection !== "all" && bucketSelection !== "legacy"))
      ) {
        event.preventDefault();
        replaceRef.current?.requestSubmit();
      } else if (key === "x" && selected && selected.state !== "needs-send-verification") {
        event.preventDefault();
        skipRef.current?.requestSubmit();
      } else if (key === "n") {
        event.preventDefault();
        createDraftsRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [
    bucketNavigation,
    bucketSelection,
    closeReconcile,
    closeSend,
    closeMobileReview,
    mobileReview,
    move,
    primaryBlocked,
    reconcileOpen,
    selected,
    sendOpen,
  ]);

  const runPrimary = () => {
    if (!selected || primaryBlocked) return;
    if (selected.state === "needs-send-verification") {
      setReconcileOpen(true);
    } else {
      setSendOpen(true);
    }
  };

  const scopeBucket =
    bucketNavigation &&
    bucketSelection !== "all" &&
    bucketSelection !== "legacy"
      ? bucketSelection
      : "";
  const scopedLegacy = bucketSelection === "legacy";
  const chooseBucketFirst = Boolean(bucketNavigation && bucketSelection === "all");
  const replacementBlocked = scopedLegacy || chooseBucketFirst;
  const scopeEarlyCareer = Boolean(
    bucketSelection === "peers" && earlyCareerOnly,
  );
  const activeHasReserve = scopeBucket ? Boolean(scopeBucket === "peers" && scopeEarlyCareer ? earlyCareerPeerCapacity : reserveCapacity?.[scopeBucket]) : hasReserve;
  const creationEarlyCareer = Boolean(
    bucketSelection === "peers" && earlyCareerOnly && creationBucket === "peers",
  );
  const creationCapacity =
    creationBucket === "peers" && creationEarlyCareer
      ? (earlyCareerPeerCapacity ?? 0)
      : (reserveCapacity?.[creationBucket] ?? (hasReserve ? 1 : 0));
  const resumeOptions = resumes;
  const confirmationAttachment =
    selected?.state === "ready"
      ? (resumeOptions.find((resume) => resume.id === selectedResumeId)?.label ??
        "None")
      : (selected?.attachment?.label ?? "None");
  const confirmationResumeDecision =
    resumeDecisionRequired && !selectedResumeId && continueWithoutAttachment
      ? "continue-without-attachment"
      : "";
  return (
    <main
      className={styles.shell}
      data-appearance={simulated || personalLive ? "angular" : undefined}
      data-mobile-review={mobileReview ? "true" : undefined}
      data-five-bucket={bucketNavigation ? "true" : undefined}
    >
      <a className={styles.skipLink} href="#workspace-content">Skip to workspace</a>
      <NetworkNavigation current="drafts" status={simulated ? "Simulation" : gmailAvailable ? `${drafts.length} active drafts · Gmail ready` : `${drafts.length} active drafts · Gmail unavailable`} />
      <section id="workspace-content" className={styles.workspace} tabIndex={-1}>
        <header className={styles.contextBar}>
          <div>
            <h1>Drafts</h1>
            <span>
              {viewDrafts.length} active · {counts.ready} need review
              {bucketNavigation && bucketSelection !== "all"
                ? ` · ${bucketSelection === "legacy" ? "Legacy / unclassified" : bucketSelection}`
                : ""}
            </span>
          </div>
        </header>
        {reviewActive && <div className={styles.selectedReview}>
          <span role="status">Reviewing {reviewDrafts.length} selected {reviewDrafts.length === 1 ? "draft" : "drafts"}</span>
          <button type="button" onClick={endSelectedReview}>Show all drafts</button>
        </div>}
        {bucketNavigation && !reviewActive ? (
          <div className={styles.bucketNavigation}>
            <RecipientBucketNavigation data={bucketNavigation} selected={bucketSelection} earlyCareerOnly={earlyCareerOnly} onSelect={selectBucket} />
          </div>
        ) : null}
        <details
          className={`${styles.creationRegion} ${transactionStyles.surface}`}
          aria-label="Create drafts"
          open={creationOpen}
          onToggle={(event) => setCreationOpen(event.currentTarget.open)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.preventDefault();
            event.stopPropagation();
            closeDraftCreation();
          }}
        >
          <summary ref={createDraftsSummaryRef}>
            <span>
              <strong>Create drafts</strong>
              <small>
                {creationCapacity > 0
                  ? `${creationCapacity} ready in this group`
                  : "No ready candidates in this group"}
              </small>
            </span>
            <span className={styles.creationToggle}><Icon name="chevron" /></span>
          </summary>
          <div className={styles.creationPanel}>
            <DraftCreationForm
              action={additionAction}
              requestId={addRequestId}
              bucketEnabled={Boolean(bucketNavigation)}
              bucket={creationBucket}
              bucketLocked={Boolean(
                bucketNavigation &&
                  bucketSelection !== "all" &&
                  bucketSelection !== "legacy",
              )}
              earlyCareerOnly={creationEarlyCareer}
              capacity={creationCapacity}
              countMode={creationCountMode}
              customCount={customCreationCount}
              maximumCount={personalLive ? Math.max(1, creationCapacity) : 20}
              pending={additionPending}
              submitRef={createDraftsRef}
              onBucketChange={setCreationBucket}
              onCountModeChange={setCreationCountMode}
              onCustomCountChange={setCustomCreationCount}
            />
            {visibleAdditionState.status !== "idle" ? (
              <div
                className={styles.additionResult}
                data-status={visibleAdditionState.status}
                role={visibleAdditionState.status === "error" ? "alert" : "status"}
              >
                <strong>{creationLanguage(visibleAdditionState.message)}</strong>
                {visibleAdditionState.reasons.length ? (
                  <ul>
                    {visibleAdditionState.reasons.map((reason) => (
                      <li key={reason}>{creationLanguage(reason)}</li>
                    ))}
                  </ul>
                ) : null}
                {visibleAdditionState.recovery ? (
                  <Link href={visibleAdditionState.recovery.href}>
                    {visibleAdditionState.recovery.label}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        </details>
        {feedback ? (
          <p
            className={styles.feedback}
            data-tone={feedback.tone}
            role={feedback.tone === "error" ? "alert" : "status"}
          >
            {feedback.message}
          </p>
        ) : null}
        {viewDrafts.length === 0 ? (
          <div className={styles.empty}>
            <h2>
              {bucketSelection === "legacy"
                ? "No legacy drafts in this view"
                : activeHasReserve ? "No drafts yet" : "No candidates yet. Find people first."}
            </h2>
            <p>
              {bucketSelection === "legacy"
                ? "Legacy / unclassified records remain visible in their historical workspace and are not relabeled."
                : activeHasReserve
                  ? "Candidates are ready. Create drafts to start reviewing messages."
                  : "Find people in Candidates, then return here to review and send their messages."}
            </p>
            {bucketSelection !== "legacy" && !activeHasReserve ? (
              <Link href="/candidates">Go to Candidates</Link>
            ) : null}
          </div>
        ) : (
          <>
            <div
              className={styles.queue}
              ref={queueScrollRef}
              onScroll={onQueueScroll}
              data-scrolled={queueScrolled ? "true" : undefined}
              data-at-end={queueAtEnd ? "true" : undefined}
              role="listbox"
              aria-label="Active draft queue"
              tabIndex={-1}
            >
              <div className={styles.planeLabel}>
                <span>Messages <small>{viewDrafts.length}</small></span>
                <kbd>J / K</kbd>
              </div>
              {queueGroups.map((queueGroup) => {
                const group = viewDrafts.filter(
                  (draft) => queueGroup.states.includes(draft.state),
                );
                return group.length ? (
                  <section key={queueGroup.key}>
                    {queueGroup.key !== "drafts" || group.length !== viewDrafts.length ? <h2>
                      <span>{queueGroup.label}</span>
                      <b>{group.length}</b>
                    </h2> : null}
                    {group.map((draft) => (
                      <button
                        id={`queue-${draft.candidateId}`}
                        key={draft.candidateId}
                        role="option"
                        aria-selected={
                          selected?.candidateId === draft.candidateId
                        }
                        data-state={draft.state}
                        data-review-needed={
                          draft.bucketReviewState === "review-required"
                            ? "true"
                            : undefined
                        }
                        onClick={() =>
                          select(
                            draft.candidateId,
                            window.matchMedia("(max-width: 760px)").matches,
                          )
                        }
                      >
                        <span>
                          <strong>{draft.recipient}</strong>
                          <small>{draftEdits[draft.snapshotId]?.subject ?? savedEdits[draft.snapshotId]?.subject ?? draft.personalSavedEdit?.subject ?? draft.subject}</small>
                        </span>
                        <span className={styles.queueMeta}>
                          <em>{draft.company}</em>
                          {draft.bucketReviewState === "review-required" ? <i>Review needed</i> : null}
                        </span>
                        <span className={styles.queueOpen} aria-hidden="true"><Icon name="chevron" /></span>
                      </button>
                    ))}
                  </section>
                ) : null;
              })}
            </div>
            {selected ? (
              <>
                <article
                  ref={messageScrollRef}
                  id="draft-message"
                  className={styles.message}
                  onScroll={onMessageScroll}
                  data-scrolled={messageScrolled ? "true" : undefined}
                  data-at-end={messageAtEnd ? "true" : undefined}
                  data-state={selected.state}
                  tabIndex={-1}
                >
                  <button
                    className={styles.mobileBack}
                    onClick={closeMobileReview}
                  >
                    <span><Icon name="back" /> Drafts</span>
                    <span>
                      {selectedIndex + 1} of {viewDrafts.length}
                    </span>
                  </button>
                  <div className={styles.planeLabel}>
                    <span>Message</span>
                    <em>{stateLabels[selected.state]}</em>
                  </div>
                  <form
                    id={`approve-${selected.candidateId}`}
                    onSubmit={(event) => event.preventDefault()}
                    className={styles.editor}
                    key={`${selected.candidateId}-${selected.state}`}
                    aria-busy={!editsLoaded}
                  >
                    <input
                      type="hidden"
                      name="snapshotId"
                      value={selected.snapshotId}
                    />
                    <input
                      type="hidden"
                      name="candidateId"
                      value={selected.candidateId}
                    />
                    <input
                      type="hidden"
                      name="resumeDecision"
                      value={
                        resumeDecisionRequired &&
                        !selectedResumeId &&
                        continueWithoutAttachment
                          ? "continue-without-attachment"
                          : ""
                      }
                    />
                    <header className={styles.messageHeader}>
                      <div>
                        <h2 ref={recipientRef} tabIndex={-1}>{selected.recipient}</h2>
                        <span>{selected.title}</span>
                        <b>{selected.company}</b>
                        {personalLive && selected.personalDraft && selected.recipientEmail ? <span>Verified work email · {selected.recipientEmail}</span> : null}
                      </div>
                      <label className={styles.resume}>
                        <span>Attachment</span>
                        {selected.state === "ready" ? (
                          <>
                            <span className={styles.attachmentControl}>
                              <select
                                name="resumeId"
                                value={selectedResumeId}
                                aria-label="Resume attachment"
                                title={
                                  resumeOptions.find(
                                    (resume) => resume.id === selectedResumeId,
                                  )?.label ?? "No attachment"
                                }
                                disabled={!editsLoaded}
                                onChange={(event) =>
                                  updateSelectedEdit({
                                    resumeId: event.currentTarget.value,
                                    continueWithoutAttachment: false,
                                  })
                                }
                              >
                                <option value="">None</option>
                                {resumeOptions.map((resume) => (
                                  <option key={resume.id} value={resume.id}>
                                    {resume.label} · {resume.lane}
                                    {selected.resumeSelection?.resumeId === resume.id &&
                                      (selected.resumeSelection.source === "configured-default" ? " · configured default" : " · preselected")}
                                  </option>
                                ))}
                              </select>
                              <Icon name="chevron" className={styles.attachmentChevron} />
                            </span>
                            {selected.resumeSelection?.source ===
                              "configured-default" && selectedResumeId ? (
                              <small>
                                Configured default · new recruiter drafts
                              </small>
                            ) : selected.resumeSelection?.source ===
                              "unavailable" ? (
                              <small role="status">
                                Choose an active résumé or continue without one.
                                {personalLive && <> To add an attachment, <Link href="/resumes">open the Resumes library</Link>.</>}
                              </small>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <strong title={selected.attachment?.label ?? "No attachment"}>
                              {selected.attachment?.label ?? "None"}
                            </strong>
                            <small>
                              {selected.attachment?.filename ?? "No attachment"}
                            </small>
                          </>
                        )}
                        <small className={styles.attachmentFullText}>
                          {selected.state === "ready"
                            ? (resumeOptions.find(
                                (resume) => resume.id === selectedResumeId,
                              )?.label ?? "No attachment")
                            : (selected.attachment?.label ?? "No attachment")}
                        </small>
                      </label>
                    </header>
                    {selected.state !== "ready" ? (
                      <div className={styles.sealed}>
                        <span>Saved message</span>
                        <small>
                          {selected.approvedAt
                            ? `Saved ${new Date(selected.approvedAt).toLocaleDateString()}`
                            : "Message content is preserved"}
                        </small>
                      </div>
                    ) : null}
                    {selected.bucketReviewState === "review-required" ? (
                      <p className={styles.blocked} role="alert">
                        Review needed ·{" "}
                        {selected.bucketReviewReason ??
                          "Bucket evidence is insufficient."}{" "}
                        This draft cannot be approved or externalized until the
                        evidence is resolved.
                      </p>
                    ) : null}
                    {selected.blockedMessage ? (
                      <p className={styles.blocked} role="alert">
                        {selected.blockedMessage}
                      </p>
                    ) : null}
                    {resumeDecisionRequired && !selectedResumeId ? (
                      <label className={styles.resumeDecision}>
                        <input
                          type="checkbox"
                          checked={continueWithoutAttachment}
                          disabled={!editsLoaded}
                          onChange={(event) =>
                            updateSelectedEdit({
                              continueWithoutAttachment:
                                event.currentTarget.checked,
                            })
                          }
                        />
                        <span>
                          Continue without an attachment for this draft
                        </span>
                      </label>
                    ) : null}
                    {selected.track === "recruiter" &&
                    !selectedResumeId &&
                    hasResumeAttachmentClaim(editedBody) ? (
                      <p className={styles.attachmentMismatch} role="status">
                        This message says a resume is attached, but no resume is
                        selected. Review the message and remove or correct that
                        claim before approval; the copy is not changed
                        automatically.
                      </p>
                    ) : null}
                    {resumePrompt ? (
                      <p className={styles.blocked} role="alert">
                        {resumePrompt}
                      </p>
                    ) : null}
                    {editModel && selected.state === "ready" && selected.personalDraft && selected.recipientEmail && !selected.blockedReason &&
                      <DraftAIEditControl key={`ai:${selected.snapshotId}`} model={editModel} candidateId={selected.candidateId}
                        snapshotId={selected.snapshotId} revision={currentRevision}
                        enabled={editsLoaded && !saving && aiEditCurrent}
                        subject={editedSubject} body={editedBody} onApply={(copy) => {
                          updateSelectedEdit(copy);
                          requestAnimationFrame(() => subjectRef.current?.focus());
                        }} />}
                    <label className={styles.subject}>
                      <span>Subject</span>
                      <input
                        ref={subjectRef}
                        name="subject"
                        value={editedSubject}
                        title={editedSubject}
                        aria-describedby="draft-subject-full-text"
                        onChange={(event) =>
                          updateSelectedEdit({
                            subject: event.currentTarget.value,
                          })
                        }
                        readOnly={selected.state !== "ready" || !editsLoaded}
                        required
                        maxLength={64}
                      />
                      <small
                        id="draft-subject-full-text"
                        className={styles.subjectFullText}
                      >
                        {editedSubject}
                      </small>
                    </label>
                    <label className={styles.body}>
                      <span>Message body</span>
                      <textarea
                        name="body"
                        value={editedBody}
                        onChange={(event) =>
                          updateSelectedEdit({
                            body: event.currentTarget.value,
                          })
                        }
                        readOnly={selected.state !== "ready" || !editsLoaded}
                        required
                        rows={14}
                      />
                    </label>
                    {selected.state === "ready" && selected.personalDraft && selected.recipientEmail &&
                      selected.recipientBucket?.bucket && selected.personalDraftChoice ? (
                        <PersonalDraftIntentControl key={`wording:${selected.snapshotId}`} candidateId={selected.candidateId}
                          snapshotId={selected.snapshotId} bucket={selected.recipientBucket.bucket}
                          initial={selectedEdit?.choice ?? selected.personalDraftChoice} enabled={editsLoaded && !saving}
                          onApply={({ copy, choice }) => {
                            updateSelectedEdit({ ...copy, choice });
                            requestAnimationFrame(() => subjectRef.current?.focus());
                          }} />
                      ) : null}
                    <details className={styles.mobileEvidence}>
                      <summary>Details</summary>
                      <Inspector
                        draft={selected}
                        showBucketDetails={Boolean(bucketNavigation)}
                      />
                      {selected.manualOperatorId ? (
                        <details className={styles.manualFallback}>
                          <summary>Sent outside NetworkPilot?</summary>
                          <form action={confirmAlreadySent}>
                            <input
                              type="hidden"
                              name="id"
                              value={selected.manualOperatorId}
                            />
                            <label>
                              Sent time
                              <input
                                type="datetime-local"
                                name="sentAt"
                                required
                              />
                            </label>
                            <button name="confirmation" value="confirmed">
                              Record manual send
                            </button>
                          </form>
                        </details>
                      ) : null}
                    </details>
                  </form>
                  {selected.classificationChange?.decisionRequired ? (
                    <section className={styles.blocked} role="alert">
                      <strong>
                        Bucket corrected · message review required
                      </strong>
                      <p>
                        The recipient bucket changed from{" "}
                        {bucketLabel(
                          selected.classificationChange.previous?.bucket,
                        )}{" "}
                        to{" "}
                        {bucketLabel(
                          selected.classificationChange.current.bucket,
                        )}
                        . This draft is still unapproved. Choose how to handle
                        your current text against the updated evidence; this
                        choice does not approve or send it.
                      </p>
                      {selected.classificationChange.current.reviewState !==
                        "accepted" ||
                      !selected.classificationChange.current.bucket ? (
                        <p>
                          Bucket evidence is not yet accepted. Resolve the
                          classification before keeping edits or regenerating
                          the message.
                        </p>
                      ) : (
                        <div className={styles.correctionChoices}>
                          <form action={resolveBucketCorrection}>
                            <input
                              type="hidden"
                              name="candidateId"
                              value={selected.candidateId}
                            />
                            <input
                              type="hidden"
                              name="snapshotId"
                              value={selected.snapshotId}
                            />
                            <input
                              type="hidden"
                              name="decision"
                              value="keep-edits"
                            />
                            <input
                              type="hidden"
                              name="subject"
                              value={editedSubject}
                            />
                            <input
                              type="hidden"
                              name="body"
                              value={editedBody}
                            />
                            <button disabled={!editsLoaded}>
                              Keep my edits
                            </button>
                          </form>
                          <form action={resolveBucketCorrection}>
                            <input
                              type="hidden"
                              name="candidateId"
                              value={selected.candidateId}
                            />
                            <input
                              type="hidden"
                              name="snapshotId"
                              value={selected.snapshotId}
                            />
                            <input
                              type="hidden"
                              name="decision"
                              value="regenerate"
                            />
                            <button>Regenerate from corrected bucket</button>
                          </form>
                        </div>
                      )}
                    </section>
                  ) : null}
                </article>
                <footer className={styles.dock} data-state={selected.state}>
                  <div className={styles.secondaryActions}>
                    {selected.state === "ready" ? (
                      <div className={styles.saveGroup}>
                        <button type="button" onClick={saveDraftEdits} disabled={!selectedEdit || draftSaved || saving}>
                          {saving ? "Saving…" : "Save draft"}
                        </button>
                        <small role="status">{saveError ?? (draftSaved ? selected.personalDraft ? "Draft saved" : "Saved in this browser" : selectedEdit ? "Unsaved changes" : "")}</small>
                      </div>
                    ) : null}
                    {reviewActive && <div className={styles.reviewActions}>
                      <button type="button" onClick={skipInSelectedReview}>Skip for now</button>
                      {reviewDrafts.length > 1 && <button type="button" onClick={() => {
                        const next = reviewDrafts[(reviewDrafts.indexOf(selected) + 1) % reviewDrafts.length];
                        select(next.candidateId, true);
                      }}>Next draft</button>}
                    </div>}
                    {personalLive && selected.personalLookup && selected.state === "ready" ? <Link href={`/candidates?bucket=${selected.personalLookup.bucket}&findMore=true&liveSearch=${encodeURIComponent(selected.personalLookup.searchId)}`}>Find people in Candidates</Link> : null}
                    {personalLive && !simulated && !primaryReason && (selected.state === "ready" || selected.state === "approved") ? (
                      <details>
                        <summary>Create Gmail draft</summary>
                        <form action={selected.state === "ready" ? approveAndCreateGmailDraft : createGmailDraft}>
                          <p>Save this exact message and attachment in Gmail.</p>
                          <input type="hidden" name="candidateId" value={selected.candidateId} />
                          <input type="hidden" name="snapshotId" value={selected.snapshotId} />
                          <input type="hidden" name="subject" value={editedSubject} />
                          <input type="hidden" name="body" value={editedBody} />
                          <input type="hidden" name="resumeId" value={selectedResumeId} />
                          <input type="hidden" name="resumeDecision" value={confirmationResumeDecision} />
                          <input type="hidden" name="recipientEmail" value={selected.recipientEmail} />
                          <button name="confirmation" value="create-gmail-draft-now">Confirm Gmail draft</button>
                        </form>
                      </details>
                    ) : null}
                    {selected.state !== "needs-send-verification" ? (
                      <>
                        <form ref={skipRef} action={skipDraft} hidden className={styles.actionForm}>
                          <input
                            type="hidden"
                            name="candidateId"
                            value={selected.candidateId}
                          />
                          <input
                            type="hidden"
                            name="nextCandidateId"
                            value={nextCandidateId}
                          />
                        </form>
                        <form ref={replaceRef} action={replaceDraft} hidden className={styles.actionForm}>
                          <input
                            type="hidden"
                            name="candidateId"
                            value={selected.candidateId}
                          />
                          <input
                            type="hidden"
                            name="nextCandidateId"
                            value={nextCandidateId}
                          />
                          {bucketNavigation && scopeBucket ? (
                            <input
                              type="hidden"
                              name="bucket"
                              value={scopeBucket}
                            />
                          ) : null}
                          {scopeEarlyCareer ? (
                            <input
                              type="hidden"
                              name="earlyCareerOnly"
                              value="true"
                            />
                          ) : null}
                        </form>
                        <details key={selected.candidateId} className={styles.moreActions} onKeyDown={closeDetailsOnEscape}>
                          <summary>More</summary>
                          <div className={styles.actionMenu}>
                            <button type="button" aria-keyshortcuts="X" onClick={() => skipRef.current?.requestSubmit()}>Skip draft <kbd aria-hidden="true">X</kbd></button>
                            <button type="button" aria-keyshortcuts="R" disabled={replacementBlocked} onClick={() => replaceRef.current?.requestSubmit()}>Replace draft <kbd aria-hidden="true">R</kbd></button>
                            {replacementBlocked ? <small>{scopedLegacy ? "Switch to a current recipient group to replace a draft." : "Choose a recipient group to replace a draft."}</small> : null}
                            <form action={permanentlyExcludeDraft}>
                              <input type="hidden" name="candidateId" value={selected.candidateId} />
                              <input type="hidden" name="nextCandidateId" value={nextCandidateId} />
                              <p>Remove this person from all future outreach?</p>
                              <button name="confirmation" value="do-not-show-again">Don&apos;t show this person again</button>
                            </form>
                          </div>
                        </details>
                      </>
                    ) : null}
                  </div>
                  <span className={styles.progress}>
                    <small>
                      {selectedIndex + 1} of {viewDrafts.length}
                    </small>
                  </span>
                  <div className={styles.primaryArea}>
                    {primaryReason ? <small role="status">{primaryReason}</small> : null}
                    <button
                      ref={primaryRef}
                      type="button"
                      className={styles.primary}
                      onClick={runPrimary}
                      disabled={primaryBlocked}
                    >
                      {selected.bucketReviewState === "review-required"
                        ? "Review bucket evidence"
                        : simulated && selected.state !== "needs-send-verification" ? "Simulate send" : actionLabels[selected.state]}{" "}
                      <kbd>{selected.state === "needs-send-verification" ? "U" : "S"}</kbd>
                    </button>
                  </div>
                </footer>
              </>
            ) : null}
          </>
        )}
      </section>
      <SafeDialog
        open={sendOpen}
        onClose={closeSend}
        label={simulated ? "Confirm simulated send" : "Confirm real email send"}
        className={styles.sendDialog}
        returnFocus={primaryRef}
      >
        <header className={`${styles.dialogHeader} ${transactionStyles.heading}`}>
          <h2>{simulated ? "Simulate sending this message?" : "Send this message?"}</h2>
          <p>Confirm the exact recipient, message, and attachment.</p>
        </header>
        <div
          ref={sendDialogScrollRef}
          className={`${styles.dialogBody} ${transactionStyles.scrollRegion}`}
          onScroll={onSendDialogScroll}
          data-scrolled={sendDialogScrolled ? "true" : undefined}
          data-at-end={sendDialogAtEnd ? "true" : undefined}
        >
          <div className={styles.sendRecipient}>
            <small>To</small>
            <span>{selected?.recipient}</span>
            <span>{selected?.recipientEmail}</span>
            <em>{selected?.title}</em>
            <strong>{selected?.company}</strong>
          </div>
          <div className={styles.sendSubject}>
            <small>Subject</small>
            <p>{editedSubject}</p>
          </div>
          <div className={styles.sendBody}>
            <small>Message</small>
            <p>{editedBody}</p>
          </div>
          <dl>
            <div>
              <dt>Attachment</dt>
              <dd>{confirmationAttachment}</dd>
            </div>
            <div>
              <dt>Email address</dt>
              <dd>{selected?.recipientEmail}</dd>
            </div>
          </dl>
          <p className={transactionStyles.helper}>
            {simulated
              ? "This records the exact message in fictional Sent history. No email is sent."
              : "NetworkPilot will preserve this exact message and attachment, create the Gmail draft if needed, and send it after this confirmation."}
          </p>
        </div>
        <form
          action={sendAction}
          className={`${styles.dialogActions} ${transactionStyles.actions}`}
        >
          <input
            type="hidden"
            name="snapshotId"
            value={selected?.snapshotId ?? ""}
          />
          <input
            type="hidden"
            name="candidateId"
            value={selected?.candidateId ?? ""}
          />
          <input type="hidden" name="nextCandidateId" value={nextCandidateId} />
          <input type="hidden" name="subject" value={editedSubject} />
          <input type="hidden" name="body" value={editedBody} />
          <input type="hidden" name="recipientEmail" value={selected?.recipientEmail ?? ""} />
          <input type="hidden" name="resumeId" value={selectedResumeId} />
          <input
            type="hidden"
            name="resumeDecision"
            value={confirmationResumeDecision}
          />
          <button
            className={transactionStyles.secondary}
            autoFocus
            type="button"
            onClick={closeSend}
          >
            Cancel
          </button>
          <SendSubmitButton simulated={simulated} />
        </form>
      </SafeDialog>
      <SafeDialog
        open={reconcileOpen}
        onClose={closeReconcile}
        label="Resolve uncertain send status"
        className={styles.reconcileDialog}
        returnFocus={primaryRef}
      >
        <small>Operator verification required</small>
        <h2>Resolve send status</h2>
        <p>
          NetworkPilot could not confirm whether Gmail sent this message. Check
          Gmail before recording an outcome.
        </p>
        <form action={reconcileGmailSendStatus}>
          <input
            type="hidden"
            name="snapshotId"
            value={selected?.snapshotId ?? ""}
          />
          <input
            type="hidden"
            name="candidateId"
            value={selected?.candidateId ?? ""}
          />
          <input type="hidden" name="nextCandidateId" value={nextCandidateId} />
          <label>
            What happened?
            <select
              autoFocus
              name="outcome"
              required
              defaultValue="still-uncertain"
            >
              <option value="still-uncertain">I still cannot tell</option>
              <option value="sent">It was sent</option>
              <option value="not-sent">It was not sent</option>
            </select>
          </label>
          <label>
            Actual sent time
            <input name="sentAt" type="datetime-local" />
          </label>
          <label className={styles.confirmCheck}>
            <input
              name="confirmation"
              type="checkbox"
              value="confirmed"
              required
            />
            I checked Gmail and confirm this outcome.
          </label>
          <div>
            <button type="button" onClick={closeReconcile}>
              Cancel
            </button>
            <button>Save status</button>
          </div>
        </form>
      </SafeDialog>
    </main>
  );
}

function Inspector({
  draft,
  showBucketDetails = false,
}: {
  draft: WorkspaceDraft;
  showBucketDetails?: boolean;
}) {
  return (
    <div className={styles.inspectorContent}>
      {showBucketDetails ? (
        <section
          className={
            draft.bucketReviewState === "review-required"
              ? styles.caution
              : styles.safe
          }
        >
          <h3>Recipient bucket</h3>
          <strong>{draft.bucketLabel}</strong>
          <p>
            {draft.bucketReviewState === "review-required"
              ? (draft.bucketReviewReason ??
                "Classification needs review before action.")
              : draft.bucketReviewState === "legacy-unclassified"
                ? "This historical record has no stored bucket. It has not been inferred or relabeled."
                : "Stored classification evidence is available."}
          </p>
          {draft.bucketEvidenceReferences.length ? (
            <small>Evidence: {draft.bucketEvidenceReferences.join(", ")}</small>
          ) : null}
        </section>
      ) : null}
      <section>
        <h3>Outreach intent</h3>
        <p>{draft.intent}</p>
      </section>
      <section>
        <h3>Why this person</h3>
        <p>{draft.selectionReason}</p>
      </section>
      <section>
        <h3>Role relevance</h3>
        <p>
          {draft.roleRelevance} · {draft.lane}
        </p>
      </section>
      <section>
        <h3>Company evidence</h3>
        <p>{draft.companyEvidence}</p>
      </section>
      <section>
        <h3>Context</h3>
        <dl>
          <div>
            <dt>Track</dt>
            <dd>{draft.track}</dd>
          </div>
          <div>
            <dt>Location</dt>
            <dd>{draft.location}</dd>
          </div>
          <div>
            <dt>Industry</dt>
            <dd>{draft.industry}</dd>
          </div>
        </dl>
      </section>
      <section
        className={
          draft.blockedReason || draft.bucketReviewState === "review-required"
            ? styles.caution
            : styles.safe
        }
      >
        <h3>Safety state</h3>
        <strong>
          {draft.blockedReason || draft.bucketReviewState === "review-required"
            ? "Action blocked"
            : "Eligible at last check"}
        </strong>
        <p>
          {draft.blockedMessage ??
            (draft.bucketReviewState === "review-required"
              ? "Bucket evidence must be reviewed before approval or externalization."
              : "Mutable gates are rechecked by the server before externalization.")}
        </p>
      </section>
      <section className={styles.version}>
        <span>Methodology</span>
        <b>{draft.catalogVersion}</b>
        <small>{draft.factCount} approved evidence references</small>
      </section>
    </div>
  );
}
