# LearnStream Git History Cleanup & Credential Rotation Runbook

> **Important:** Although `HEAD` on `main` (`server/.env.example`) currently contains safe placeholders only and `.gitignore` properly excludes all `.env` / `.env.*` runtime files, earlier commits in the Git history exposed non-placeholder environment values. Treat every credential active during those commits as compromised until rotated and purged from Git history.

---

## 1. Historical Git Exposure Summary

| Affected Commits | File Path | Exposed Secret Categories (Values Omitted) |
| --- | --- | --- |
| `e23a30a` (`Initial commit: LearnStream MERN platform`)<br>`6944fbb` (`Remove sensitive values from environment template`) | `server/.env.example` | `MONGO_URI` (Atlas username/password/cluster)<br>`JWT_ACCESS_SECRET`<br>`JWT_REFRESH_SECRET`<br>`SMTP_USER` / `SMTP_PASS` (Gmail App Password)<br>`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (Test Mode) |

*Clean status check:* `BREVO_API_KEY`, `RESEND_API_KEY`, and `server/.env` / `client/.env` runtime files were **not** committed to Git history. Current `HEAD` (`server/.env.example`) uses placeholder strings only.

---

## 2. Mandatory Credential Rotation Checklist

Complete these steps **before** rewriting Git history, and immediately update the rotated values in Render (Backend), Cloudflare Pages / Vercel (Frontend), and your local `.env` files:

1. **MongoDB Atlas (`MONGO_URI`)**
   - In MongoDB Atlas -> **Database Access**, either edit the database user password (generate a strong 32+ character password) or create a replacement user and delete the old user once Render deploys with the new `MONGO_URI`.
   - Verify IP Access List matches your Render outbound IP policy.
2. **JWT Signing Secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`)**
   - Generate two **distinct** 64-byte random hex secrets:
     ```bash
     node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
     ```
   - Update both `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in Render.
   - Rotating both secrets immediately invalidates all previously issued `accessToken`, `refreshToken`, `login_challenge`, `download`, and `stream` JWTs (all existing users cleanly re-authenticate on their next request or refresh).
3. **Gmail App Password (`SMTP_USER`, `SMTP_PASS`)**
   - In Google Account -> **Security -> 2-Step Verification -> App passwords**, revoke the previously created LearnStream app password and generate a new 16-character password for local SMTP testing.
4. **Razorpay Test Mode API Keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`)**
   - In Razorpay Dashboard (**Test Mode**) -> **Account & Settings -> API Keys**, regenerate your Test API Key pair.
   - If using webhooks, rotate the Webhook Secret under **Account & Settings -> Webhooks** and update `RAZORPAY_WEBHOOK_SECRET` in Render.
5. **Brevo / Resend API Keys (`BREVO_API_KEY`, `RESEND_API_KEY`)**
   - Even though neither key was committed in Git, rotate both keys periodically or if ever shared outside the Render environment dashboard.

---

## 3. Safe Git History Cleanup (`git-filter-repo`)

Because `git filter-repo` rewrites commit hashes, coordinate with any collaborators first and keep a local backup clone. **Do not skip taking a fresh mirror backup before rewriting history.**

```bash
# 1. Create a fresh backup mirror outside your working copy
git clone --mirror https://github.com/pranavreddy1721/LearnStream.git learnstream-backup.git

# 2. Install git-filter-repo (if not installed)
pip install --user git-filter-repo

# 3. Create a working mirror clone to sanitize
git clone --mirror https://github.com/pranavreddy1721/LearnStream.git learnstream-clean.git
cd learnstream-clean.git

# 4. Create a literal expressions file (DO NOT commit expressions.txt!) listing ONLY the compromised strings to scrub
cat << 'EOF' > /tmp/expressions.txt
LITERAL_OLD_MONGO_URI==>mongodb+srv://<username>:<password>@<cluster>.mongodb.net/learnstream
LITERAL_OLD_JWT_ACCESS==>replace_with_at_least_32_character_random_access_secret
LITERAL_OLD_JWT_REFRESH==>replace_with_at_least_32_character_random_refresh_secret
LITERAL_OLD_SMTP_PASS==>your_16_char_app_password
LITERAL_OLD_RZP_SECRET==>rzp_test_secret_placeholder
EOF

# 5. Rewrite history replacing matched values across all commits while preserving commit history & files
git filter-repo --replace-text /tmp/expressions.txt

# 6. Securely delete the temporary expressions file
rm -f /tmp/expressions.txt

# 7. Verify no secret strings remain in any historical blob
git log --all -p -S "mongodb+srv://"

# 8. Force-push rewritten refs ONLY after verifying locally
git push origin --force --all
git push origin --force --tags
```

After rewriting and pushing:
- Delete local scratch mirrors and re-clone freshly (or run `git fetch origin && git reset --hard origin/main` in existing local clones).
- Contact GitHub Support / wait for CDN garbage collection if cached commit views remain reachable by direct SHA.
