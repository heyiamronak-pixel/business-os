export function authErrorMessage(code: string | undefined, status: number): string {
  switch (code) {
    case "email_not_confirmed": return "Verify your email before signing in. Check your inbox or resend the verification email.";
    case "invalid_credentials": return "Email or password is incorrect. Check your details or reset your password.";
    case "user_already_exists": return "An account may already exist. Try signing in or resetting your password.";
    case "email_exists": return "An account may already exist. Try signing in or resetting your password.";
    case "weak_password": return "Choose a stronger password with at least 12 characters.";
    case "same_password": return "Choose a different password from your previous password.";
    case "otp_expired": return "This email link has expired. Request a new one.";
    case "over_email_send_rate_limit": return "The verification email limit has been reached. If you already created your account, check your inbox and spam folder for the existing confirmation link. Do not create another account. If a new email is needed, try again when the hourly email limit resets.";
    case "over_request_rate_limit": return "Too many requests. Please wait before trying again.";
    case "signup_disabled": return "Account creation is currently unavailable.";
    case "email_address_not_authorized": return "Email delivery is restricted in this preview. Contact the workspace administrator.";
  }
  if (status === 429) return "Too many requests. Please wait a minute before trying again.";
  if (status >= 500) return "The authentication service is temporarily unavailable. Please try again.";
  return "We could not complete that request. Check your details and try again.";
}

export class AuthRequestError extends Error {
  constructor(public readonly code: string | undefined, public readonly status: number, public readonly retryAfterSeconds = 0) {
    super(authErrorMessage(code, status));
    this.name = "AuthRequestError";
  }
}
export function retryDelaySeconds(code: string | undefined, status: number, retryAfter: string | null): number {
  if (status !== 429) return 0;
  const seconds = retryAfter !== null && /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter) : 0;
  const date = retryAfter && !seconds ? Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000) : 0;
  const reported = Math.max(seconds || 0, Number.isFinite(date) ? date : 0);
  return reported > 0 ? reported : code === "over_email_send_rate_limit" ? 3600 : 60;
}
export function newPasswordError(password: string): string | null {
  if (password.length < 12) return "Use at least 12 characters for your password.";
  if (/^(.)\1+$/.test(password) || /^\d+$/.test(password)) return "Use a stronger password, not repeated characters or numbers alone.";
  return null;
}
