import naics from "./reference/naics-2022.json";

const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const naicsTitles = new Map(naics.map(([code, title]) => [code, title]));
export const isPersonalNaicsCode = (value: string) => /^(?:\d{2,6}|31-33|44-45|48-49)$/.test(value);

export const PERSONAL_APOLLO_INDUSTRIES = [
  {label: "Information technology & services", value: "information technology & services"},
  {label: "Hospital & health care", value: "hospital & health care"},
  {label: "Financial services", value: "financial services"},
  {label: "Computer software", value: "computer software"},
  {label: "Higher education", value: "higher education"},
  {label: "Industrial automation", value: "industrial automation"},
  {label: "Research", value: "research"},
  {label: "Retail", value: "retail"},
] as const;

export function personalIndustryLabel(value: string) {
  return naicsTitles.get(value) ?? PERSONAL_APOLLO_INDUSTRIES.find(entry => entry.value === normalize(value))?.label ?? value;
}

export function personalIndustryFilters(selections: readonly string[]) {
  const codes: string[] = [], names: string[] = [];
  for (const value of selections.map(normalize)) {
    if (isPersonalNaicsCode(value)) codes.push(value); else names.push(value);
  }
  return [
    ...(codes.length ? [{kind: "naics" as const, values: codes}] : []),
    ...(names.length ? [{kind: "apollo" as const, values: names}] : []),
  ];
}

export type PersonalIndustryFilter = ReturnType<typeof personalIndustryFilters>[number];

export function personalIndustryMatches(filter: PersonalIndustryFilter, observed: readonly string[] | undefined) {
  return observed?.some(value => filter.values.some(selection => {
    const current = normalize(value);
    if (filter.kind === "apollo") return current === selection;
    const [lower, upper] = selection.split("-");
    if (!upper) return current.startsWith(lower);
    const sector = current.slice(0, 2);
    return sector >= lower && sector <= upper;
  })) ?? false;
}
