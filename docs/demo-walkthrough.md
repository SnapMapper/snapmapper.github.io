# Showing Snap Mapper to a colleague (Teams call)

A run sheet for a 20–30 minute walkthrough: you share your iPad's screen in demo mode while your
colleague installs the app on their own iPad and follows along.

## Before the call

On your iPad:

1. **Update.** Open Snap Mapper with internet on. If "A new version is ready" shows, tap
   **Reload now**. On **Data → Storage**, the offline copy should be 1.19.0 or later.
2. **Back up your real cases.** On **Data**, tap **Share backup…** and save it to Files. Demo mode
   doesn't touch them, but it's a good habit to show anyway.
3. **Start demo mode.** On **Data**, tap **Start demo mode**, then confirm. The nav bar shows
   **Demo mode · made-up cases**, and you'll have about three months of made-up cases with
   made-up sites and operators.
4. **Quiet the iPad.** Turn on Do Not Disturb, so no notifications appear on the shared screen.
   Set Auto-Lock to Never (Settings → Display & Brightness) so the screen doesn't sleep while
   you talk.
5. **Share the iPad's screen in Teams.** In the meeting on the iPad, tap **More (…) → Share →
   Share screen → Start Broadcast**. Then switch to Snap Mapper.

Have ready for your colleague:

- the address: **https://snapmapper.github.io**
- your team's **site and operator list** file, if you use one (**Data → Share the list…**). Send
  the file in the Teams chat. Tell them the password some other way, such as by phone or in
  person, never in the same chat as the file.

## Running order

1. **What it is (1 min)**
   - It timestamps mapping and ablation cases.
   - It holds no patient data.
   - Everything stays on that iPad. It works in airplane mode and has no server.
   - After 7 days a case keeps only its weekday and month, with times counted from Patient on
     table.
2. **Their install (5 min)**
   1. They open **https://snapmapper.github.io** in Safari on their iPad.
   2. They tap **Share → Add to Home Screen → Add**.
   3. They open Snap Mapper **from the Home Screen**, not from Safari.
   4. Setup walks them through three steps:
      - **Keep my data.**
      - **This iPad's code:** tap **Suggest one**. Not their name.
      - **Sites and operators:** import the list file you sent, then unlock it with the password.
        Or skip this step for now.
3. **New case (2 min)**
   - Pick the case side: **Left (transseptal)** whenever the case crosses into the LA, even PVI
     plus CTI. **Right only** for everything else.
   - Pick the site and operator. They're kept for the next case.
   - Tap the procedure type, which starts the case.
4. **Live screen (5–8 min)**: start a demo Affera case and tap through it.
   - **Next milestone** is the big button that stamps the next step in order.
   - **First lesion** and **Last lesion** replace the per-tap Ablation button on Affera cases.
     Tap Last lesion again after any touch-up.
   - **Map:** tap a chamber to start a map. The next tap on anything else ends it.
   - **Advanced:** lesion sets. Starting a set marks First lesion if it's missing, and tapping
     Last lesion ends any set still running.
   - **Undo last tap**, **Note**, and tap a recent tap to correct its time.
   - **This iPad is on my Left / Right:** flip it to show the layout mirroring.
   - Keyboard or foot pedal, if they have one: Down arrow is Ablation, Up arrow is Next milestone.
   - **End case.**
5. **After the case (2 min)**
   - Fill in fluoro time, disease, sedation, registry and outcome.
   - **Reopen live** and **Delete case** are at the top of that screen.
6. **Cases (1 min)**
   - The list of cases, with filters.
   - **Needs attention** shows cases with a missing stamp. The demo has a couple.
7. **Dashboard (3 min)**
   - Use the 3-month filter.
   - Filter by procedure type, site and operator.
   - Point out the medians and the per-case chart.
8. **Excel export (3 min)**
   1. On **Data**, tap **Share Excel file…** and send it to Files or Teams.
   2. Open it: the **Dashboard** sheet comes first, then **Charts**, then **Cases**, **Events**
      and **Summary**.
   3. Demo files are named `snap-mapper-DEMO-…`, so they can't be confused with real data.
9. **Keeping data safe (2 min)**
   - Show the warning on the Data tab. Removing the app or clearing Safari's website data can
     delete every case.
   - Share a backup before either, and regularly anyway: the Data tab gets an orange dot after 7
     days without an export.
   - **Merge** combines another iPad's backup with theirs. **Restore** replaces everything with
     the backup.
   - Updates arrive by themselves as a **Reload now** banner, with no need to reinstall.
10. **Finish**
    - On **Data**, tap **Leave demo mode**. The demo cases are deleted and your real cases come
      back.
    - Stop the broadcast.

## If something goes wrong

- **Their app shows the old name or icon:** that's only cosmetic. The Home Screen keeps the name
  and icon from when the app was added.
- **"Open Snap Mapper from the Home Screen first" warning:** they're in a Safari tab. Close it and
  open the app from the Home Screen.
- **Names show as codes only (S1, OP2):** the list is locked. Go to **Data → Sites and operators →
  Unlock names…** and enter the password. In demo mode the password is `demo-demo`.
