// Synthetic People Search and work-email responses for the local rehearsal.
const sectors = {
  healthcare: { name: "Fictional Harbor Clinic", primary_domain: "harbor-clinic.example", industry: "Hospital & Health Care", naics_codes: ["622110"] },
  finance: { name: "Fictional Ledger Cooperative", primary_domain: "ledger-coop.example", industry: "Financial Services", naics_codes: ["522130"] },
  industry: { name: "Fictional Forge Works", primary_domain: "forge-works.example", industry: "Industrial Automation", naics_codes: ["333249"] },
  education: { name: "Fictional Cedar College", primary_domain: "cedar-college.example", industry: "Higher Education", naics_codes: ["611310"] },
  energy: { name: "Fictional Sun Grid", primary_domain: "sun-grid.example", industry: "Renewables & Environment", naics_codes: ["221114"] },
  software: { name: "Fictional Orbit Studio", primary_domain: "orbit-studio.example", industry: "Software", naics_codes: ["541511"] },
  transport: { name: "Fictional Canal Logistics", primary_domain: "canal-logistics.example", industry: "Logistics and Supply Chain", naics_codes: ["488510"] },
  food: { name: "Fictional Orchard Foods", primary_domain: "orchard-foods.example", industry: "Food Production", naics_codes: ["311999"] },
  public: { name: "Fictional City Services", primary_domain: "city-services.example", industry: "Government Administration", naics_codes: ["921190"] },
} as const;

const contacts = [
  ["clinical", "Quinn", "Clinical Research Coordinator", "healthcare"],
  ["nurse", "Cameron", "Registered Nurse", "healthcare"],
  ["lab", "Sydney", "Medical Laboratory Scientist", "healthcare"],
  ["financial", "Blair", "Financial Analyst", "finance"],
  ["actuary", "Marin", "Actuary", "finance"],
  ["audit", "Sage", "Internal Auditor", "finance"],
  ["manufacturing", "Drew", "Manufacturing Engineer", "industry"],
  ["robotics", "Kit", "Robotics Technician", "industry"],
  ["safety", "Reese", "Industrial Hygienist", "industry"],
  ["librarian", "Rowan", "Academic Librarian", "education"],
  ["learning", "Jess", "Instructional Designer", "education"],
  ["solar", "Ari", "Solar Photovoltaic Installer", "energy"],
  ["wind", "Emerson", "Wind Turbine Technician", "energy"],
  ["software", "Finley", "Software Engineer", "software"],
  ["backend", "Milan", "Backend Engineer", "software"],
  ["data-engineer", "Shay", "Data Engineer", "software"],
  ["analytics-engineer", "Jo", "Analytics Engineer", "software"],
  ["supply", "Jules", "Supply Chain Analyst", "transport"],
  ["dispatch", "River", "Freight Dispatcher", "transport"],
  ["food", "Avery", "Food Scientist", "food"],
  ["urban", "Gray", "Urban Planner", "public"],
  ["trial-recruiter", "Lane", "Clinical Research Recruiter", "healthcare"],
  ["plant-manager", "Sky", "Plant Operations Manager", "industry"],
  ["finance-director", "Devon", "Director of Finance", "finance"],
  ["president", "Remy", "President", "food"],
  ["regional-president", "Morgan", "Regional President", "food", "unverified"],
  ["scoped-director", "Chris", "Director of Finance", "public", "wrong-domain"],
  ["unverified", "Tate", "Wildlife Biologist", "public", "unverified"],
  ["software-intern", "Dallas", "Software Engineer Intern", "software", "unverified"],
] as const;

export const personalRehearsalPeople = contacts.map(([id, firstName, title, sector, status]) => {
  const organization = sectors[sector];
  return {
    id: `personal-mock-qa-${id}`, first_name: firstName, last_name_obfuscated: "E***", title, organization,
    email: `${firstName.toLowerCase()}@${status === "wrong-domain" ? "elsewhere.example" : organization.primary_domain}`,
    email_status: status === "unverified" ? "unverified" : "verified",
  };
});

export const rehearsalRateLimitTitle = "Rehearsal Rate Limit";
