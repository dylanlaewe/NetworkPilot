import { AUTHORITATIVE_OPERATING_COMPANY_DOMAINS } from "@/domain/targeting/authoritative-company-registry";
import { TARGET_COMPANIES } from "@/domain/targeting";
import { PERSONAL_TARGET_ROLES } from "./personal-discovery";
import onetTitles from "./reference/onet-titles.json";
import companyWebsites from "./reference/company-websites.json";
import naics from "./reference/naics-2022.json";
import { PERSONAL_APOLLO_INDUSTRIES } from "./personal-industries";

type CatalogKind = "title" | "company" | "industry";
export interface PersonalReferenceChoice {label: string; detail?: string; value?: string}

const key = (value: string) => value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
const words = (value: string) => value.split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
const defaultTitles = [
  ...PERSONAL_TARGET_ROLES, "Accountant", "Business Analyst", "Civil Engineer", "Clinical Research Coordinator",
  "Customer Success Manager", "Electrician", "Financial Analyst", "Graphic Designer", "Human Resources Manager",
  "Logistics Coordinator", "Mechanical Engineer", "Museum Curator", "Operations Manager", "Product Manager",
  "Project Manager", "Registered Nurse", "Research Scientist", "Sales Manager", "Technical Writer", "UX Designer",
];
const defaultCompanies = ["Microsoft", "Basecamp", "Intel", "Grand River Aseptic Manufacturing", "Airbnb", "Apple", "Boeing", "Cargill",
  "Capital One", "Build-A-Bear Workshop", "Datadog", "General Motors", "Fidelity Investments", "Google", "JPMorganChase",
  "Lockheed Martin", "NVIDIA", "Patagonia, Inc.", "ServiceNow", "Shield AI", "Snowflake", "United Parcel Service"];

const curatedCompanies: PersonalReferenceChoice[] = TARGET_COMPANIES.filter(company => company.enabled).map(company => ({
  label: company.canonicalName, detail: AUTHORITATIVE_OPERATING_COMPANY_DOMAINS[company.id],
}));
const publicCompanies: PersonalReferenceChoice[] = companyWebsites.flatMap(([label, domain]) =>
  typeof label === "string" ? [{label, detail: typeof domain === "string" ? domain : undefined}] : []);
const knownCompanies = new Map([...publicCompanies, ...curatedCompanies].map(choice => [key(choice.label), choice]));

export function personalReferenceCompanyWebsite(company: string) {
  return knownCompanies.get(key(company))?.detail;
}

const titleDefaults = defaultTitles.map(label => ({label}));
const companyDefaults = defaultCompanies.flatMap(label => knownCompanies.get(key(label)) ?? []);
const knownTitles = new Map([...onetTitles, ...defaultTitles].map(title => [key(title), title]));

export function personalReferenceTitle(value: string) {
  return knownTitles.get(key(value));
}

const indexes = {
  title: makeIndex([...titleDefaults, ...onetTitles.map(label => ({label}))]),
  company: makeIndex([...companyDefaults, ...curatedCompanies, ...publicCompanies]),
  industry: makeIndex([
    ...naics.filter(([code]) => code.length === 2 || code.includes("-")).map(([value,label]) => ({label,value,detail:`NAICS ${value}`})),
    ...PERSONAL_APOLLO_INDUSTRIES.map(choice => ({...choice, detail:"Apollo industry"})),
    ...naics.map(([value,label]) => ({label,value,detail:`NAICS ${value}`})),
  ]),
};

function makeIndex(choices: PersonalReferenceChoice[]) {
  const unique = new Map<string, PersonalReferenceChoice>();
  for (const choice of choices) {
    const identity = key(choice.value ?? choice.label);
    if (!unique.has(identity)) unique.set(identity, choice);
  }
  return [...unique.values()].map(choice => {
    const name = key(choice.label);
    return {name, choice, words: words(name)};
  });
}

export function personalReferenceCatalog(kind: CatalogKind, input = "", requestedOffset = 0) {
  const query = key(input), terms = words(query);
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset > 0 ? requestedOffset : 0;
  const limit = 25;
  const exact: PersonalReferenceChoice[] = [], prefix: PersonalReferenceChoice[] = [], related: PersonalReferenceChoice[] = [];
  const index = indexes[kind];
  for (const entry of query ? index : []) {
    const detail = key(entry.choice.detail ?? "");
    if (entry.name === query || detail === query || entry.choice.value === query) exact.push(entry.choice);
    else if (entry.name.startsWith(query) || detail.startsWith(query) || entry.choice.value?.startsWith(query)) prefix.push(entry.choice);
    else if (entry.name.includes(query) || terms.length > 0 && terms.every(term => entry.words.some(word => word.startsWith(term)))) related.push(entry.choice);
  }
  const choices = query ? [...exact, ...prefix, ...related] : index.slice(offset, offset + limit).map(entry => entry.choice);
  const count = query ? choices.length : index.length;
  return {choices: query ? choices.slice(offset, offset + limit) : choices, next: offset + limit < count ? offset + limit : null, count};
}
