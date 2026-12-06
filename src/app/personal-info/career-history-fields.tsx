"use client";

import { useId } from "react";
import { blankEducation, blankWork, educationChoices, type EducationDetails, type WorkDetails } from "@/application/personal-profile/career-history";

export function EducationFields({ value = blankEducation, onChange }: {
  value?: EducationDetails;
  onChange: (value: EducationDetails) => void;
}) {
  const id = useId();
  return <>
    <div>
      <label htmlFor={id}>Education status</label>
      <select id={id} value={value.status} onChange={event => {
        const status = event.target.value as EducationDetails["status"];
        onChange(status === "studying" || status === "completed" ? { ...value, status } : { ...blankEducation, status });
      }}>
        <option value="">Choose a status</option>
        {educationChoices.map(([status, label]) => <option key={status} value={status}>{label}</option>)}
      </select>
    </div>
    {(value.status === "studying" || value.status === "completed") && <>
      <label>School or training provider<input value={value.school} maxLength={100}
        onChange={event => onChange({ ...value, school: event.target.value })} /></label>
      <label>Degree, field of study, or credential<input value={value.credential} maxLength={100}
        onChange={event => onChange({ ...value, credential: event.target.value })} /></label>
    </>}
  </>;
}

export function ExperienceFields({ value = blankWork, onChange }: {
  value?: WorkDetails;
  onChange: (value: WorkDetails) => void;
}) {
  const id = useId();
  return <>
    <div>
      <label htmlFor={id}>Work experience</label>
      <select id={id} value={value.status} onChange={event => {
        const status = event.target.value as WorkDetails["status"];
        onChange(status === "has-work" ? { ...value, status } : { ...blankWork, status });
      }}>
        <option value="">Choose an option</option>
        <option value="has-work">I have work or internship experience</option>
        <option value="no-work">No work experience yet</option>
      </select>
    </div>
    {value.status === "has-work" && <>
      <label>Current or most recent job title<input value={value.role} maxLength={100}
        onChange={event => onChange({ ...value, role: event.target.value })} /></label>
      <label>Employer or organization (optional)<input value={value.organization} maxLength={100}
        onChange={event => onChange({ ...value, organization: event.target.value })} /></label>
    </>}
  </>;
}
