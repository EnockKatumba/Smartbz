SMARTBUZ — SETUP GUIDE
=====================

CONTENTS
- index.html: app entry point
- styles.css: app styling
- app.js: application logic
- config.js: Supabase project connection settings
- schema.sql: database tables, triggers and row-level security policies

RUNNING THE PROJECT
1. Extract the ZIP into a folder.
2. Open config.js and confirm URL_ is your Supabase project URL and KEY is your project's publishable key (or legacy anon key). Never put a service_role/secret key in browser code.
3. In your Supabase project, open SQL Editor and run schema.sql once.
4. Serve the folder using a local web server (recommended), or deploy the files to a static host such as Netlify or Vercel.
5. Open the deployed site and create a buyer or supplier account.

NOTE
This is a front-end web app connected to Supabase. It is not a native Android APK.
The ZIP is packaged with the project files at its root for easier extraction.
