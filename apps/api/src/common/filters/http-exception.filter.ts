import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { ErrorResponseDto } from "../dto/error-response.dto";

export type ServerErrorReporter = (exception: unknown, request: Request) => void;

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly onServerError?: ServerErrorReporter) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = "Internal Server Error";
    let code: string | undefined;
    let message = "An unexpected error occurred";
    let details: string[] | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === "string") {
        message = body;
        error = exception.name;
      } else if (typeof body === "object" && body !== null) {
        const record = body as Record<string, unknown>;
        error = typeof record.error === "string" ? record.error : exception.name;
        if (typeof record.code === "string") {
          code = record.code;
        }

        if (Array.isArray(record.message)) {
          message = "Validation failed";
          details = record.message.map(String);
        } else if (typeof record.message === "string") {
          message = record.message;
        }
      }
    }

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR && this.onServerError) {
      this.onServerError(exception, request);
    }

    const payload: ErrorResponseDto = {
      statusCode,
      error,
      ...(code ? { code } : {}),
      message,
      ...(details ? { details } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(payload);
  }
}
