import { UserRole } from './user-role';

export interface AuthenticatedUser {
  sub: string;
  email: string;
  /** Optional for compatibility with tokens issued before role claims existed. */
  role?: UserRole;
}
