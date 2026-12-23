# Wocult Intelligence v15.37

## Idea Board status and filters

Open an idea and select Open, Working on it or Closed. Changes save immediately. Any active staff member or Admin can change status, including reopening a closed idea. Selecting Working on it shows your name. When a colleague is already working on the idea, choose **I'm working on it** to take over.

Cards show priority and status together. Open keeps the normal surface, Working on it uses pastel yellow and Closed uses warm grey. Both tints adapt to dark mode. All, Open, Working on it and Closed filter the existing live list without changing its newest-first order or adding queries.

## Data and permissions

New ideas store `status: "open"`. Missing status also displays and filters as Open. No migration is needed. A status change sets `status`, `statusChangedAt`, `statusChangedByUid`, `statusChangedByEmail`, `statusChangedByName` and `updatedAt`. The working state also sets `workingByUid`, `workingByEmail` and `workingByName`. Leaving it removes those three fields.

Firestore checks the authenticated identity, server time and a separate list of allowed status fields. Creator and Admin content editing, Admin deletion, comment rules and original creation metadata remain intact. Revoked and unregistered users have no board access. Refresh older tabs before creating ideas because new writes must include Open.

## Verification and recovery

321 project tests and 35 Firebase emulator tests passed, including cross-user live updates, legacy records and denied mixed edits. Chrome covered 320, 360, 390, 430, 768, 820, 1366 and 1920 pixels in both themes. The broader responsive suite passed 1,736 layout checks.

If recovery is needed, retain the v15.36 access registry enforcement. Disable the status action and keep the status-compatible create and content validation in a corrective release. Restoring the v15.36 rules unchanged would prevent edits on ideas that now have status fields. Preserve all idea documents and comments.
