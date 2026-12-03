export interface ApiErrorPayload {
  ok: false;
  error: {
    code: string;
    message: string;
    fix: string;
    details?: unknown;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fix: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    fix: string,
    details?: unknown
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fix = fix;
    this.details = details;
  }

  toJSON(): ApiErrorPayload {
    return {
      ok: false,
      error: {
        code: this.code,
        message: this.message,
        fix: this.fix,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }
}

export function formatError(err: unknown): { status: number; body: ApiErrorPayload } {
  if (err instanceof ApiError) {
    return { status: err.status, body: err.toJSON() };
  }
  return {
    status: 500,
    body: {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'The request could not be completed due to an unexpected service error.',
        fix: 'Retry the action or inspect the Cerulea APIs service log.',
      },
    },
  };
}
