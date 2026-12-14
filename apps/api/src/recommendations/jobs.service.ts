import type { BackgroundJob } from "@movie-app/db";
import { Injectable, NotFoundException } from "@nestjs/common";
import type {
  AnyBackgroundJobProgressDto,
  AnyBackgroundJobResultSummaryDto,
  BackgroundJobDto,
} from "./recommendations.dto";
import { RecommendationsRepository } from "./recommendations.repository";

@Injectable()
export class JobsService {
  constructor(private readonly repo: RecommendationsRepository) {}

  async getOwnedJob(userId: string, jobId: string): Promise<BackgroundJobDto> {
    const job = await this.repo.getOwnedJob(userId, jobId);
    if (!job) {
      throw new NotFoundException({
        code: "JOB_NOT_FOUND",
        message: "Background job not found",
      });
    }
    return toBackgroundJobDto(job);
  }
}

export function toBackgroundJobDto(job: BackgroundJob): BackgroundJobDto {
  const progress: AnyBackgroundJobProgressDto | null =
    job.progress &&
    (job.progress.type === "recommendation_refresh" || job.progress.type === "letterboxd_import")
      ? job.progress
      : null;

  const resultSummary: AnyBackgroundJobResultSummaryDto | null =
    job.resultSummary &&
    (job.resultSummary.type === "recommendation_refresh" ||
      job.resultSummary.type === "letterboxd_import")
      ? job.resultSummary
      : null;

  return {
    id: job.id,
    type: job.type,
    status: job.status,
    progress,
    resultSummary,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt ? job.startedAt.toISOString() : null,
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
  };
}
