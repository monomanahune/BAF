# Slice 2 BN2 live validation

## Status

```text
IMPLEMENTED, LIVE VALIDATION PENDING
```

This scenario validates:

```text
productive tactical runtime
→ waiting for access budget
→ exact access plan
→ immediate revalidation
→ automatic purchase
→ ownership verification
→ RootEngine
→ newly rooted hosts
→ increased distributed capacity
→ normal tactical allocation on the expanded capacity
```

The bounded diagnostic can identify a technical evidence candidate. Only the
completed operator report below may conclude `PASS`.

## Preconditions

- BitNode: BN2.
- Singularity: BN4 Source-File access must be active, unless the run itself is
  BN4. In BN2, `purchaseTor`, `purchaseProgram`,
  `getDarkwebPrograms` and `getDarkwebProgramCost` must be available.
- Code: the TypeScript sources from the commit under test are transpiled and
  synchronized before entering the evidence run.
- Entry: `bootstrap.js`, `autopilot-v2.js`, `access-runtime.js`,
  `access-capacity-runtime.js` and their dependencies exist on Home.
- Home: at least the capacity required by the normal Bootstrap entry. The
  intended validation starts from the normal fresh-BitNode 32 GB Home path.
- Access state: TOR is absent and at least one standard port-opening program is
  missing.
- Money: start early enough that money is below the next exact access cost plus
  the configured 250,000 reserve. This is required to observe productive
  budget waiting rather than an immediate purchase.
- Network impact: the first planned program after TOR must expose at least one
  non-rooted server with positive RAM at the next observed port threshold. A
  bridge-only purchase is useful evidence but cannot by itself close Slice 2.
- Purchased servers: for the exact clean-path commands below, no existing
  purchased server is named `baf-access-01` and no rooted host already exposes
  enough free RAM for `access-runtime.js`.
- Existing evidence needs no manual clearing: the store ignores records whose
  BitNode/reset identity differs from the current run.

If these preconditions are not true, stop before the live attempt. Do not make
a manual TOR, program, root or capacity purchase to manufacture them.

## Automated test preflight

Run outside the constrained fresh-BN2 runtime, after transpilation:

```text
run framework/tests/run-all.js
```

Expected final line:

```text
[TEST] Framework test run complete.
```

Review the preceding output: the runner currently does not aggregate child
failures into that final sentence, so every child test must have started and
completed without a `[TEST][FAIL]` line.

Local source typecheck:

```text
npx tsc --noEmit
```

## Live commands

After entering the clean BN2 state, the only normal runtime command is:

```text
run bootstrap.js
```

Do not start `autopilot-v2.js` separately after Bootstrap has launched it.

For the documented no-existing-capacity path, wait until the Autopilot has
bought and verified the exact-fit `baf-access-01` server and has launched
`access-runtime.js` there. Then collect the bounded evidence with:

```text
exec framework/tools/access-expansion.js baf-access-01 1 250000 --history=12
```

The Autopilot deploys this read-only diagnostic beside `access-runtime.js`; it
does not need the expensive Singularity observation graph and does not mutate
the game.

Optional continuous observation after the access host exists:

```text
exec framework/tools/access-expansion.js baf-access-01 1 250000 --history=12 --watch=5000
```

Stop that optional observer after collecting its log. Its launch is an allowed
read-only diagnostic action, not a tactical worker launch.

## Forbidden manual actions

Any of the following makes the result `FAIL` or `INCONCLUSIVE`:

- buying TOR manually;
- buying a port-opening program manually;
- running `tools/root-all.js`;
- calling or launching RootEngine manually;
- rooting a server manually;
- running `access-runtime.js` directly;
- running `access-capacity-runtime.js` directly;
- buying or upgrading the access-capacity server manually;
- launching money, XP, prepare or batch workers manually;
- restarting Autopilot manually after a non-fatal Slice 2 error;
- editing the evidence file or claiming that owned capabilities prove the
  transition.

Allowed actions are limited to:

- starting `bootstrap.js`;
- launching the read-only diagnostic;
- reading/tailing logs;
- stopping the read-only diagnostic and ending the test.

## Expected evidence

The diagnostic must show, in one current-run history:

1. tactical hosts/threads active before access acquisition;
2. `WAITING_FOR_RUNTIME_CAPACITY` when the 84.55 GB access runtime cannot fit,
   if this prerequisite applies;
3. one exact minimum-fit capacity plan, normally 128 GB for an observed
   84.55 GB runtime;
4. at most one capacity purchase attempt and verified `baf-access-01`;
5. `WAITING_FOR_MONEY` for TOR or the selected program while tactical
   execution remains active;
6. one immutable planned item, observed cost, money, spendable money and
   preserved 250,000 reserve;
7. immediate validation status `valid`;
8. purchase status `purchased` and verified ownership;
9. RootEngine status `complete`;
10. at least one new rooted host for the closing acquisition;
11. increased rooted/usable host count or usable RAM;
12. at least one newly rooted host with normal tactical threads after the next
    allocation cycle;
13. Home reserve `preserved=true`;
14. no hidden second purchase or retry;
15. `EVIDENCE_CANDIDATE_OPERATOR_REVIEW_REQUIRED`, never an automatic claim
    that live validation passed.

If a new host has no threads at the observation instant, the diagnostic must
give one explicit reason, such as insufficient host RAM, no allocatable work,
an in-flight atomic batch or deferral to the next tactical cycle. Continue
observing until normal allocation actually uses at least one new usable host;
an explanation alone does not satisfy the preferred closing path.

## PASS rules

`PASS` is permitted only when all of these are true:

- one automatic TOR or program acquisition occurred in the current run;
- the exact plan was revalidated immediately before its single mutation;
- ownership was verified;
- RootEngine ran automatically;
- complete post-root observation succeeded;
- the closing acquisition produced at least one new root with positive usable
  capacity;
- RuntimeManager and ThreadScheduler exposed that host to the normal tactical
  pipeline;
- at least one new host received normal tactical work;
- tactical work was active before, during and after the access transition;
- Home reserve remained preserved;
- no forbidden manual action occurred;
- errors, if any, were non-blocking and fully reported;
- commit and configuration are recorded.

Use `PASS WITH NON-BLOCKING OBSERVATIONS` only when every PASS condition is met
and additional non-blocking warnings remain. Use `INCONCLUSIVE` when the run
ends on a bridge purchase, lacks a new root, or lacks proof of normal tactical
allocation.

## Validation report template

```text
Date:
BitNode:
Commit:
Configuration:
  access automatic purchase:
  financial reserve:
  access cadence:
  attempt cooldown:
  maximum plan age:
  Home RAM reserve:

Initial owned capabilities:
Initial rooted hosts:
Initial usable hosts:
Initial usable RAM:
Initial active tactical hosts:
Initial active tactical threads:

Planned acquisition:
Observed cost:
Spendable money:
Validation result:
Purchase result:
Ownership verified:
RootEngine result:
New rooted hosts:

Final rooted hosts:
Final usable hosts:
Final usable RAM:
Final active hosts:
Final active threads:
New-host allocation evidence:
Home reserve result:

Manual interventions:
Errors observed:
Evidence file run identity:
Diagnostic final status:

Final conclusion:
PASS | PASS WITH NON-BLOCKING OBSERVATIONS | FAIL | INCONCLUSIVE

Conclusion rationale:
```
