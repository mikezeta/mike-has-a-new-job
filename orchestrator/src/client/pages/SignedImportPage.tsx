import { PageHeader, PageMain } from "@client/components/layout";
import { Button } from "@/components/ui/button";
import { Copy, Download, FileJson, Upload } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

const SIGNED_IMPORT_TEMPLATE = `{
  "jobs": [
    {
      "jobId": "signed-job-id",
      "title": "Operations Manager",
      "company": "Company Name",
      "jobUrl": "https://company.example/jobs/operations-manager",
      "applyUrl": "https://company.example/jobs/operations-manager/apply",
      "companyUrl": "https://company.example",
      "location": "Barcelona, Spain",
      "datePosted": "2026-12-10",
      "description": "Role responsibilities and requirements, when available.",
      "salary": "€50,000–€60,000",
      "salaryMin": 50000,
      "salaryMax": 60000,
      "salaryCurrency": "EUR",
      "workSetting": "hybrid",
      "seniority": "Senior",
      "jobFamily": "Operations",
      "employmentType": "Full-time"
    }
  ]
}`;


const SIGNED_EXPORT_PROMPT = `Convert the Signed job search results in this conversation into a JobOps import payload.

Return valid JSON only, with this exact envelope:
{"jobs":[...]}

Include every job shown in the latest results, up to 50. Do not invent missing facts or silently exclude jobs. Use null for unknown optional values.

For each job include:
- jobId: Signed job ID
- title
- company
- jobUrl: original listing URL (preferred)
- applyUrl: direct apply URL when available
- companyUrl
- location: use one eligible location, preferably Spain if the role is available there
- datePosted: YYYY-MM-DD when known
- description: full job description only when available
- salary: original salary text
- salaryMin, salaryMax: numbers only when explicitly stated
- salaryCurrency: 3-letter currency code when known
- workSetting: remote, hybrid, on-site, remote-worldwide, or remote-in-country
- seniority
- jobFamily
- employmentType
- industry
- companyDescription

Preserve the Signed job IDs and original URLs exactly. Include all available facts, use null when unknown, and output no Markdown fences or commentary.`;

type ImportResult = {
  imported: number;
  duplicates: number;
  jobs: Array<{
    id: string;
    title: string;
    employer: string;
    jobUrl: string;
  }>;
};

type ApiResponse = {
  ok: boolean;
  data?: ImportResult;
  error?: { message?: string };
};

export const SignedImportPage: React.FC = () => {
  const navigate = useNavigate();
  const [payload, setPayload] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleImport = async () => {
    setError(null);
    setResult(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      setError("That is not valid JSON. Check the brackets, quotes and commas.");
      return;
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      !Array.isArray((parsed as { jobs?: unknown }).jobs)
    ) {
      setError('Expected a JSON object with a "jobs" array.');
      return;
    }

    setIsImporting(true);
    try {
      const response = await fetch("/api/signed/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const body = (await response.json()) as ApiResponse;
      if (!response.ok || !body.ok || !body.data) {
        throw new Error(body.error?.message ?? "The Signed import failed.");
      }
      setResult(body.data);
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : "The Signed import failed.",
      );
    } finally {
      setIsImporting(false);
    }
  };

  const copyExportPrompt = async () => {\n    try {\n      await navigator.clipboard.writeText(SIGNED_EXPORT_PROMPT);\n      setError(null);\n    } catch {\n      setError("Clipboard access was blocked. The export prompt is available in the app source.");\n    }\n  };\n\n  const copyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(SIGNED_IMPORT_TEMPLATE);
      setError(null);
    } catch {
      setError("Clipboard access was blocked. Select and copy the template below.");
    }
  };

  return (
    <>
      <PageHeader
        icon={Download}
        title="Signed Import Inbox"
        subtitle="Bring curated Signed roles into your private JobOps workspace"
      />
      <PageMain>
        <div className="mx-auto w-full max-w-4xl space-y-6">
          <section className="rounded-xl border border-border/70 bg-card p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-lg border border-border/60 bg-muted/40 p-2">
                <FileJson className="h-5 w-5 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold">Import from Signed</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Search roles with Signed in ChatGPT, ask for a JobOps JSON
                  batch, then paste it here. This bridge does not scrape Signed
                  or access your Signed session from the app.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">\n              <Button type="button" size="sm" variant="outline" onClick={() => void copyExportPrompt()}>\n                <Copy className="mr-2 h-4 w-4" />\n                Copy ChatGPT export prompt\n              </Button>\n              <span className="self-center text-xs text-muted-foreground">Paste it into this chat after running a Signed search.</span>\n            </div>\n\n            <div className="mt-5 space-y-2">
              <label htmlFor="signed-json" className="text-sm font-medium">
                Signed jobs JSON
              </label>
              <textarea
                id="signed-json"
                value={payload}
                onChange={(event) => setPayload(event.target.value)}
                placeholder={'Paste {"jobs": [...]} here'}
                spellCheck={false}
                className="min-h-[280px] w-full resize-y rounded-lg border border-input bg-background px-3 py-3 font-mono text-xs leading-5 outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="text-xs text-muted-foreground">
                Up to 100 jobs per batch. Jobs are added as Discovered; no CV
                tailoring, applications or emails are triggered automatically.
              </p>
            </div>

            {error ? (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => void handleImport()}
                disabled={isImporting || !payload.trim()}
              >
                <Upload className="mr-2 h-4 w-4" />
                {isImporting ? "Importing…" : "Import jobs"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPayload("");
                  setResult(null);
                  setError(null);
                }}
              >
                Clear
              </Button>
            </div>
          </section>

          <details className="rounded-xl border border-border/70 bg-card p-5">
            <summary className="cursor-pointer text-sm font-semibold">
              JSON format and example
            </summary>
            <p className="mt-3 text-sm text-muted-foreground">
              One object per job. Use the preferred eligible location for each
              job; the current JobOps job model stores one location per record.
              Include the Signed job ID to enable reliable duplicate detection.
            </p>
            <div className="mt-3 flex justify-end">
              <Button type="button" size="sm" variant="outline" onClick={() => void copyTemplate()}>
                Copy example
              </Button>
            </div>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-muted/50 p-3 text-xs leading-5">
              {SIGNED_IMPORT_TEMPLATE}
            </pre>
          </details>

          {result ? (
            <section
              aria-live="polite"
              className="rounded-xl border border-border/70 bg-card p-5"
            >
              <h2 className="font-semibold">Import complete</h2>
              <div className="mt-3 flex flex-wrap gap-6 text-sm">
                <p>
                  <span className="font-semibold tabular-nums">{result.imported}</span>{" "}
                  imported
                </p>
                <p className="text-muted-foreground">
                  <span className="font-semibold tabular-nums">{result.duplicates}</span>{" "}
                  duplicates skipped
                </p>
              </div>
              {result.jobs.length > 0 ? (
                <ul className="mt-4 divide-y divide-border/60">
                  {result.jobs.map((job) => (
                    <li key={job.id} className="py-2 text-sm">
                      <span className="font-medium">{job.title}</span>
                      <span className="text-muted-foreground"> · {job.employer}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <Button
                type="button"
                className="mt-4"
                onClick={() => navigate("/jobs/discovered")}
              >
                View discovered jobs
              </Button>
            </section>
          ) : null}
        </div>
      </PageMain>
    </>
  );
};
