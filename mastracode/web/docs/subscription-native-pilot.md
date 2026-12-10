# Owner-admitted Factory subscription pilot

This candidate extends the existing HTAI external-skill hook without changing
its implementation. It is a bounded read-only qualification, not a general
implementation worker, release approval or replacement scheduler.

## Deployment-local configuration

Keep the bindings in an owner-private (0600), non-symlink JSON file, outside
Git. The state directory must be canonical, owner-private (0700), pre-created,
and dedicated to the pilot. Example using fictional identifiers and paths:

```json
{
  "root": "/srv/factory-private/subscription-pilots",
  "projects": {
    "00000000-0000-4000-8000-000000000001": {
      "orgId": "example-organization",
      "repository": "example/fixture",
      "repositoryId": "101",
      "root": "/srv/source/fixture"
    }
  }
}
```

Set `FACTORY_MULTI_PROJECT_SUBSCRIPTION_PILOT_CONFIG` to the private file
only as part of an independently qualified release. While the configuration
is present, configured projects cannot fall back to the standard model
dispatcher, even when the pilot switch is off. Invalid configuration fails
closed. The existing HTAI switch remains independent.

Do not set `FACTORY_MULTI_PROJECT_SUBSCRIPTION_PILOT_ENABLED=true` until
the release, exact repository binding, provider path and owner consent
are qualified. No configuration and no switch preserve the pre-existing
deployment behaviour.

## One native decision, not a general work run

Use a dedicated issue/card and the explicit `factory-subscription-pilot`
skill, role `triage`, no arguments, via the existing authenticated native
external-orchestrator ingress. Do not enqueue ordinary development skills
to this pilot executor. Keep Auto Run and auto-approval disabled; a native
human approval and a current claimed lease are independently required.

Before admission, the owner records a private `grant-<request UUID>.json`
with exactly these fields: projectId, orgId, workItemId, requestId,
issueNumber, mainHead, approvedBy, issuedAt and expiresAt (Unix seconds).
The maximum validity interval is 900 seconds. The authenticated approver,
the exact canonical GitHub repository and numeric repo identity, the
native item, the request and the live main head must match. Do not fabricate
native leases or approval fields. Use the existing authenticated native
readback to establish what actually happened.

The pilot takes one host-wide lock, persists the consumed-request marker
before invoking Codex, pins the ChatGPT login method and OpenAI provider,
strips unrelated environment variables and runs an isolated metadata task
with read-only sandboxing, no user config, no API-key fallback and a bounded
timeout. It validates the result against Git metadata and rechecks live main.
A missing receipt, exhausted subscription, changed head, failed invocation
or stale lock requires operator reconciliation, never automatic replay.
A successful receipt explicitly does not establish issue completion.

## Activation gates and limitations

The dispatcher tests cover protected fallback when the external executor is
absent or declines the run. The new worker's unit tests inject a deterministic
runner; these do not establish production-native execution or real model
billing. Verify the full dispatcher regression suite, build, independent
review, live native lease and receipt readback before release acceptance.
Configured project bindings also deny standard credentials at the authenticated
Factory credential-resolution boundary, including existing manual sessions,
project pages and bound work-item threads. The guard uses durable session/binding
identities and refuses auth-disabled deployments. The real HTTP/provider-boundary
regression is part of qualification; installed end-to-end verification is still
required before claiming every entry point is subscription-only.
Account-level additional-usage settings must be independently confirmed.
