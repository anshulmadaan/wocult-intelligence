# wocult-claude

A private connector that lets Claude work in Wocult Intelligence. It is separate from `wocult-news-proxy`. Claude's tools cannot publish live, change staff access or delete stories.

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

## Editorial desk

Ideas and drafts are emailed from studio@wocult.com to the two editors, through the private `DeskMail` entrypoint of `wocult-news-proxy`. Their choices are kept in the D1 database `wocult-desk`. A story is published only by this Worker, only after an editor gives the 6-digit code, and only if the Webflow draft still matches the version that was emailed.

| Secret | Value |
|---|---|
| `DESK_LINK_KEY` | random, signs the links in the emails |
| `DESK_CODE` | the 6-digit publish code, known only to the editors |
| `DESK_FIRE_URL`, `DESK_FIRE_TOKEN` | from the scheduled task's API trigger, so a click starts Claude at once |

When one editor picks an idea, the other gets a short email and cannot pick it too. An idea one editor passed cannot be picked by the other. While one has asked for changes to a draft, the other sees that and waits for the new draft. Each draft email offers three pictures and three headlines, and says where the story will appear. The editors choose the headline and the place on the publish page. They can also write their own headline there. Send changes and Publish are two separate buttons: an own headline always comes back in a new draft for a second review, and Publish refuses while a change or an own headline is still in a box. The named places and the Webflow switches behind them are in `src/places.js`; the Featured spots and What's Hot are offered only when the D1 `meta` row `leads_ready` is `1`, which needs the page order that uses the Section lead switch to be live on wocult.com. Editors answer with the buttons in the email. Reading email replies is switched off; it would need `DESK_READ_REPLIES` set to `on` and the Microsoft permission `Mail.Read`, limited to studio@wocult.com. To stop the desk, delete `DESK_CODE` (no publishing) or `DESK_LINK_KEY` (no links).

News on cards (31 December 2026): just above the code box, the publish page asks whether the story goes on News on cards. Nothing is published or scheduled without a Yes or No, and a missing answer never uses up a code try. The answer is kept by the story's address, in the `meta` row `cards:/news/<slug>` or `cards:/posts/<slug>`, and the story window shows it and can change it until the cards are up. Once a Yes story's LinkedIn post has gone out, the minute task in `src/cards.js` takes that set's carousel, drops the lines that point to the first comment, draws each card as the carousel was drawn, adds the set to the Webflow collections named in `WEBFLOW_CARDS_COLLECTION_ID` and `WEBFLOW_CARD_SLIDES_COLLECTION_ID`, and publishes only those items. With no carousel (LinkedIn dropped, or a single picture), both editors get one email instead. Stories that went live without the question, such as ones published straight in Webflow, are asked in the next ideas email; for those a Yes only switches on a set made by hand.

`desk_email_editor` sends an ordinary email from studio@wocult.com to Anshul, Divya or both, when one of them asks for it in a chat. It takes a name, not an address, so it cannot write to anyone else. The same email goes once, and at most 20 go in 24 hours (`src/editorMail.js`).

## Turn it off

Remove the connector in Claude to stop using it. To cut off access at once, delete the `wocult-claude` Worker in Cloudflare. Changing `ACCESS_PASSWORD` stops new sign-ins but does not end an existing one.

## Test

`npm test` runs everything against stand-in services. It never contacts Firebase or Webflow.

## LinkedIn posts
When a story goes live, the email has a "Work on socials" button. Claude writes three angles and calls `desk_send_social`. `src/art.js` holds the one fixed template (photo, big number, carousel) and the colour for each section. Cloudflare's browser (`BROWSER`) draws the artwork, and it is kept in the R2 bucket `wocult-desk-art` (`DESK_ART`). An editor posts an angle on Wocult's LinkedIn page with the 6-digit code, through Buffer (`src/buffer.js`, secret `BUFFER_API_KEY`), or downloads the artwork and posts by hand. Set `BUFFER_FIRST_COMMENT` to `on` only with a paid Buffer plan.

## Instagram posts
After a LinkedIn post has gone, the page offers the same post for Instagram (`forInstagram` in `src/desk.js`). A separate set of options can still be made with the older button in earlier emails. Records are in their own table (`instagram`). The editors get single images and a carousel and choose one. A carousel is sent to Buffer as an ordinary post with one picture for each slide (`slideImages` in `src/art.js`). `NETWORKS` in `src/desk.js` holds what differs between the two. 
The editors share Instagram posts by hand from a phone, because music can be added to a photo post only in the Instagram app. The page saves the pictures, copies the caption and has an "I have posted it" button. Posting through Buffer is built but off. To use it, connect the Instagram account in Buffer and set `instagram_auto` to `1` in the `meta` table.
