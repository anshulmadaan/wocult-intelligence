# Wocult Intelligence v15.38

## To-do

Active staff and Admins can open To-do below Idea board, create team-visible tasks, assign one active colleague, change status and discuss work in real time. The creator and Admins can edit task content. Only Admins can confirm deletion, which removes the task and cleans up its comments.

Tasks start Open. Working on it shows who changed the status. Done records who completed the task and when. Reopening clears completion details. A task keeps its assignment if the person loses access. The board marks that assignment inactive until someone reassigns it.

All, My tasks, Open, Working on it, Done and Overdue filter the existing list locally. Unfinished overdue tasks come first, then other unfinished tasks, then completed tasks. Each group sorts dated tasks by due date and breaks ties by newest creation. Dates follow the viewer's local calendar. An overdue badge leaves the status colour visible.

## Data and security

The new paths are `todos/{taskId}` and `todos/{taskId}/comments/{commentId}`. Tasks use title, description, priority, status, assignedToEmail, assignedToName, dueDate, createdByUid, createdByEmail, createdByName, createdAt and updatedAt. Empty descriptions use an empty string. Optional due dates use YYYY-MM-DD or null. The existing registry supports pre-login grants, so normalized email identifies an assignee without requiring an Auth UID.

Status updates set statusChangedAt and statusChangedByUid, statusChangedByEmail and statusChangedByName. Done also sets completedAt, completedByUid, completedByEmail and completedByName. Comments store body, createdAt and the creator identity. Firestore enforces verified active access, authenticated authors, active assignments, server timestamps and separate content, assignment and status updates.

The picker uses a real-time staff_access query constrained to active records. Firestore returns full matching records to active staff, including grant and last-change metadata. Unfiltered registry listing, management and audit history stay Admin-only. The existing self-read rule is unchanged. No duplicate roster, production data migration, additional index or notification service is required.

## Validation and recovery

321 project tests and 37 Firebase emulator tests passed. Browser checks covered team filters, task ownership, assignment, completion, comments, deletion, navigation, guest isolation and cleanup across both themes at 360, 390, 430, 768 and 1440 pixels. The Idea Board suite and 1,736 responsive layout checks also passed.

If the feature must be withdrawn, remove the To-do entry and listener code, revert the picker permission and keep todos excluded from the catch-all with client access denied. Preserve all existing tasks and comments. Do not restore the old rules verbatim because their broad fallback would expose todos.
