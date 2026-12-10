import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { REQUEST_ID_HEADER } from '../logging/logger.config';

/**
 * One consistent error-response shape for the whole API:
 *
 *   { statusCode, error, message, requestId, path, timestamp }
 *
 * - HttpExceptions (including class-validator 400s) keep their status and
 *   message (the `message` array from validation is preserved so the web app
 *   can show per-field errors).
 * - Anything else becomes a generic 500 — we never leak an internal error
 *   message or stack to the client, but we log the full error server-side with
 *   the requestId so it can be found.
 */
export interface ErrorResponseBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId?: string;
  path: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();

    const requestId =
      req.id ?? (req.headers[REQUEST_ID_HEADER] as string | undefined);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let message: string | string[] = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') {
        message = response;
        error = exception.name;
      } else {
        const body = response as {
          message?: string | string[];
          error?: string;
        };
        message = body.message ?? exception.message;
        error = body.error ?? exception.name;
      }
    }

    const payload: ErrorResponseBody = {
      statusCode: status,
      error,
      message,
      requestId,
      path: req.url,
      timestamp: new Date().toISOString(),
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // Full detail stays server-side; the client only gets the generic payload.
      this.logger.error(
        { requestId, path: req.url, err: exception },
        'Unhandled error',
      );
    }

    res.status(status).json(payload);
  }
}
