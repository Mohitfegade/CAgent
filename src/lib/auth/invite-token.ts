/**
 * 32-byte hexadecimal CSPRNG invite token format regex (64 hex characters).
 */
export const TOKEN_REGEX = /^[0-9a-f]{64}$/i;

export const INVALID_OR_EXPIRED_INVITE_MESSAGE = 'Invalid or expired invitation link';

/**
 * Validates that an invitation token matches the 32-byte hexadecimal CSPRNG format (64 hex characters).
 */
export function isValidInviteToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_REGEX.test(token);
}
