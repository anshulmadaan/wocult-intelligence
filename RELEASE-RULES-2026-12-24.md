# Database rules, 24 December 2026

The final rule in `firestore.rules` let anyone read or change every collection not named in the file. It is removed. Collections without their own rule are now closed to all clients. The Worker is not affected because it uses a service account.

This also closes `tasks` and `members`, which only the retired board at tasks.wocult.com used. Its data is kept, and stays visible in the Firebase console.

Rules do not deploy through GitHub. Publish them in Firebase, Firestore Database, Rules. To undo, use the previous version in that page's history. This reopens the database.
