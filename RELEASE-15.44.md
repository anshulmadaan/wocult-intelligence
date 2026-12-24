# Wocult Intelligence v15.44

AI requests (`/generate`) now need a signed-in staff member, an approved guest writer, or the key of an open interview. The Worker fixes the model, caps the length, allows only web search, and limits requests per minute. The feed reader (`/proxy`) only opens the news feeds used by the dashboard.

Headlines sent to Webflow keep the capitals the editor typed. A long view is saved when it reaches review, and submitting it updates that same record.

No migration or rules deployment is required. Deploy the dashboard and Worker together. Dashboard tabs left open from v15.43 must be refreshed before AI features work.

To roll back, restore the v15.43 dashboard and Worker together.
