# Session 2026-12-23: scope for the team on goals and red cards (laboratory)

**Asked:** the owner approved scoping the team on each goal and red card. Scope only; nothing built.

**Written:** section 6g of `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, and a `2c` row in its migration table.

**Measured:** ESPN soccer scoreboards for the 19 soccer league keys, August to 22 December: 2,628 finished matches, 8,354 goal entries and 445 red cards all carry a competitor's team; the tally by that team equals the final score on every match; own goals name the team that gets the goal (243 of 243). Limit: ESPN returns at most 100 events per league and month.

**Found:** scored shootout kicks are served as goals (deployed `/v2/gio`, `efltrophy` `espn:401936575`: 2-2 with 9 goal entries), and the game line lists them. 50 matches in the read have them. Not fixed; it is item 2 of the scope.

**Seen live the same evening:** the deployed `/v2/gio` served Ayr United v Greenock Morton's red card (G. Gillespie, 20'), the same player and minute as ESPN, read 20:57Z.
