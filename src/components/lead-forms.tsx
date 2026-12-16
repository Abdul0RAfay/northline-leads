"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { BUDGETS, PIPELINE_STATUSES, type PipelineStatus } from "@/lib/constants";
import { statusLabel } from "@/lib/format";
import {
  assignOwnerAction,
  createManualLeadAction,
  logTouchAction,
  moveStageAction,
  updateDetailsAction,
} from "@/server/actions";

export function StageOwner({
  leadId,
  status,
  ownerId,
  owners,
  canWrite,
}: {
  leadId: string;
  status: PipelineStatus;
  ownerId: string;
  owners: { id: string; name: string }[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  if (!canWrite) {
    return (
      <p className="text-[13px] text-muted">
        {statusLabel(status)} · {owners.find((owner) => owner.id === ownerId)?.name || "Unassigned"}
      </p>
    );
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {error ? <p className="err sm:col-span-2">{error}</p> : null}
      <label className="field">
        <span>Stage</span>
        <select
          className="control"
          value={status}
          onChange={async (event) => {
            const result = await moveStageAction(leadId, event.target.value);
            if (!result.ok) setError(result.error);
            else {
              setError("");
              router.refresh();
            }
          }}
        >
          {PIPELINE_STATUSES.map((item) => (
            <option key={item} value={item}>
              {statusLabel(item)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Owner</span>
        <select
          className="control"
          value={ownerId}
          onChange={async (event) => {
            const result = await assignOwnerAction(leadId, event.target.value);
            if (!result.ok) setError(result.error);
            else {
              setError("");
              router.refresh();
            }
          }}
        >
          <option value="">Unassigned</option>
          {owners.map((owner) => (
            <option key={owner.id} value={owner.id}>
              {owner.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function LogTouch({ leadId, canWrite }: { leadId: string; canWrite: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(logTouchAction, { error: "", saved: false });
  const [summary, setSummary] = useState("");
  const [cleared, setCleared] = useState(false);
  if (state.saved && !cleared) {
    setCleared(true);
    setSummary("");
  }
  if (!state.saved && cleared) setCleared(false);
  useEffect(() => {
    if (state.saved) router.refresh();
  }, [state.saved, router]);
  if (!canWrite) return null;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      {state.error ? <p className="err">{state.error}</p> : null}
      {state.saved ? <p className="text-[13px]">Saved.</p> : null}
      <div className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)]">
        <select className="control" name="type" defaultValue="call">
          <option value="call">Call</option>
          <option value="email">Email</option>
          <option value="meeting">Meeting</option>
          <option value="note">Note</option>
        </select>
        <textarea
          className="control min-h-16"
          name="summary"
          placeholder="What happened"
          required
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" name="completeFollowUp" />
          Complete the open follow-up
        </label>
        <label className="flex items-center gap-2 text-[13px]">
          Next
          <input className="control w-auto" type="datetime-local" name="nextFollowUpAt" />
        </label>
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Log"}
        </button>
      </div>
      <p className="text-[12px] text-muted">Times are Pakistan time.</p>
    </form>
  );
}

export function DetailsForm({
  lead,
  services,
  canWrite,
}: {
  lead: {
    id: string;
    name: string;
    email: string;
    phone: string;
    company: string;
    service: string;
    budget: string;
    message: string;
    preferredContactTime: string;
  };
  services: string[];
  canWrite: boolean;
}) {
  const [state, action, pending] = useActionState(updateDetailsAction, { error: "" });
  const [draft, setDraft] = useState(lead);
  const [seen, setSeen] = useState(lead.id);
  if (lead.id !== seen) {
    setSeen(lead.id);
    setDraft(lead);
  }
  function set<K extends keyof typeof lead>(key: K, value: (typeof lead)[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={lead.id} />
      {state.error ? <p className="err">{state.error}</p> : null}
      <label className="field">
        <span>Name</span>
        <input className="control" name="name" value={draft.name} disabled={!canWrite} onChange={(event) => set("name", event.target.value)} />
      </label>
      <label className="field">
        <span>Email</span>
        <input className="control" name="email" value={draft.email} disabled={!canWrite} onChange={(event) => set("email", event.target.value)} />
      </label>
      <label className="field">
        <span>Phone</span>
        <input className="control" name="phone" value={draft.phone} disabled={!canWrite} onChange={(event) => set("phone", event.target.value)} />
      </label>
      <label className="field">
        <span>Company or site</span>
        <input className="control" name="company" value={draft.company} disabled={!canWrite} onChange={(event) => set("company", event.target.value)} />
      </label>
      <label className="field">
        <span>Service</span>
        <select className="control" name="service" value={draft.service} disabled={!canWrite} onChange={(event) => set("service", event.target.value)}>
          {services.map((service) => (
            <option key={service}>{service}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Budget</span>
        <select className="control" name="budget" value={draft.budget} disabled={!canWrite} onChange={(event) => set("budget", event.target.value)}>
          <option value="">Not given</option>
          {BUDGETS.map((budget) => (
            <option key={budget}>{budget}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Message</span>
        <textarea className="control min-h-24" name="message" value={draft.message} disabled={!canWrite} onChange={(event) => set("message", event.target.value)} />
      </label>
      <label className="field">
        <span>Preferred time</span>
        <input
          className="control"
          name="preferredContactTime"
          value={draft.preferredContactTime}
          disabled={!canWrite}
          onChange={(event) => set("preferredContactTime", event.target.value)}
        />
      </label>
      {canWrite ? (
        <button className="btn btn-secondary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save details"}
        </button>
      ) : null}
    </form>
  );
}

function useFormKey() {
  const key = useRef("");
  return useSyncExternalStore(
    () => () => {},
    () => {
      if (!key.current) key.current = crypto.randomUUID();
      return key.current;
    },
    () => "",
  );
}

export function ManualLeadForm({ services }: { services: string[] }) {
  const [state, action, pending] = useActionState(createManualLeadAction, { errors: {} });
  const idempotencyKey = useFormKey();
  const [values, setValues] = useState({
    name: "",
    email: "",
    phone: "",
    company: "",
    service: "",
    budget: "",
    message: "",
    preferredContactTime: "",
  });
  const errors = state.errors;
  function set(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }
  return (
    <form action={action} className="max-w-xl space-y-3">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {errors.form ? <p className="err">{errors.form}</p> : null}
      <label className="field">
        <span>Name</span>
        <input className="control" name="name" required value={values.name} onChange={(event) => set("name", event.target.value)} />
        {errors.name ? <span className="err">{errors.name}</span> : null}
      </label>
      <label className="field">
        <span>Email</span>
        <input className="control" name="email" type="email" required value={values.email} onChange={(event) => set("email", event.target.value)} />
        {errors.email ? <span className="err">{errors.email}</span> : null}
      </label>
      <label className="field">
        <span>Phone</span>
        <input className="control" name="phone" value={values.phone} onChange={(event) => set("phone", event.target.value)} />
      </label>
      <label className="field">
        <span>Company or site</span>
        <input className="control" name="company" value={values.company} onChange={(event) => set("company", event.target.value)} />
      </label>
      <label className="field">
        <span>Service</span>
        <select className="control" name="service" required value={values.service} onChange={(event) => set("service", event.target.value)}>
          <option value="" disabled>
            Choose a service
          </option>
          {services.map((service) => (
            <option key={service}>{service}</option>
          ))}
        </select>
        {errors.service ? <span className="err">{errors.service}</span> : null}
      </label>
      <label className="field">
        <span>Budget</span>
        <select className="control" name="budget" value={values.budget} onChange={(event) => set("budget", event.target.value)}>
          <option value="">Not sure yet</option>
          {BUDGETS.filter((budget) => budget !== "Not sure yet").map((budget) => (
            <option key={budget}>{budget}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>What they asked for</span>
        <textarea className="control min-h-24" name="message" required value={values.message} onChange={(event) => set("message", event.target.value)} />
        {errors.message ? <span className="err">{errors.message}</span> : null}
      </label>
      <label className="field">
        <span>Preferred time</span>
        <input className="control" name="preferredContactTime" value={values.preferredContactTime} onChange={(event) => set("preferredContactTime", event.target.value)} />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending || !idempotencyKey}>
        {pending ? "Saving…" : "Save lead"}
      </button>
    </form>
  );
}
