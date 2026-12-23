# Wocult Intelligence v15.39

## Email verification

New email and password accounts now receive a verification link automatically. Unverified password users stay on Verify your email after sign-in or refresh. They can resend the link, check again after opening it, or sign out. A failed send can be retried without recreating the account.

After verification, Intelligence refreshes the session and checks existing access. Verification alone grants no staff privileges. Google sign-in, password reset and staff permissions are unchanged.

## Deployment and rollback

Frontend only. The existing Firebase email action handler offers a return to https://intelligence.wocult.com. No template, provider, registry or rules changes are required.

To roll back, revert this release commit on main and republish Pages. This removes the automatic send and verification panel. Existing accounts, verification flags and server-side staff protections remain intact.
