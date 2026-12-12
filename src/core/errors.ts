export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_NAME'
  | 'RESERVED_ENTITY'
  | 'ENTITY_IN_USE'
  | 'LIMIT_EXCEEDED'
  | 'NOT_FOUND';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details?: Readonly<Record<string, string | number | boolean>>;

  constructor(
    code: DomainErrorCode,
    message: string,
    details?: Readonly<Record<string, string | number | boolean>>
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, details?: Readonly<Record<string, string | number | boolean>>) {
    super('VALIDATION_ERROR', message, details);
    this.name = 'ValidationError';
  }
}

export class DuplicateNameError extends DomainError {
  constructor(entity: string, name: string) {
    super('DUPLICATE_NAME', `${entity} "${name}" already exists`, { entity, name });
    this.name = 'DuplicateNameError';
  }
}

export class ReservedEntityError extends DomainError {
  constructor(action: string, name: string) {
    super('RESERVED_ENTITY', `Cannot ${action} reserved entity "${name}"`, { action, name });
    this.name = 'ReservedEntityError';
  }
}

export class EntityInUseError extends DomainError {
  constructor(entity: string, reason: string) {
    super('ENTITY_IN_USE', `${entity} cannot be deleted: ${reason}`, { entity, reason });
    this.name = 'EntityInUseError';
  }
}

export class LimitExceededError extends DomainError {
  constructor(limit: number, currentCount: number) {
    super(
      'LIMIT_EXCEEDED',
      `Free plan limit of ${String(limit)} user-created ledgers reached (${String(currentCount)}/${String(limit)}).`,
      { limit, currentCount }
    );
    this.name = 'LimitExceededError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super('NOT_FOUND', `${entity} "${id}" not found`, { entity, id });
    this.name = 'NotFoundError';
  }
}
