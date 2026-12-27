/**
 * Clerk check (D-072): the phone sends its Clerk session token as `Authorization: Bearer <token>`;
 * clerkMiddleware verifies it with CLERK_SECRET_KEY, and requireUser takes the user id from it.
 */
import { clerkMiddleware, getAuth } from '@clerk/express';

export const clerk = clerkMiddleware();

export function requireUser(req, res, next) {
  const { userId } = getAuth(req);
  if (!userId) return res.status(401).json({ error: 'Sign in required' });
  req.userId = userId;
  next();
}
