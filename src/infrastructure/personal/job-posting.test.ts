import { expect, it, vi } from "vitest";
import { jobPostingEndpoint, loadJobPosting, publicPostingAddress } from "./job-posting";

it("only constructs public ATS API requests and discards supplied query parameters", () => {
  expect(jobPostingEndpoint("https://job-boards.greenhouse.io/my-company/jobs/406?gh_src=campaign")?.url.href)
    .toBe("https://boards-api.greenhouse.io/v1/boards/my-company/jobs/406");
  expect(jobPostingEndpoint("https://jobs.eu.lever.co/example/0cd13a14-16ce-4096-aa65-7f12b94e2d2b")?.url.hostname)
    .toBe("api.eu.lever.co");
  for (const url of [
    "http://job-boards.greenhouse.io/team/jobs/1",
    "https://job-boards.greenhouse.io.evil.example/team/jobs/1",
    "https://job-boards.greenhouse.io:444/team/jobs/1",
    "https://owner@job-boards.greenhouse.io/team/jobs/1",
    "https://job-boards.greenhouse.io/team/jobs/1/apply",
    "https://jobs.lever.co/team/%2Fetc",
    "https://127.0.0.1/team/jobs/1",
  ]) expect(jobPostingEndpoint(url)).toBeUndefined();
});

it("pins only public IPv4 destinations", () => {
  for (const address of ["0.0.0.0", "127.0.0.1", "10.1.2.3", "100.64.0.1", "169.254.169.254",
    "172.16.1.1", "192.168.0.1", "192.0.2.1", "198.18.0.1", "203.0.113.1", "::1", "::ffff:8.8.8.8"])
    expect(publicPostingAddress(address)).toBe(false);
  expect(publicPostingAddress("8.8.8.8")).toBe(true);
});

it("returns plain posting details and gives fallbacks for unsupported or unavailable postings", async () => {
  const transport = vi.fn(async () => ({ title: " Product Analyst ", company_name: "Example Lab", content: "&lt;p&gt;Reports &amp; metrics&lt;/p&gt;" }));
  expect(await loadJobPosting("https://boards.greenhouse.io/example/jobs/456", transport)).toEqual({
    posting: { title: "Product Analyst", company: "Example Lab", description: "Reports & metrics" },
  });
  expect(await loadJobPosting("https://example.org/jobs/1", transport)).toHaveProperty("error", expect.stringContaining("paste"));
  expect(transport).toHaveBeenCalledTimes(1);
  const unavailable = vi.fn(async () => { throw new Error("private transport detail"); });
  expect(await loadJobPosting("https://boards.greenhouse.io/example/jobs/456", unavailable)).toEqual({
    error: "This posting could not be loaded. Paste its title, company, and description below.",
  });
  const lever = vi.fn(async () => ({ text: "Data Analyst", descriptionPlain: "Build reports" }));
  expect(await loadJobPosting("https://jobs.lever.co/example/0cd13a14-16ce-4096-aa65-7f12b94e2d2b", lever))
    .toEqual({ posting: { title: "Data Analyst", company: "", description: "Build reports" } });
});
