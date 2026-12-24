# Database rules, 24 December 2026

The final rule in `firestore.rules` let anyone read or change every collection not named in the file. It is removed. Collections without their own rule are now closed to all clients. The Worker is not affected because it uses a service account.

The task board's `tasks` and `members` collections now need active Staff or Admin access. Publish these rules only after the version of tasks.wocult.com with sign-in is live, or the board will show no tasks.

Rules do not deploy through GitHub. Publish them in Firebase, Firestore Database, Rules. To undo, use the previous version in that page's history. This reopens the database.
