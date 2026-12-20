export type UserRole = 'customer' | 'partner' | 'staff' | 'admin';

export interface User {
  id: string;
  phone: string;
  email: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  avatarUrl: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface OtpRequest {
  phone: string;
}

export interface OtpVerify {
  phone: string;
  otp: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/** Customer sign-up after the OTP: see CustomerSignupRequest in signup.ts. */
export type RegisterRequest = import('./signup.js').CustomerSignupRequest;

export interface RegisterPartnerRequest {
  /** Proof the mobile number was verified, from verifyPartnerOtp(). */
  signupToken: string;
  email?: string;
  firstName: string;
  lastName: string;
  age: number;
  address: string;
  city: string;
  /** What the partner wants to do: groomer, walker, or both. */
  modes: ('grooming' | 'walking')[];
  /** Groomers only: also take cat grooming jobs (default true). */
  groomsCats?: boolean;
}

export interface AuthResponse {
  user: User;
  profile: UserProfile;
  tokens: AuthTokens;
}
