# wocult-claude

A private connector that lets Claude work in Wocult Intelligence. It is separate from `wocult-news-proxy` and does not change it. It cannot publish live, change staff access or delete stories.

## Set up

1. Deployment is automatic. When a change in this folder reaches `main`, Cloudflare runs `npm test` and then deploys. A failed test stops the deployment.

2. In Cloudflare, open Workers & Pages > wocult-claude > Settings > Variables and Secrets. Add four entries of type Secret:

   | Name | Value |
   |---|---|
   | `FIREBASE_CLIENT_EMAIL` | `client_email` from the Firebase service account file |
   | `FIREBASE_PRIVATE_KEY` | the whole `private_key` value from the same file |
   | `WEBFLOW_TOKEN` | a Webflow API token with CMS read and write only |
   | `ACCESS_PASSWORD` | a new password of at least 20 characters, used nowhere else |

3. In Claude, add a custom connector with the address `https://wocult-claude.anmadaan.workers.dev/mcp`, then sign in with `ACCESS_PASSWORD`.

4. In the connector's tool permissions, leave these five on "ask": `create_webflow_draft`, `decide_brief`, `review_guest_story`, `manage_comment`, `manage_unsent`.

## Turn it off

Remove the connector in Claude to stop using it. To cut off access at once, delete the `wocult-claude` Worker in Cloudflare. Changing `ACCESS_PASSWORD` stops new sign-ins but does not end an existing one.

## Test

`npm test` runs everything against stand-in services. It never contacts Firebase or Webflow.
