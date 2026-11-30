import type { ErrorRequestHandler, RequestHandler } from 'express';
import {
  InvalidSearchQueryError,
  InvalidSymbolError,
  SymbolNotFoundError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from '../../domain/errors.js';
import { type ProblemDetails, sendProblem } from '../problem.js';

/** Single place that maps domain errors to HTTP responses. */
function toProblem(error: unknown): ProblemDetails | undefined {
  if (error instanceof InvalidSymbolError) {
    return { type: 'about:blank', title: 'Invalid symbol', status: 400, detail: error.message };
  }
  if (error instanceof InvalidSearchQueryError) {
    return { type: 'about:blank', title: 'Invalid search query', status: 400, detail: error.message };
  }
  if (error instanceof SymbolNotFoundError) {
    return { type: 'about:blank', title: 'Symbol not found', status: 404, detail: error.message };
  }
  if (error instanceof UpstreamTimeoutError) {
    return {
      type: 'about:blank',
      title: 'Upstream timeout',
      status: 504,
      detail: 'The market data provider took too long to respond. Please try again.',
    };
  }
  if (error instanceof UpstreamUnavailableError) {
    return {
      type: 'about:blank',
      title: 'Upstream unavailable',
      status: 502,
      detail: 'The market data provider is currently unavailable. Please try again later.',
    };
  }
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const problem = toProblem(error);
  if (problem) {
    // Upstream failures are operationally interesting; client errors are not.
    if (problem.status >= 500) req.log.warn({ err: error }, problem.title);
    sendProblem(res, problem);
    return;
  }
  req.log.error({ err: error }, 'Unhandled error');
  sendProblem(res, { type: 'about:blank', title: 'Internal Server Error', status: 500 });
};

export const notFoundHandler: RequestHandler = (req, res) => {
  sendProblem(res, {
    type: 'about:blank',
    title: 'Not Found',
    status: 404,
    detail: `No route for ${req.method} ${req.path}`,
  });
};
