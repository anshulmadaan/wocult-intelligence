# Wocult Intelligence v15.46

Fixes the "Page Unresponsive" freeze on the RSS tab. The News Tracker feed holds the whole sheet (66,540 rows) and takes about 20 seconds to arrive. If the reader had moved to another tab, every row was drawn there. A late reply now leaves the current tab alone, and rows older than 72 hours are dropped before any work is done on them. Returning to the tracker reuses the request already running.

Radar, Reddit, Official and Search had the same flaw with smaller lists and are fixed too.

Dashboard only. No Worker, migration or rules changes. To roll back, restore the v15.45 dashboard.
