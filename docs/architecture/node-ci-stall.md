# Intermittent Node test stall

On December 16, 2026, four successful `Run the node test suite` steps on `main` took
[57 seconds](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49863736063),
[59 seconds](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49863647611),
[79 seconds](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49864073460), and
[82 seconds](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49857689237).
These are step durations, excluding queue and dependency installation time. Ten minutes is
that step's configured limit in `.github/workflows/ci.yml`, not the job's limit.

Three attempts of the [same pipeline run for PR #2545](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49857738740)
reached the step limit. The last passing lines were test 672 (inlined 404 styles), test 825
(browser-ID posting round trip), and test 672 again on the
[third attempt](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49857738740/job/153666358672).
None reported a failed assertion or the Node runner's 60-second test timeout before the
step was killed. The last printed test is not
necessarily the one still running: output from concurrent test files can be buffered.

A bounded local run on main with Node 22 was still making progress at the 100-second cutoff.
It did not reproduce the CI stall or identify a leaked handle. CI uses Node 20; the local run
is not a time comparison with CI. The common harness launches Node's test runner and then
starts the remaining checks in sequence. Its entry point does not start a shared server,
browser, or database pool before the tests.

For the next recurrence, capture the process tree and the active test files before GitHub
cancels the step. Take diagnostic reports with environment variables excluded, and record
only the active handle types and relevant child process state. Start with setup and teardown
of servers, timers, child processes and database pools. Do not raise the step timeout to
hide the stall. Repeat the suite on main and on a PR to verify any fix and compare it with
the healthy runtimes above.
