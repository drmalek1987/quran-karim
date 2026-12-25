# Google Play Data safety answers (from 4.9, voice donation v2)

Fill these in Play Console › App content › Data safety. They match `store/privacy-policy.html` (24 December 2026).
If the dataset is ever made public, or another kind of data is added, update both.

## Data collection and security
- Does your app collect or share any of the required user data types? **Yes** (only through the optional voice donation).
- Is all of the user data collected by your app encrypted in transit? **Yes** (HTTPS to the relay).
- Do you provide a way for users to request that their data is deleted? **Yes**: in-app «امسح كل تسجيلاتي» / "Delete all my recordings",
  and by email (the contact address in the policy).

## Data types
| Category › type | Collected | Shared | Optional? | Ephemeral? | Purposes |
|---|---|---|---|---|---|
| Audio › Voice or sound recordings | Yes | No | Optional (off by default, explicit consent) | No | App functionality (improving the recitation recogniser) |
| App activity › Other user-generated content (the verse text and word numbers of each clip) | Yes | No | Optional | No | App functionality |
| Device or other IDs (random per-install id made by the app, not the Android ID; the relay stores only its hash) | Yes | No | Optional | No | App functionality (deleting a device's clips, rate limits) |

Not collected: location (stays on the device), personal info, contacts, financial info, health, messages, photos, files,
calendar, web history, app interactions, crash logs, diagnostics.

## Automatic backup (5.57): no change to the form
Android's own backup copies one file (`files/keep/hifz.json`: hifz, reading, khatma, marks, notes) to the user's Google account.
The developer never receives it and cannot read it, so the answers above stay as they are. This is our reading: Google's
Data safety help page does not mention system backups. The privacy policy describes the backup; publish the new policy with 5.57.

"Shared" is **No**: Hugging Face only stores the data for the developer (a service provider), which Play does not count as sharing.

## Notes for review
- Uploads go to `https://drabdelraman-quran-voice-relay.hf.space` (the developer's relay), stored in the private dataset
  `DrAbdelraman/quran-voice-donations`.
- The microphone is only used in the memorisation test; see `store/PLAY-REVIEW.md`.

## Field by field in Play Console (checked 2026-11-12, Play build 5.20)
Play Console › Policy and programs › **App content** › **Data safety** › Start:
1. *Data collection and security*: Does your app collect or share any of the required user data types? → **Yes**.
   Is all of the user data collected by your app encrypted in transit? → **Yes**.
   Which of the following methods of account creation does your app support? → **My app does not allow users to create an account**.
   Do you provide a way for users to request that their data is deleted? → **Yes** (in-app button; optional URL: the privacy policy page).
2. *Data types*: tick only **Audio › Voice or sound recordings**, **App activity › Other user-generated content** and **Device or other IDs**.
   Nothing else (location is processed on the device only = not collected).
3. For each ticked type: Collected **Yes** · Shared **No** · Processed ephemerally **No** · Required or optional → **Users can choose
   whether this data is collected** · Purpose → **App functionality** only.
4. Preview → Save. The public card will read: "No data shared with third parties", "Data is encrypted in transit",
   "You can request that data be deleted", collected: Audio, App activity, Device or other IDs (optional).
