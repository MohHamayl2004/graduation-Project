# Security review

- Material downloads now use authentication and an owner lookup before opening a file. The API sends attachment and nosniff headers, and new uploads use canonical extensions. Existing authorized material URLs remain usable.
- Invalid JSON and oversized requests return controlled client errors. Tutor timeouts and disconnects release upstream work and student request state.
- A Gitleaks scan of 47 local commits flagged a 64-character value assigned to `JWT_SECRET` in `backend/.env.example:23` at commit `160fb3df`. It did not have an obvious placeholder format. Treat it as exposed until the deployment owner confirms otherwise. Rotate it if it was used and invalidate services or sessions that rely on it. The value was not included in this report.
- A separate redacted scan of the staged implementation reported no new leaks.
- npm audit reported 10 frontend advisories and 9 backend advisories before refactoring. The final frontend and backend lockfiles each reported zero. The dependency upgrades were checked with the production build and temporary MongoDB.
- Access review was local and defensive. Production credentials, sessions, storage, and database data were outside test scope.
