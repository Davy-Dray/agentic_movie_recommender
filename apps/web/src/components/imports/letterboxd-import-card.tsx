"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ME_QUERY_ROOT,
  type MeProfile,
  meQueryKey,
  useSupabaseUser,
} from "@/components/auth/use-auth-session";
import { Button } from "@/components/ui/button";
import { getAuthedApiClient } from "@/lib/api";

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MiB

interface LetterboxdProgress {
  type: "letterboxd_import";
  processedRows: number;
  totalRows: number;
}

interface LetterboxdSummary {
  type: "letterboxd_import";
  matchedCount: number;
  unmatchedCount: number;
  skippedCount: number;
}

interface ImportJob {
  id: string;
  type: "letterboxd_import" | "recommendation_refresh";
  status: "queued" | "running" | "completed" | "failed";
  progress: LetterboxdProgress | null;
  resultSummary: LetterboxdSummary | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

interface LatestImportData {
  job: ImportJob | null;
  importsRemainingToday: number;
  dailyImportLimit: number;
}

export interface LetterboxdImportCardProps {
  variant: "onboarding" | "account";
}

function latestImportKey(userId: string | null | undefined) {
  return ["letterboxd-import-latest", userId ?? "anonymous"] as const;
}

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const msg = (error as { message: unknown }).message;
    if (Array.isArray(msg)) {
      return msg.join(", ");
    }
    return String(msg);
  }
  return fallback;
}

export function LetterboxdImportCard({ variant }: LetterboxdImportCardProps) {
  const inputId = useId();
  const queryClient = useQueryClient();
  const { user } = useSupabaseUser();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientFileError, setClientFileError] = useState<string | null>(null);
  const [pollingJobId, setPollingJobId] = useState<string | null>(null);
  const handledJobIdsRef = useRef<Set<string>>(new Set());

  const latestQuery = useQuery<LatestImportData>({
    queryKey: latestImportKey(user?.id),
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/imports/letterboxd/latest");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not load Letterboxd import status"));
      }
      return data as LatestImportData;
    },
  });

  // Adopt server-reported active job on load if not already handled
  useEffect(() => {
    const serverJob = latestQuery.data?.job;
    if (
      serverJob &&
      (serverJob.status === "queued" || serverJob.status === "running") &&
      !pollingJobId &&
      !handledJobIdsRef.current.has(serverJob.id)
    ) {
      setPollingJobId(serverJob.id);
    }
  }, [latestQuery.data?.job, pollingJobId]);

  const jobQuery = useQuery<ImportJob>({
    queryKey: ["job", user?.id, pollingJobId],
    enabled: Boolean(user?.id && pollingJobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === "completed" || status === "failed") {
        return false;
      }
      return 2_000;
    },
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/jobs/{jobId}", {
        params: { path: { jobId: pollingJobId as string } },
      });
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not check import progress"));
      }
      return data as ImportJob;
    },
  });

  // Handle transition to completed or failed strictly once per jobId
  useEffect(() => {
    const job = jobQuery.data;
    if (!job || !pollingJobId || job.id !== pollingJobId) {
      return;
    }
    if (job.status === "completed" || job.status === "failed") {
      if (handledJobIdsRef.current.has(job.id)) {
        return;
      }
      handledJobIdsRef.current.add(job.id);
      setPollingJobId(null);

      queryClient.setQueryData<LatestImportData | undefined>(latestImportKey(user?.id), (prev) =>
        prev ? { ...prev, job } : prev,
      );

      if (job.status === "completed") {
        const matched = job.resultSummary?.matchedCount ?? 0;
        if (matched >= 5) {
          queryClient.setQueryData<MeProfile | undefined>(meQueryKey(user?.id), (prev) =>
            prev
              ? {
                  ...prev,
                  onboardingCompletedAt: prev.onboardingCompletedAt ?? new Date().toISOString(),
                }
              : prev,
          );
        }
        void queryClient.invalidateQueries({ queryKey: ME_QUERY_ROOT });
        void queryClient.invalidateQueries({ queryKey: ["recommendations", user?.id] });
        void queryClient.invalidateQueries({ queryKey: ["library", user?.id] });
        void queryClient.invalidateQueries({ queryKey: ["onboarding-deck", user?.id] });
        void queryClient.invalidateQueries({ queryKey: latestImportKey(user?.id) });
        toast.success(`Imported ${matched} Letterboxd ${matched === 1 ? "rating" : "ratings"}.`);
      } else {
        void queryClient.invalidateQueries({ queryKey: latestImportKey(user?.id) });
        toast.error(job.errorMessage ?? "Letterboxd import failed.");
      }
    }
  }, [jobQuery.data, pollingJobId, queryClient, user?.id]);

  // Stop polling cleanly if job polling itself errors
  useEffect(() => {
    if (jobQuery.isError && pollingJobId) {
      setPollingJobId(null);
      toast.error(jobQuery.error?.message ?? "Could not check import progress.");
    }
  }, [jobQuery.isError, jobQuery.error, pollingJobId]);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const client = getAuthedApiClient();
      const { data, error } = await client.POST("/v1/imports/letterboxd", {
        body: { file } as unknown as { file: string },
        bodySerializer: () => formData,
      });
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not upload your Letterboxd CSV"));
      }
      return data;
    },
    onSuccess: (data) => {
      setSelectedFile(null);
      setClientFileError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setPollingJobId(data.jobId);
      void queryClient.invalidateQueries({ queryKey: latestImportKey(user?.id) });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setClientFileError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setSelectedFile(null);
      setClientFileError("That file is empty. Please choose ratings.csv or diary.csv.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setSelectedFile(null);
      setClientFileError("File exceeds the 2 MB limit. Please upload a smaller CSV export.");
      return;
    }
    setSelectedFile(file);
  };

  const activePolledJob =
    pollingJobId && jobQuery.data && jobQuery.data.id === pollingJobId ? jobQuery.data : null;
  const displayedJob = activePolledJob ?? latestQuery.data?.job ?? null;
  const isImporting =
    uploadMutation.isPending ||
    Boolean(
      pollingJobId ||
        (displayedJob && (displayedJob.status === "queued" || displayedJob.status === "running")),
    );

  const importsRemaining = latestQuery.data?.importsRemainingToday ?? 5;
  const dailyLimit = latestQuery.data?.dailyImportLimit ?? 5;
  const canUpload = Boolean(selectedFile) && !isImporting && importsRemaining > 0;

  const progress =
    displayedJob?.progress?.type === "letterboxd_import" ? displayedJob.progress : null;
  const progressPct =
    progress && progress.totalRows > 0
      ? Math.min(100, Math.round((progress.processedRows / progress.totalRows) * 100))
      : 0;
  const summary =
    displayedJob?.resultSummary?.type === "letterboxd_import" ? displayedJob.resultSummary : null;

  return (
    <section
      aria-labelledby={`${inputId}-heading`}
      className="rounded-xl border border-border-subtle bg-surface p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2
            id={`${inputId}-heading`}
            className="flex items-center gap-2 font-display text-lg font-semibold text-ink sm:text-xl"
          >
            <FileSpreadsheet className="h-5 w-5 text-accent" aria-hidden="true" />
            {variant === "onboarding"
              ? "Or import your Letterboxd ratings"
              : "Import Letterboxd ratings"}
          </h2>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Upload <code className="rounded bg-elevated px-1.5 py-0.5 text-xs">ratings.csv</code> or{" "}
            <code className="rounded bg-elevated px-1.5 py-0.5 text-xs">diary.csv</code> from your
            Letterboxd data export (up to 500 rated films, max 2 MB).
          </p>
        </div>
      </div>

      {/* File picker + Import button */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label
          htmlFor={inputId}
          className="flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-strong bg-canvas px-3.5 py-2 text-sm text-ink transition-colors hover:bg-elevated"
        >
          <span className="truncate">
            {selectedFile ? selectedFile.name : "Choose ratings.csv or diary.csv..."}
          </span>
          <Upload className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            disabled={isImporting}
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <Button
          type="button"
          disabled={!canUpload}
          onClick={() => {
            if (selectedFile) {
              uploadMutation.mutate(selectedFile);
            }
          }}
          className="min-h-11 sm:w-auto"
        >
          {uploadMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Uploading...
            </>
          ) : (
            "Import CSV"
          )}
        </Button>
      </div>

      <p className="mt-2 text-xs text-ink-muted">
        {importsRemaining}/{dailyLimit} imports remaining today
      </p>

      {clientFileError ? (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{clientFileError}</span>
        </div>
      ) : null}

      {/* Active progress state */}
      {isImporting ? (
        <output
          aria-live="polite"
          className="mt-4 block space-y-2 rounded-lg border border-border-strong bg-elevated p-3.5"
        >
          <div className="flex items-center justify-between gap-2 text-sm text-ink">
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              {progress
                ? `Matching films (${progress.processedRows} of ${progress.totalRows})...`
                : "Preparing import..."}
            </span>
            {progress ? <span className="text-xs text-ink-muted">{progressPct}%</span> : null}
          </div>
          <div
            role="progressbar"
            aria-label="Letterboxd import progress"
            aria-valuemin={0}
            aria-valuemax={progress?.totalRows ?? 100}
            aria-valuenow={progress?.processedRows ?? 0}
            className="h-2 w-full overflow-hidden rounded-full bg-surface"
          >
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: progress ? `${progressPct}%` : "25%" }}
            />
          </div>
        </output>
      ) : null}

      {/* Completed summary */}
      {!isImporting && displayedJob?.status === "completed" && summary ? (
        <div className="mt-4 space-y-3 rounded-lg border border-positive/30 bg-elevated p-4">
          <div className="flex items-start gap-2 text-sm font-medium text-ink">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden="true" />
            <span>
              Import complete: {summary.matchedCount} matched, {summary.unmatchedCount} unmatched,{" "}
              {summary.skippedCount} skipped.
            </span>
          </div>

          {summary.matchedCount >= 5 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
              <span>Your personalized feed is refreshing from your Letterboxd ratings.</span>
              {variant === "onboarding" ? (
                <Button asChild size="sm">
                  <Link href="/" prefetch={false}>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    View your feed
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : variant === "onboarding" ? (
            <p className="text-xs text-ink-secondary">
              Import matched {summary.matchedCount} {summary.matchedCount === 1 ? "film" : "films"}{" "}
              — swipe a few starter cards above or upload a larger CSV to reach 5 films and unlock
              your feed.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Failed state */}
      {!isImporting && displayedJob?.status === "failed" ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3.5 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{displayedJob.errorMessage ?? "Could not import that CSV file."}</span>
        </div>
      ) : null}
    </section>
  );
}
