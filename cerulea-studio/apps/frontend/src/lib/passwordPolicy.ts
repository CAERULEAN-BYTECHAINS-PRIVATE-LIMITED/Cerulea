// apps/frontend/src/lib/passwordPolicy.ts
//
// One password policy for every place a password is chosen: sign-up, the
// reset / set-password page, and change password in settings. The same rules
// are enforced on the server, so the checklist people see is exactly what
// the server accepts.

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt only reads the first 72 bytes, so anything longer would be silently cut.
export const PASSWORD_MAX_LENGTH = 72;

/** Every character that counts as a symbol. Shown to people next to the password box. */
export const PASSWORD_SYMBOLS = "!@#$%^&*()-_=+[]{};:'\",.<>/?\\|`~";

export type PasswordRule = { id: string; label: string; test: (pw: string) => boolean };

export const PASSWORD_RULES: PasswordRule[] = [
  { id: 'length', label: `At least ${PASSWORD_MIN_LENGTH} characters`, test: (pw) => pw.length >= PASSWORD_MIN_LENGTH },
  { id: 'upper', label: 'One uppercase letter (A-Z)', test: (pw) => /[A-Z]/.test(pw) },
  { id: 'lower', label: 'One lowercase letter (a-z)', test: (pw) => /[a-z]/.test(pw) },
  { id: 'number', label: 'One number (0-9)', test: (pw) => /[0-9]/.test(pw) },
  { id: 'symbol', label: 'One symbol from the list below', test: (pw) => pw.split('').some((c) => PASSWORD_SYMBOLS.includes(c)) },
];

/** Human-readable reasons a password is not accepted; empty when it is. */
export function passwordProblems(pw: unknown): string[] {
  if (typeof pw !== 'string' || pw.length === 0) return ['Password is required.'];
  const problems = PASSWORD_RULES.filter((r) => !r.test(pw)).map((r) => r.label);
  if (pw.length > PASSWORD_MAX_LENGTH) problems.push(`No more than ${PASSWORD_MAX_LENGTH} characters`);
  return problems;
}

export function isStrongPassword(pw: unknown): boolean {
  return passwordProblems(pw).length === 0;
}

/** One-line message for an API error response. */
export function passwordProblemMessage(pw: unknown): string | null {
  const p = passwordProblems(pw);
  if (!p.length) return null;
  if (p.length === 1 && p[0] === 'Password is required.') return p[0];
  return `Password needs: ${p.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(', ')}.`;
}
