# Wocult Intelligence v15.47

Adds the Desk screen for staff: drafts that need an editor, stories on hold, stories being written, published stories with their LinkedIn and Instagram state, and ideas nobody has answered. It covers email desk stories only.

The screen reads `GET /desk/board` on the `wocult-claude` Worker. The Worker checks the Firebase sign-in and the `staff_access` record on every request. Only Anshul and Divya are given links that open a story, because a story window acts in its editor's name. Publishing still needs the 6-digit code.

No database rules or migration changes. To roll back, restore the v15.46 dashboard.
