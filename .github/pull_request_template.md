## Summary

<!-- What changed and why? Link related issues. -->

## Change type

- [ ] Feature
- [ ] Bug fix
- [ ] Security
- [ ] Performance
- [ ] Documentation
- [ ] Refactor / maintenance

## Engineering review

- [ ] API authorization and resource ownership are enforced server-side.
- [ ] Request validation and safe error handling are included.
- [ ] Database changes include indexes / migration or rollout notes where applicable.
- [ ] Booking, payment, and notification changes preserve transaction and idempotency invariants.
- [ ] Sensitive data is not exposed in responses, logs, screenshots, or fixtures.
- [ ] Accessibility, responsive behavior, loading, empty, and error states were considered.
- [ ] Documentation and environment examples are updated.
- [ ] Required code-owner review and repository branch-protection checks are satisfied (when configured).

## Verification evidence

- [ ] Backend tests pass.
- [ ] Frontend production build passes.
- [ ] Relevant Playwright journeys pass.
- [ ] CI passes on this branch.
- [ ] Staging verification completed (or explicitly not applicable).

Commands run:

```text
<!-- Paste commands and concise results. -->
```

## Risk and rollout

- **Risk:** <!-- low / medium / high and why -->
- **Configuration or secret changes:** <!-- none or list names only -->
- **Rollback plan:** <!-- how to safely revert -->
- **Known limitations:** <!-- be explicit; do not claim unverified behavior -->

## Screenshots / recordings

<!-- Add real application evidence when UI changes. Label mockups as illustrative. -->
