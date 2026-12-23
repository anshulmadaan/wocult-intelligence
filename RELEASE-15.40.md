# Wocult Intelligence v15.40

## Staff invitations

In Admin > User access, choose Add user and send an invitation for the Staff or Admin role. Pending users have no internal access. Each invitation expires after seven days. Resending replaces its link immediately. Revoking an unused invitation requires a new invitation before that user can join.

New users create their own password in Firebase Authentication and verify their email. Existing users can sign in with the invited address. Return to the original tab to finish activation, or reopen the latest invitation if the tab was closed.

## Operations

Deploy the Worker before GitHub Pages. No registry migration, rules deployment, Auth provider changes or Microsoft permission changes are needed. The Worker uses the existing studio mailbox. Email acceptance does not confirm inbox delivery. A send failure leaves a pending invitation that an Admin can resend.

The Worker stores a SHA-256 hash of a random 256-bit token. Activation consumes it and writes the audit event in the same version-checked commit. Invitation links are cleared from browser history on entry. Treat the original email and URL as private.

## Rollback

The prior Pages commit is e9514951448ae68f5a9a8b6d2192e1f23fbaf28b. Revert the frontend if necessary and keep the new access guards. The prior Worker version is e8de25e1-bf8d-4025-96ec-04708c0c99e8. Once invitations exist, do not revert to direct grants or the old restore logic. Disable invitation actions and activation in a forward Worker patch while retaining the guard against restoring unaccepted invitations. Preserve all access records and audit history.
