# Running the SR-436 timing sandbox

Use `node scripts/sr436_sandbox.cjs status` to verify the sealed sequence and see what remains. Each stage is local. The reader validates the recorded source hashes and parent results. It never repeats a stage that has already been sealed.

Use this command in place of the direct module invocation in the [frozen protocol](florida-sandbox-protocol.md). The original module saved the reference successfully, then its console summary looked for a result inside the wrong level of the packet. The new entry point reads the result and verifies its hash separately. This keeps the original source lock, reference and every numerical check intact.

```sh
node scripts/sr436_sandbox.cjs status
node scripts/sr436_sandbox.cjs freeze
node scripts/sr436_sandbox.cjs train
node scripts/sr436_sandbox.cjs grid
node scripts/sr436_sandbox.cjs validate
node scripts/sr436_sandbox.cjs diagnostic
```

These commands require the private November archive. The stages use the existing study folder. Keep all results local. Use `node --test dashboard/tests/test_sandbox_*.js` for artificial cases, guard checks and local source-clock checks when available. The tests do not train on the recording.
