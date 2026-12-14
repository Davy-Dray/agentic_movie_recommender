import { InjectQueue } from "@nestjs/bullmq";
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Queue } from "bullmq";
import { toBackgroundJobDto } from "../recommendations/jobs.service";
import {
  DAILY_IMPORT_LIMIT,
  IMPORT_ENQUEUE_TIMEOUT_MS,
  LETTERBOXD_IMPORT_JOB,
  LETTERBOXD_IMPORT_QUEUE,
  MAX_CSV_FILE_BYTES,
  SAFE_IMPORT_ERRORS,
} from "./imports.constants";
import type { LatestLetterboxdImportResponseDto, LetterboxdImportResponseDto } from "./imports.dto";
import { ImportsRepository } from "./imports.repository";

export interface UploadedCsvFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface LetterboxdImportJobData {
  backgroundJobId: string;
  userId: string;
  csvText: string;
}

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    private readonly repo: ImportsRepository,
    @Optional() @InjectQueue(LETTERBOXD_IMPORT_QUEUE) private readonly importQueue?: Queue,
  ) {}

  async startLetterboxdImport(
    userId: string,
    file: UploadedCsvFile | undefined,
  ): Promise<LetterboxdImportResponseDto> {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new BadRequestException({
        code: "INVALID_CSV_FILE",
        message: "Please attach a non empty Letterboxd CSV file",
      });
    }

    if (file.buffer.length > MAX_CSV_FILE_BYTES) {
      throw new HttpException(
        {
          code: "FILE_TOO_LARGE",
          message: "CSV file exceeds the 2 MB size limit",
        },
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }

    // Reject binary/UTF-16 files containing NUL bytes
    if (file.buffer.includes(0)) {
      throw new BadRequestException({
        code: "INVALID_CSV_FILE",
        message: "Uploaded file is not a valid UTF 8 CSV file",
      });
    }

    let csvText: string;
    try {
      csvText = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
    } catch {
      throw new BadRequestException({
        code: "INVALID_CSV_FILE",
        message: "Uploaded file is not valid UTF 8 text",
      });
    }

    const stripped = (csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText).trim();
    if (stripped.length === 0) {
      throw new BadRequestException({
        code: "INVALID_CSV_FILE",
        message: "Uploaded CSV file is empty",
      });
    }

    const outcome = await this.repo.triggerLetterboxdImport(userId);
    if (outcome.status === "user_inactive") {
      throw new ForbiddenException({
        code: "ACCOUNT_SCHEDULED_FOR_DELETION",
        message: "Account is not active",
      });
    }
    if (outcome.status === "quota_exceeded") {
      throw new HttpException(
        {
          code: "IMPORT_QUOTA_EXCEEDED",
          message: `You have reached the daily limit of ${DAILY_IMPORT_LIMIT} Letterboxd imports. Try again tomorrow.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!outcome.job) {
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_IMPORT_ERRORS.QUEUE_UNAVAILABLE,
      });
    }

    if (outcome.status === "ok") {
      await this.enqueueImportJob(outcome.job.id, userId, csvText);
    }

    return {
      jobId: outcome.job.id,
      status: outcome.job.status,
      importsRemainingToday: outcome.importsRemainingToday,
    };
  }

  async getLatestImport(userId: string): Promise<LatestLetterboxdImportResponseDto> {
    const state = await this.repo.getLatestImportState(userId);
    return {
      job: state.job ? toBackgroundJobDto(state.job) : null,
      importsRemainingToday: state.importsRemainingToday,
      dailyImportLimit: DAILY_IMPORT_LIMIT,
    };
  }

  private async enqueueImportJob(
    backgroundJobId: string,
    userId: string,
    csvText: string,
  ): Promise<void> {
    if (!this.importQueue) {
      await this.repo.markJobFailed(backgroundJobId, SAFE_IMPORT_ERRORS.QUEUE_UNAVAILABLE);
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_IMPORT_ERRORS.QUEUE_UNAVAILABLE,
      });
    }

    const payload: LetterboxdImportJobData = { backgroundJobId, userId, csvText };
    const addPromise = this.importQueue.add(LETTERBOXD_IMPORT_JOB, payload, {
      jobId: backgroundJobId,
      removeOnComplete: true,
      removeOnFail: true,
      attempts: 2,
      backoff: { type: "exponential", delay: 5_000 },
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const bullJob = await Promise.race([
        addPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("BullMQ enqueue timed out")),
            IMPORT_ENQUEUE_TIMEOUT_MS,
          );
        }),
      ]);
      if (bullJob.id) {
        await this.repo.attachBullmqJobId(backgroundJobId, String(bullJob.id));
      }
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue letterboxd_import job ${backgroundJobId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      await this.repo.markJobFailed(backgroundJobId, SAFE_IMPORT_ERRORS.QUEUE_UNAVAILABLE);
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_IMPORT_ERRORS.QUEUE_UNAVAILABLE,
      });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
