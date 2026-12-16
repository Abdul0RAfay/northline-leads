export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppError";
  }
}

export class DuplicateKeyError extends AppError {
  readonly code = 11000;
  constructor() {
    super("Duplicate key");
    this.name = "DuplicateKeyError";
  }
}

export function isMongoDuplicate(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === 11000
  );
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof AppError) return error.message;
  return fallback;
}
