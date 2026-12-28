export interface User { id: string; name: string; email: string }

/** Either the token from an emailed link, or the email address and 6-digit code. */
export interface Proof { token?: string; email?: string; code?: string }

export interface AuthActionResult { success: boolean; error?: string; code?: string; user?: User; fields?: Record<string, string> }
