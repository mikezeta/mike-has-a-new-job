import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startServer, stopServer } from "./test-utils";

describe.sequential("Signed import API route", () => {
  let server: Server;
  let baseUrl: string;
  let closeDb: () => void;
  let tempDir: string;

  beforeEach(async () => {
    ({ server, baseUrl, closeDb, tempDir } = await startServer());
  });

  afterEach(async () => {
    await stopServer({ server, closeDb, tempDir });
  });

  it("imports a Signed job as discovered without auto-tailoring", async () => {
    const response = await fetch(`${baseUrl}/api/signed/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jobs: [
          {
            jobId: "signed-role-100",
            title: "Operations Lead",
            company: "Example Company",
            jobUrl: "https://jobs.example.com/operations-lead",
            applyUrl: "https://jobs.example.com/operations-lead/apply",
            location: "Barcelona, Spain",
            datePosted: "2026-12-10",
            salary: "€50,000–€60,000",
            salaryMin: 50000,
            salaryMax: 60000,
            salaryCurrency: "EUR",
            workSetting: "hybrid",
            seniority: "Senior",
            jobFamily: "Operations",
            employmentType: "Full-time",
            description: "Own customer operations and service delivery.",
          },
        ],
      }),
    });

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.imported).toBe(1);
    expect(body.data.duplicates).toBe(0);
    expect(body.data.jobs[0]).toMatchObject({
      title: "Operations Lead",
      employer: "Example Company",
      jobUrl: "https://jobs.example.com/operations-lead",
    });

    const jobResponse = await fetch(
      `${baseUrl}/api/jobs/${body.data.jobs[0].id}`,
    );
    const jobBody = await jobResponse.json();
    expect(jobBody.data).toMatchObject({
      source: "signed",
      sourceJobId: "signed-role-100",
      status: "discovered",
      salaryMinAmount: 50000,
      salaryMaxAmount: 60000,
      salaryCurrency: "EUR",
      workFromHomeType: "hybrid",
    });
  });

  it("deduplicates repeated Signed IDs and listing URLs within a batch", async () => {
    const response = await fetch(`${baseUrl}/api/signed/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jobs: [
          {
            jobId: "signed-role-200",
            title: "Customer Operations Manager",
            company: "Example Company",
            jobUrl: "https://jobs.example.com/customer-ops",
          },
          {
            jobId: "signed-role-200",
            title: "Customer Operations Manager",
            company: "Example Company",
            jobUrl: "https://jobs.example.com/customer-ops-updated",
          },
          {
            jobId: "another-id",
            title: "Customer Operations Manager",
            company: "Example Company",
            jobUrl: "https://jobs.example.com/customer-ops",
          },
        ],
      }),
    });

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.imported).toBe(1);
    expect(body.data.duplicates).toBe(2);
  });

  it("deduplicates an already imported Signed job across requests", async () => {
    const payload = {
      jobs: [
        {
          jobId: "signed-role-300",
          title: "Head of Operations",
          company: "Example Company",
          jobUrl: "https://jobs.example.com/head-of-operations",
        },
      ],
    };

    const first = await fetch(`${baseUrl}/api/signed/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const second = await fetch(`${baseUrl}/api/signed/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const firstBody = await first.json();
    const secondBody = await second.json();
    expect(firstBody.data.imported).toBe(1);
    expect(secondBody.data.imported).toBe(0);
    expect(secondBody.data.duplicates).toBe(1);
  });

  it("rejects empty batches and jobs without a usable URL", async () => {
    const empty = await fetch(`${baseUrl}/api/signed/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobs: [] }),
    });
    expect(empty.status).toBe(400);

    const missingUrl = await fetch(`${baseUrl}/api/signed/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jobs: [
          {
            jobId: "signed-role-400",
            title: "Operations Manager",
            company: "Example Company",
          },
        ],
      }),
    });
    expect(missingUrl.status).toBe(400);
  });
});
