# GIO development plan and execution handoff

The owner's document, pasted into the working session on 2026-12-26, kept verbatim below. It extends `CC-CMD-2026-12-14-gio-v1-vertical-slice.md`; progress is recorded in the outbox of the repository each step changes.

---

FIELD GIO — Development Plan and Execution Handoff

Purpose: Build GIO into FIELD’s shared, cross-sport intelligence foundation.

North-star objective:

GIO is for everything. Every sport is tied to every feature, all working towards developing intelligence that leads towards competently written paragraphs about games, players, trends and seasons.

GIO must connect raw sports data to useful understanding. It should not become another isolated dashboard, a collection of disconnected API responses, or a system that merely repeats statistics.

1. Architecture and intended flow

Build towards this shared pipeline:

Providers → Relay → Canonical identities → GIO → Analysis → Intelligence → Features → Journalism

Each stage must have a clear responsibility:

* Providers: Supply source data, including live feeds, historical records, statistics, play-by-play and tracking data.
* Relay: Fetch, normalize, validate and preserve provider facts and their provenance.
* Canonical identities: Link games, teams, players, competitions, seasons and events across providers and sports.
* GIO: Serve a consistent, structured record of what is known about a game, player, team or competition.
* Analysis: Identify patterns, changes, relationships, explanations and anomalies.
* Intelligence: Turn analysis into reusable, evidence-backed conclusions.
* Features: Make that intelligence useful through shot charts, game summaries, player profiles, matchup analysis and other tools.
* Journalism: Produce competent, contextual paragraphs supported by traceable evidence.

GIO is the shared data and intelligence foundation. It should not own every user interface or independently reimplement every consumer’s logic.

2. Repository priority

Work in this order:

1. field-tonight
2. field-relay-nba
3. field-laboratory
4. jb prototype
5. jb

Include R2 in the linkage and architecture audit.

Do not assume the fifth repository or R2 has been fully inspected merely because related work exists elsewhere. Establish their exact current state before making changes.

field-playground can be used for prototypes and demonstrations, but it is not a substitute for integrating working capabilities into the ranked repositories.

3. Existing GIO foundation — preserve and build on it

The original GIO migration is substantially deployed. Do not restart it or duplicate completed work.

Already delivered:

* Shared fact reader used by gameLine.
* GIO records, rankings, short names, rounds, notes and probable starters.
* Game status, situation, goals, red cards, scoreboard and team leaders.
* Goal and card team attribution, with shootout kicks excluded from goal totals.
* NFL and college football period scores.
* Removal of the six-leader category cap.
* GIO consumer integration in JB prototype and the FIELD Tonight Dossier.
* Team statistics across supported sports.
* MLB basic and advanced team statistics.
* Football team-level leader handling.
* NHL identity mapping fix.
* Additional leader labels, yellow-card data, shootout scores and BSD goal/card fallback.
* Fetch-time provenance for GIO data groups.

Preserve the deployed contract and compatibility unless a deliberate, tested change is required.

Existing contract principles

* Keep all available leader categories. Do not reintroduce arbitrary caps.
* Preserve source attribution and distinguish feeds when they disagree.
* Do not silently select one conflicting provider value as the truth.
* Distinguish ok, empty, unavailable, not_attempted and not_applicable.
* Keep group-level status in provenance.groups.
* Preserve partial records rather than discarding useful data because one field is null.
* Track source, freshness and provenance at field or group level where appropriate.
* Distinguish measured data from inferred data.
* Preserve gameLine output compatibility while identifying and documenting intentional changes.

4. Phase One — Close the existing verification work

Objective: Establish confidence in the deployed GIO foundation before expanding it.

Complete the remaining checks:

1. Run Relay repository guards against the current main branch and record the final result.
2. Verify BSD goals and cards when ESPN scoreboard data does not contain them.
3. Verify shootout totals against a finished match.
4. Complete the public Tonight NHL Dossier rendering check after the NHL identity fix.
5. Compare deployed gameLine output against the pinned baseline, especially where team attribution and football leader rules changed.

Do not make live MLB availability a prerequisite for closing this phase.

MLB verification during the labor dispute

Use the existing historical dataset and saved captures.

Verify:

* The 21 basic team statistics.
* The available advanced statistics, currently up to 38.
* Metric definitions, units, grouping and labels.
* Ratio calculations and zero-divisor handling.
* Consistency between Relay, GIO and the consuming interfaces.

When baseball resumes, verify live and in-play behavior separately.

The current labor situation must not cause the system to mistake an unavailable competition for an ordinary empty slate.

Acceptance criteria:

* Outstanding assertions have a recorded pass, fail or explicitly deferred status.
* No known contract regression is hidden by a successful build.
* GameLine differences from the pinned baseline are explained.
* MLB historical verification is complete without waiting for live games.

5. Phase Two — Build the canonical linkage layer

Objective: Make existing data work together.

FIELD already has months of game data. The next priority is connecting it, not indiscriminately collecting more.

Create and document canonical relationships for:

* Sports and competitions.
* Seasons and stages.
* Teams and team aliases.
* Players and provider-specific player IDs.
* Games and provider-specific event IDs.
* Game events and statistical records.
* Historical and current team/player records.

Every provider identifier should be traceable to its canonical FIELD identity.

A game from ESPN, NBA CDN, another provider or an archived dataset must resolve to the same FIELD game when it represents the same real-world event.

Required linkage behavior

* Preserve provider IDs.
* Support aliases and identity changes.
* Record match confidence and unresolved conflicts.
* Avoid silently merging ambiguous identities.
* Support historical as well as live data.
* Make cross-sport behavior consistent without forcing every sport into an identical statistical schema.

Audit existing linkage logic across Tonight, Relay, Laboratory, JB prototype, JB and R2 before creating another identity system.

Acceptance criteria:

* A consumer can request a canonical game, team or player without knowing which provider supplied the original record.
* Historical records and live records resolve to the same canonical entities.
* Unresolved identity conflicts are visible and actionable.
* The linkage layer is reusable across sports and features.

6. Phase Three — Establish the GIO intelligence model

Objective: Move beyond serving facts to understanding what those facts mean.

GIO should support structured intelligence about:

Game intelligence

* What happened?
* What changed during the game?
* When did the change happen?
* Which players and units were involved?
* What evidence supports the conclusion?
* What alternative explanations exist?

Player intelligence

* Performance and contribution.
* Role and usage.
* Trends over time.
* Matchup and opponent context.
* Changes in performance or role.
* Strengths, weaknesses and relevant uncertainty.

Team intelligence

* Style and tendencies.
* Offensive and defensive patterns.
* Lineup and personnel effects.
* Changes across games and seasons.
* Matchup-specific behavior.

Competition and season intelligence

* Standings and progression.
* Team and player trends.
* Changes in competitive context.
* Historical comparisons.
* Relevant season and competition status.

Intelligence record requirements

Every meaningful analytical conclusion should retain:

* Subject and relevant canonical identities.
* Claim or finding.
* Supporting facts and source references.
* Relevant time period.
* Method or analytical rule.
* Confidence.
* Competing explanations where appropriate.
* Measured versus inferred classification.
* Data freshness and limitations.

Do not turn an inference into a provider fact.

Do not produce a confident conclusion when the evidence is insufficient.

7. Phase Four — Build reusable analysis capabilities

Objective: Make it easy to create new features without building a new analysis engine every time.

Build reusable analytical capabilities that can be applied across sports where the data supports them.

Initial capabilities:

1. Change detection: Identify meaningful changes in a game, player or team.
2. Trend analysis: Compare performance across games, periods and seasons.
3. Contextual comparison: Compare players, teams, lineups and opponents.
4. Event analysis: Connect play-by-play events to game state and outcomes.
5. Evidence evaluation: Track supporting evidence, counter-evidence, confidence and missing data.

Each capability should have a documented input contract and output contract.

The same analysis should be reusable by a game feature, player feature, research workflow and journalism workflow.

Avoid sport-specific duplication where a shared analytical capability is possible. Retain sport-specific rules where the underlying game requires them.

8. Phase Five — Connect intelligence to features

Objective: Make GIO useful through actual FIELD product capabilities.

Prioritize features that demonstrate the shared foundation rather than creating isolated widgets.

Initial priorities:

A. Shot charts and spatial analysis

This is the first major feature priority.

* Use real shot and play-by-play data.
* Preserve measured coordinates and distinguish inferred locations.
* Link attempts to canonical players, teams, games and outcomes.
* Support filtering and historical comparisons.
* Make the underlying data and confidence visible.

Where coordinate data is available, build reusable spatial infrastructure rather than a one-off basketball visualization.

B. Game intelligence

* Explain important game changes.
* Connect events, statistics and game state.
* Identify the players and units involved.
* Show the evidence behind each finding.

C. Player intelligence

* Show trends and contributions.
* Connect performance to role, matchup and game context.
* Support comparisons across games and seasons.

D. Feature development infrastructure

Make it straightforward for a developer to build a new feature using:

* Canonical GIO records.
* Shared identity resolution.
* Reusable analysis functions.
* Standard provenance and confidence.
* Consistent consumer contracts.

Acceptance criteria:
A new feature should not need to independently fetch, identify, normalize and analyze the same game data that another FIELD feature already uses.

9. Phase Six — Connect intelligence to journalism

Objective: Produce competent, evidence-backed writing.

Journalism is a major output of GIO, not a separate data pipeline.

Build a writing workflow that can produce:

* Game summaries.
* Explanations of what changed and why.
* Player performance analysis.
* Team trend analysis.
* Matchup previews.
* Season and competition narratives.

Every paragraph should be traceable to the intelligence and facts behind it.

The writing workflow should distinguish:

* Established facts.
* Analytical findings.
* Inferences.
* Uncertainty.
* Alternative explanations.
* Missing or unreliable information.

The system must not invent events, statistics, motivations or explanations to make a paragraph sound complete.

A good paragraph is the result of good underlying intelligence.

10. Phase Seven — Cross-sport expansion

Objective: Make GIO genuinely sport-independent without pretending all sports have identical data.

Use a shared foundation for identities, provenance, game state, statistics, analysis and intelligence.

Add sport-specific extensions for:

* Different scoring systems.
* Periods and game phases.
* Positions and roles.
* Events and play-by-play.
* Spatial data.
* Competition structures.
* Sport-specific statistical definitions.

Prioritize sports based on:

* Available source quality.
* Historical coverage.
* Cost and access.
* Data completeness.
* Potential for reusable features.
* Ability to produce meaningful intelligence.

Do not choose a sport solely because an API is easy to access.

11. Operational requirements

Across every phase:

* Inspect the actual source code and contracts before changing anything.
* Follow the repository priority order.
* Use existing contracts and governance documents.
* Do not create duplicate data models without demonstrating why they are needed.
* Preserve backwards compatibility where practical.
* Add fixtures and regression tests for meaningful behavior.
* Test against saved historical captures as well as live data.
* Distinguish local tests, deployed tests and public-page verification.
* Record exact commits, workflow runs and deployment evidence.
* Never claim a feature is complete based only on a successful build.
* Do not treat unavailable live data as proof that a capability is broken.
* Do not treat missing data as a zero value.
* Keep the implementation and its evidence in the relevant repository.

12. First end-to-end demonstration

Do not finish by delivering another isolated dashboard.

Build one complete, traceable example using a real game.

Demonstrate:

1. A provider supplies the original facts.
2. Relay retrieves and normalizes those facts.
3. Canonical identities connect the game, teams and players.
4. GIO serves the structured record.
5. The analysis layer identifies a meaningful change.
6. The intelligence record stores the finding, evidence, confidence and alternatives.
7. A FIELD feature displays the finding.
8. The journalism workflow produces a paragraph supported by the same evidence.

Then repeat the process for one player.

This is the proof that GIO is doing what it was designed to do.

13. Immediate execution order

Work in this order:

First: Close the outstanding deployed GIO checks and gameLine parity.

Second: Audit and document canonical identity and data linkages across all ranked repositories, including R2.

Third: Define the reusable intelligence record and analysis contracts.

Fourth: Implement the first real-game analysis workflow.

Fifth: Connect that workflow to a feature and evidence-backed writing.

Sixth: Expand the same infrastructure to player, team, season and additional sport intelligence.

Definition of success

GIO is successful when FIELD can take data from different providers, across different sports and historical periods, connect it to the correct entities, analyze it consistently, and use the resulting intelligence in multiple features and competent journalism.

The test is not how many fields GIO serves.

The test is whether FIELD can understand more about a game, player, team or season because GIO connects the evidence together.

Build the shared intelligence system once. Make every FIELD feature and every piece of FIELD journalism better because it exists.
