import { describe, expect, it } from "vitest";
import { personalReferenceCatalog } from "./reference-catalog";

describe("Personal offline search directories", () => {
  it("offers substantial default and searchable occupations across job families", () => {
    const {choices, count, next} = personalReferenceCatalog("title");
    expect(count).toBeGreaterThanOrEqual(45_791);
    expect(choices).toHaveLength(25);
    expect(personalReferenceCatalog("title", "", next!).choices[0]).not.toEqual(choices[0]);
    for (const title of ["Museum Curator", "Electrician", "Clinical Research Coordinator"])
      expect(personalReferenceCatalog("title", title).choices[0]?.label).toBe(title);
  });

  it("offers large and smaller public employers and resolves known website suggestions", () => {
    expect(personalReferenceCatalog("company").count).toBeGreaterThanOrEqual(9_585);
    for (const [label, detail] of [["Basecamp", "basecamp.com"], ["Intel", "intel.com"]]) {
      expect(personalReferenceCatalog("company", label).choices[0]).toEqual({label, detail});
      expect(personalReferenceCatalog("company", detail).choices).toContainEqual({label, detail});
    }
    expect(personalReferenceCatalog("company", "ZZZ imaginary custom employer").choices).toEqual([]);
  });

  it("searches industries by official title and code across distinct sectors", () => {
    expect(personalReferenceCatalog("industry").count).toBe(2_133);
    for (const [value,label] of [["622110","General Medical and Surgical Hospitals"], ["336411","Aircraft Manufacturing"], ["311811","Retail Bakeries"], ["522110","Commercial Banking"]]) {
      const expected = {label, value, detail:`NAICS ${value}`};
      expect(personalReferenceCatalog("industry",value).choices[0]).toEqual(expected);
      expect(personalReferenceCatalog("industry",label).choices).toContainEqual(expected);
    }
    expect(personalReferenceCatalog("industry","hospital & health care").choices[0]?.value).toBe("hospital & health care");
  });
});
