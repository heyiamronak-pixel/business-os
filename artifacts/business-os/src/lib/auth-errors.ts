export function authErrorMessage(code: string | undefined, status: number): string {
  switch (code) {
    case "email_not_confirmed": return "Verify your email before signing in. Check your inbox or resend the verification email.";
    case "invalid_credentials": return "Email or password is incorrect. Check your details or reset your password.";
    case "user_already_exists": return "An account may already exist. Try signing in or resetting your password.";
    case "email_exists": return "An account may already exist. Try signing in or resetting your password.";
    case "weak_password": return "Choose a stronger password with at least 8 characters.";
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
