import { z } from "zod";

const line = (max: number) => z.string().trim().max(max);
export const educationChoices = [
  ["studying", "Currently studying"],
  ["completed", "Completed a degree or credential"],
  ["no-degree", "No degree or credential"],
  ["not-applicable", "Not applicable"],
] as const;

export const educationDetails = z.object({
  status: z.enum(["", ...educationChoices.map(([value]) => value)]),
  school: line(100),
  credential: line(100),
});
export const workDetails = z.object({
  status: z.enum(["", "has-work", "no-work"]),
  role: line(100),
  organization: line(100),
});
export type EducationDetails = z.infer<typeof educationDetails>;
export type WorkDetails = z.infer<typeof workDetails>;
export const blankEducation: EducationDetails = { status: "", school: "", credential: "" };
export const blankWork: WorkDetails = { status: "", role: "", organization: "" };

export function educationSummary(education?: EducationDetails) {
  return education ? [educationChoices.find(([status]) => status === education.status)?.[1],
    education.credential, education.school].filter(Boolean).join(" · ") : "";
}

export function workSummary(work?: WorkDetails) {
  if (!work?.status) return "";
  return work.status === "no-work" ? "No work experience yet" : [work.role, work.organization].filter(Boolean).join(" · ");
}

export const externalProfilePrompt = `Help me organize career facts for my NetworkPilot profile. Use only information I have explicitly shared. If you are unsure, use an empty string. Do not guess a degree, dates, employment, skills, or results. Leave out addresses, phone numbers, email addresses, names of other people, and confidential details.

Return only this JSON with the same keys:
{
  "education": { "status": "", "school": "", "credential": "" },
  "work": { "status": "", "role": "", "organization": "" },
  "project": ""
}

Education status can be "studying", "completed", "no-degree", "not-applicable", or empty. Work status can be "has-work", "no-work", or empty. Use at most one school or credential and one current or recent role. For project, use one short factual sentence (under 180 characters) about something I actually did, or leave it empty. Each other text field should be at most 100 characters. Do not include a recommendation or a message to send.`;

const externalShape = z.object({
  education: educationDetails.partial().optional(),
  work: workDetails.partial().optional(),
  project: line(180).optional(),
});

export function parseExternalCareerProfile(text: string) {
  const content = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  if (content.length > 6000) return null;
  try { return externalShape.parse(JSON.parse(content)); } catch { return null; }
}

type CareerInput = { education?: EducationDetails; work?: WorkDetails; background: string };
type ProposedFields = Partial<Pick<CareerInput, "education" | "work" | "background">>;

export function externalCareerSuggestions(
  current: CareerInput, proposal: NonNullable<ReturnType<typeof parseExternalCareerProfile>>,
): ProposedFields {
  const { education, work, project } = proposal;
  const { education: savedEducation, work: savedWork } = current;
  const result: ProposedFields = {};
  const hasEducation = savedEducation?.status === "studying" || savedEducation?.status === "completed";
  if ((education?.status === "studying" || education?.status === "completed") && !savedEducation?.status &&
      (education.school || education.credential))
    result.education = { ...blankEducation, ...education, status: education.status };
  else if ((education?.status === "no-degree" || education?.status === "not-applicable") && !savedEducation?.status)
    result.education = { ...blankEducation, status: education.status };
  else if (hasEducation && education && (!education.status || education.status === savedEducation.status) &&
      (!education.school || !savedEducation.school || education.school.toLowerCase() === savedEducation.school.toLowerCase()) &&
      (!education.credential || !savedEducation.credential || education.credential.toLowerCase() === savedEducation.credential.toLowerCase())) {
    // Require a known shared institution or credential before adding to a partially entered record.
    if ((savedEducation.school && education.school?.toLowerCase() === savedEducation.school.toLowerCase()) ||
        (savedEducation.credential && education.credential?.toLowerCase() === savedEducation.credential.toLowerCase())) {
      const school = savedEducation.school || education.school || "";
      const credential = savedEducation.credential || education.credential || "";
      if (school !== savedEducation.school || credential !== savedEducation.credential)
        result.education = { ...savedEducation, school, credential };
    }
  }
  if (work?.status === "has-work" && !savedWork?.status && work.role)
    result.work = { ...blankWork, ...work, status: "has-work" };
  else if (work?.status === "no-work" && !savedWork?.status)
    result.work = { ...blankWork, status: "no-work" };
  else if (savedWork?.status === "has-work" && (!work?.status || work.status === "has-work") && !savedWork.organization &&
      savedWork.role && work?.role?.toLowerCase() === savedWork.role.toLowerCase() && work.organization)
    result.work = { ...savedWork, organization: work.organization };
  if (project && !current.background.trim()) result.background = project;
  return result;
}
