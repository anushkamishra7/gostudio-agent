// Account rules shared by the signup form (in the browser) and the auth routes (on the server).

export const MAX_EMAIL = 254;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 200;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isEmail(email: string): boolean {
  return email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** The password rules, each with whether it is met; the signup form shows these as a checklist. */
export function passwordChecks(pw: string): Array<{ id: string; label: string; ok: boolean }> {
  return [
    { id: "length", label: `At least ${MIN_PASSWORD} characters`, ok: pw.length >= MIN_PASSWORD },
    { id: "letter", label: "One letter", ok: /\p{L}/u.test(pw) },
    { id: "number", label: "One number", ok: /\d/.test(pw) },
  ];
}

export function passwordOk(pw: string): boolean {
  return pw.length <= MAX_PASSWORD && passwordChecks(pw).every((c) => c.ok);
}
