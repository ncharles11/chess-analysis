/** Base class for every error raised by pure domain code. */
export class DomainError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
    this.name = new.target.name;
  }
}

/** Raised by scaffold stubs. Every occurrence is a `TODO(dev-wizard)`. */
export class NotImplementedError extends DomainError {
  constructor(what: string) {
    super(`Not implemented yet: ${what}`, 'NOT_IMPLEMENTED');
  }
}

/** Raised when an AnalysisConfig violates its invariants (architecture.md §7). */
export class InvalidConfigError extends DomainError {
  constructor(message: string) {
    super(message, 'INVALID_CONFIG');
  }
}

/** Raised when a position / move is not legal or a FEN cannot be parsed. */
export class InvalidPositionError extends DomainError {
  constructor(message: string) {
    super(message, 'INVALID_POSITION');
  }
}
