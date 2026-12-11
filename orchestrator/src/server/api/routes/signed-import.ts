import { toAppError } from "@infra/errors";
import { fail, ok } from "@infra/http";
import { logger } from "@infra/logger";
import * as jobsRepo from "@server/repositories/jobs";
import { type Request, type Response, Router } from "express";
import { z } from "zod";

export const signedImportRouter = Router();

const optionalText = (max: number) =>
  z.string().trim().max(max).nullish();

const signedJobSchema = z
  .object({
    jobId: optionalText(500),
    title: z.string().trim().min(1).max(500),
    company: z.string().trim().min(1).max(500),
    jobUrl: z.string().trim().url().max(2000).nullish(),
    applyUrl: z.string().trim().url().max(2000).nullish(),
    companyUrl: z.string().trim().url().max(2000).nullish(),
    location: optionalText(500),
    datePosted: optionalText(100),
    description: optionalText(40000),
    salary: optionalText(300),
    salaryMin: z.number().finite().nonnegative().nullish(),
    salaryMax: z.number().finite().nonnegative().nullish(),
    salaryCurrency: z.string().trim().length(3).nullish(),
    workSetting: z
      .enum(["remote", "hybrid", "on-site", "remote-worldwide", "remote-in-country"])
      .nullish(),
    seniority: optionalText(120),
    jobFamily: optionalText(120),
    employmentType: optionalText(120),
    industry: optionalText(200),
    companyDescription: optionalText(4000),
  })
  .superRefine((job, context) => {
    if (!job.jobUrl && !job.applyUrl) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide jobUrl or applyUrl for each Signed job.",
        path: ["jobUrl"],
      });
    }
    if (
      job.salaryMin != null &&
      job.salaryMax != null &&
      job.salaryMax < job.salaryMin
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "salaryMax must be greater than or equal to salaryMin.",
        path: ["salaryMax"],
      });
    }
  });

const signedImportSchema = z.object({
  jobs: z.array(signedJobSchema).min(1).max(100),
});

function clean(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * POST /api/signed/import
 *
 * Imports a curated batch of Signed jobs into the current private workspace.
 * Signed search stays in ChatGPT for now; this endpoint is the stable bridge
 * from those results into JobOps. Imports remain in "discovered" state and
 * never trigger AI processing or applications automatically.
 */
signedImportRouter.post("/import", async (req: Request, res: Response) => {
  try {
    const input = signedImportSchema.parse(req.body ?? {});
    const seenSourceIds = new Set<string>();
    const seenUrls = new Set<string>();
    const importedJobs: Array<{
      id: string;
      title: string;
      employer: string;
      jobUrl: string;
    }> = [];
    let duplicates = 0;

    for (const job of input.jobs) {
      const jobUrl = clean(job.jobUrl) ?? clean(job.applyUrl);
      if (!jobUrl) {
        // The schema refinement above guarantees this; keep a runtime guard.
        duplicates += 1;
        continue;
      }

      const sourceJobId = clean(job.jobId);
      if (
        seenUrls.has(jobUrl) ||
        (sourceJobId && seenSourceIds.has(sourceJobId))
      ) {
        duplicates += 1;
        continue;
      }

      seenUrls.add(jobUrl);
      if (sourceJobId) seenSourceIds.add(sourceJobId);

      const existingBySourceId = sourceJobId
        ? await jobsRepo.getJobBySourceJobId("signed", sourceJobId)
        : null;
      const existingByUrl = await jobsRepo.getJobByUrl(jobUrl);

      if (existingBySourceId || existingByUrl) {
        duplicates += 1;
        continue;
      }

      const created = await jobsRepo.createJob({
        source: "signed",
        sourceJobId,
        title: job.title.trim(),
        employer: job.company.trim(),
        employerUrl: clean(job.companyUrl),
        jobUrl,
        applicationLink: clean(job.applyUrl),
        location: clean(job.location),
        datePosted: clean(job.datePosted),
        jobDescription: clean(job.description),
        salary: clean(job.salary),
        salaryMinAmount: job.salaryMin ?? undefined,
        salaryMaxAmount: job.salaryMax ?? undefined,
        salaryCurrency: clean(job.salaryCurrency),
        isRemote: job.workSetting
          ? job.workSetting.startsWith("remote")
          : undefined,
        workFromHomeType: clean(job.workSetting),
        jobLevel: clean(job.seniority),
        jobFunction: clean(job.jobFamily),
        jobType: clean(job.employmentType),
        companyIndustry: clean(job.industry),
        companyDescription: clean(job.companyDescription),
      });

      importedJobs.push({
        id: created.id,
        title: created.title,
        employer: created.employer,
        jobUrl: created.jobUrl,
      });
    }

    logger.info("Signed import batch completed", {
      imported: importedJobs.length,
      duplicates,
      requested: input.jobs.length,
    });

    ok(res, {
      imported: importedJobs.length,
      duplicates,
      jobs: importedJobs,
    });
  } catch (error) {
    fail(res, toAppError(error));
  }
});
