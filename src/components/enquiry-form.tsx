"use client";

import { useActionState, useState } from "react";
import { BUDGETS } from "@/lib/constants";
import { submitEnquiryAction } from "@/server/actions";

type Values = {
  name: string;
  email: string;
  phone: string;
  company: string;
  service: string;
  budget: string;
  message: string;
  preferredContactTime: string;
};

const EMPTY: Values = {
  name: "",
  email: "",
  phone: "",
  company: "",
  service: "",
  budget: "",
  message: "",
  preferredContactTime: "",
};

export function EnquiryForm({
  services,
  idempotencyKey,
  submittedAt,
}: {
  services: string[];
  idempotencyKey: string;
  submittedAt: number;
}) {
  const [state, action, pending] = useActionState(submitEnquiryAction, { errors: {} });
  const [values, setValues] = useState<Values>(EMPTY);
  const errors = state.errors;
  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }
  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="submittedAt" value={submittedAt} />
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <label>
          Company website
          <input name="company_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {errors.form ? <p className="err">{errors.form}</p> : null}
      <Field label="Full name" name="name" value={values.name} onChange={(value) => set("name", value)} error={errors.name} required />
      <Field label="Email" name="email" type="email" value={values.email} onChange={(value) => set("email", value)} error={errors.email} required />
      <Field label="Phone" name="phone" value={values.phone} onChange={(value) => set("phone", value)} error={errors.phone} />
      <Field label="Company or site" name="company" value={values.company} onChange={(value) => set("company", value)} error={errors.company} />
      <label className="field">
        <span>Service</span>
        <select
          className="control"
          name="service"
          value={values.service}
          required
          onChange={(event) => set("service", event.target.value)}
        >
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
        <span>Budget range</span>
        <select className="control" name="budget" value={values.budget} onChange={(event) => set("budget", event.target.value)}>
          <option value="">Not sure yet</option>
          {BUDGETS.filter((budget) => budget !== "Not sure yet").map((budget) => (
            <option key={budget}>{budget}</option>
          ))}
        </select>
        {errors.budget ? <span className="err">{errors.budget}</span> : null}
      </label>
      <label className="field">
        <span>What needs doing</span>
        <textarea
          className="control min-h-28"
          name="message"
          required
          value={values.message}
          onChange={(event) => set("message", event.target.value)}
        />
        {errors.message ? <span className="err">{errors.message}</span> : null}
      </label>
      <Field
        label="Preferred time to talk"
        name="preferredContactTime"
        value={values.preferredContactTime}
        onChange={(value) => set("preferredContactTime", value)}
        error={errors.preferredContactTime}
      />
      {errors.idempotencyKey ? <p className="err">{errors.idempotencyKey}</p> : null}
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send enquiry"}
      </button>
    </form>
  );
}

function Field({
  label,
  name,
  value,
  onChange,
  error,
  type = "text",
  required = false,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="control"
        name={name}
        type={type}
        required={required}
        autoComplete="on"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <span className="err">{error}</span> : null}
    </label>
  );
}
