import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
} from "@nestjs/common";
import type { Request, Response } from "express";

/**
 * Ensures Multer's default `PayloadTooLargeException` ("File too large") and
 * multipart `BadRequestException` include machine readable `code` fields
 * (`FILE_TOO_LARGE` and `INVALID_CSV_FILE`) matching `ErrorResponseDto`.
 */
@Catch(PayloadTooLargeException, BadRequestException)
export class CsvUploadExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception.getStatus();
    const raw = exception.getResponse();

    let code: string | undefined;
    let message: string | string[] = exception.message;
    let errorLabel = status === HttpStatus.PAYLOAD_TOO_LARGE ? "Payload Too Large" : "Bad Request";

    if (typeof raw === "object" && raw !== null) {
      const record = raw as Record<string, unknown>;
      if (typeof record.code === "string") {
        code = record.code;
      }
      if (typeof record.message === "string" || Array.isArray(record.message)) {
        message = record.message as string | string[];
      }
      if (typeof record.error === "string") {
        errorLabel = record.error;
      }
    }

    if (!code) {
      code = status === HttpStatus.PAYLOAD_TOO_LARGE ? "FILE_TOO_LARGE" : "INVALID_CSV_FILE";
    }

    response.status(status).json({
      statusCode: status,
      error: errorLabel,
      code,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
