import { useTranslation } from 'react-i18next';
import {
  DomainError,
  DuplicateNameError,
  EntityInUseError,
  LimitExceededError,
  ReservedEntityError,
} from '../../core/errors';

export function useDomainErrorMessage() {
  const { t } = useTranslation();

  return (err: unknown): string => {
    if (err instanceof LimitExceededError) {
      return t('errors.limitExceeded', {
        limit: Number(err.details?.limit ?? 100),
      });
    }
    if (err instanceof DuplicateNameError) {
      return t('errors.duplicateName', {
        entity: String(err.details?.entity ?? ''),
        name: String(err.details?.name ?? ''),
      });
    }
    if (err instanceof ReservedEntityError) {
      return t('errors.reservedEntity', {
        action: String(err.details?.action ?? ''),
        name: String(err.details?.name ?? ''),
      });
    }
    if (err instanceof EntityInUseError) {
      return t('errors.entityInUse', {
        entity: String(err.details?.entity ?? ''),
        reason: String(err.details?.reason ?? ''),
      });
    }
    if (err instanceof DomainError) {
      return err.message;
    }
    if (err instanceof Error) {
      return t('errors.generic', { message: err.message });
    }
    return t('errors.generic', { message: String(err) });
  };
}
