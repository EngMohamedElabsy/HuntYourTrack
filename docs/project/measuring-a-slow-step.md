# Measuring a slow step

Two traps cost a night on 22 December 2026 while a ten-minute step was being taken apart, and both
made a fast thing look slow. The first: the harness timed a script by stamping every line it printed,
which forked `date` once per line, and the script printed about 1,450 lines - so roughly seven seconds
of the "slow block" was the instrument, not the code. The second: a gap attributed to one check at
sixteen seconds turned out to be the first iteration's one-time cost, and the check itself took 33ms
when it was timed on its own. Either would have sent someone to rewrite something that was already
fast.

So: time the thing itself, in isolation, before believing a gap in a stream. A gap between two lines
of output belongs to whatever ran between them, and that is not the same as the block the next line is
about. And when a change is supposed to be a speedup, diff the output first and the clock second - a
faster version that prints a different number is not a faster version of the same check, it is a
different check. Both rules earned their place the same night: a rewritten scan came back 32 seconds
faster and had quietly changed 23 of 1,389 reported lines, which only showed up because the old and
new output were compared before the timings were believed.
