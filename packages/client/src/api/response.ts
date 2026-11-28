import i18n from '@client/lib/i18n';

type ApiError = { status: number; value: unknown };

export function apiError(error: ApiError, fallback?: string): Error {
  const { value } = error;
  const message =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'message' in value
        ? value.message
        : undefined;
  return new Error(
    typeof message === 'string' && message
      ? message
      : (fallback ?? i18n.t('api.requestFailed', { status: error.status })),
  );
}

export function responseData<T>(response: { data: T; error: ApiError | null }): NonNullable<T> {
  if (response.error) throw apiError(response.error);
  if (response.data == null) throw new Error(i18n.t('api.emptyResponse'));
  return response.data;
}
