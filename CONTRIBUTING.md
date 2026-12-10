# Contributing

## Before you change code

```bash
npm ci
npm test
npm run typecheck
npm run lint
```

All four must pass before you open a pull request.

## Rules for this project

- Keep the Accessibility Passport honest. A need is `met`, `not_met` or `unknown`. Never invent an
  employer claim, and never show `unknown` as a match.
- The match score must never use disability, gender or a legal name.
- Only one hands-free input (Hand, Eye or Voice) runs at a time.
- Copy stays plain. Say what a feature does and what it cannot do.
- Add a test for a change in the Passport, the trust levels, the voice parser, search or matching.

## Commit messages

Use one short sentence that says why the change is needed. Keep the first line under 72 characters.

## Reporting a problem

Open an issue with the template in `.github/ISSUE_TEMPLATE/`. Say which browser you used, what you
did, what you expected and what happened. For camera or voice problems, say whether the page was on
`localhost` or HTTPS.
