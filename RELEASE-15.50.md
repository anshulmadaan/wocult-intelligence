# Wocult Intelligence v15.50

Adds Today, the first screen staff see: drafts and posts waiting for an editor, the most-read story of the week, what is coming up, what was done today, and the goals to 30 June. Home and every other section are unchanged and stay in the menu.

It reads `GET /desk/board?view=today` on the `wocult-claude` Worker, with the same sign-in and staff checks as Desk. Anshul and Divya can ask for one follow-up idea to the most-read story. The idea comes back by email and nothing is written or published until an editor picks it. The goals are kept in the desk's own database, not in this repository.

No database rules or migration changes. To roll back, restore the v15.49 dashboard. The Worker can stay as it is.
