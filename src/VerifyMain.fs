module VerifyMain

open Fable.Core

// The F# suite's entry point, run under node from the Fable output:
//
//     dotnet fable src/Laboratory.fsproj --outDir build && node build/VerifyMain.js
//
// Two phases, and the ORDER matters.
//
// Phase 1 is the harness proving it can still tell the difference. Every
// detector in this repo has needed this and one of them shipped without it:
// blind `mutation-check`'s expectation matching and all 30 mutations "pass";
// blind `row-confidence`'s teeth detection and all 20 rows score 100. A harness
// whose whole claim is "a toothless check is caught" has to demonstrate catching
// one, or its 20/20 means only that it ran.
//
// The self-test is deliberately built from a check that is toothless ON PURPOSE.
// `create` will not stop it — that is the documented boundary in Verify.fs, the
// line between what the compiler holds and what the runner does — so this is
// where the runner's half gets shown working.
//
// Phase 2 is the real suite. It runs only if phase 1 passed: a suite whose
// harness has been shown blind is not evidence of anything, so reporting it
// would be the "green light standing in for evidence" move again.

// `process.exitCode`, NOT `process.exit()`, and the difference is a flake that
// took a CI failure to find.
//
// `process.exit()` terminates immediately and DROPS pending asynchronous stdout
// writes. When this program's output goes to a terminal or a file the writes are
// synchronous and nothing is lost; when it goes to a PIPE — which is what
// `execSync` gives it — they are not, and the tail of the output can simply
// disappear.
//
// MEASURED 2026-10-11, after `verify` run 38155172428 went red on a green tree.
// `scripts/verify-render-check.mjs` reads this program's count through
// `execSync` and takes the LAST `N/N checks held` line. Five identical runs:
//
//   run 1  2 lines seen, last total 191
//   run 2  2 lines seen, last total 191
//   run 3  1 line  seen, last total 3      <- everything after line 18 lost
//   run 4  2 lines seen, last total 191
//   run 5  2 lines seen, last total 191
//
// On run 3 the only surviving count was phase 1's deliberate 1/3 counting
// probe, so the panel check compared a 191-row page against a "3-row suite" and
// failed six assertions at once. Nothing was wrong with the suite, the page, or
// the build.
//
// Setting `process.exitCode` lets Node drain stdout and exit on its own with
// the same status, which is the fix rather than a retry around the symptom.
[<Emit("process.exitCode = $0")>]
let private exit (code: int) : unit = jsNative

// --- phase 1: can the harness still tell the difference? --------------------

let private selfTest () =
    let mutable failures = 0
    let assertVerdict label expected actual =
        if expected = actual then
            printfn "PASS      %s" label
        else
            failures <- failures + 1
            printfn "FAIL      %s" label
            printfn "          → expected %s, got %s"
                (Verify.verdictLabel expected) (Verify.verdictLabel actual)

    // The gate assertions below are about a Gate, not a Verdict, and folding
    // them through `assertVerdict` would have meant encoding "did it block?" as
    // a Verdict — which is the "check that agrees for the wrong reason" shape
    // this repo already has a scar from.
    let assertTrue label condition =
        if condition then
            printfn "PASS      %s" label
        else
            failures <- failures + 1
            printfn "FAIL      %s" label

    printfn ""
    printfn "Harness self-test"
    printfn ""

    // A real check: holds on one input, fails on the other.
    Verify.create "positive" (fun n -> n > 0) 1 -1
    |> Verify.run
    |> assertVerdict "a genuine check Holds" Verify.Held

    // Toothless: the counterexample is not one. This compiles, and must not
    // pass. This single case is the entire reason the file exists.
    Verify.create "positive" (fun n -> n > 0) 1 2
    |> Verify.run
    |> assertVerdict "a check whose counterexample also passes has NO TEETH" Verify.NoTeeth

    // Broken: the thing that must hold does not.
    Verify.create "positive" (fun n -> n > 0) -1 -2
    |> Verify.run
    |> assertVerdict "a check that fails its own MustHold Breaks" Verify.Broke

    // A predicate that ignores its input entirely — `fun _ -> true` is the
    // shape of every vacuous assertion in the JavaScript suite, and it cannot
    // survive here because both directions run through the same predicate.
    Verify.create "vacuous" (fun _ -> true) 1 2
    |> Verify.run
    |> assertVerdict "a predicate that always holds has NO TEETH" Verify.NoTeeth

    // ...and one that always fails, which the old harness would have reported
    // as a single ordinary failure rather than as a broken check.
    Verify.create "always false" (fun _ -> false) 1 2
    |> Verify.run
    |> assertVerdict "a predicate that never holds Breaks" Verify.Broke

    // A predicate that RAISES. Until 2026-12-06 the exception escaped `Verify.run`
    // and one throwing predicate ended the whole suite with an uncaught exception
    // and no row naming it, so a mutation that made a helper throw was recorded
    // CRASHED rather than caught (`forecast-standings-long-name-read`). It is a
    // verdict of its own, on either input, and it keeps the exception's message.
    //
    // `runOrEscaped` is what lets these rows FAIL, by name, when the catch is
    // missing: a bare `Verify.run` here would take the self-test down with it, and
    // a self-test that crashes cannot say which of its own claims broke.
    let runOrEscaped (c: Verify.Check<int>) : Result<Verify.Verdict, string> =
        try Ok (Verify.run c) with ex -> Error ex.Message

    let assertRunsTo label expected c =
        match runOrEscaped c with
        | Ok actual -> assertVerdict label expected actual
        | Error why ->
            failures <- failures + 1
            printfn "FAIL      %s" label
            printfn "          → the exception escaped Verify.run instead of becoming a verdict: %s" why

    let raisesOn (bad: int) = fun (n: int) -> if n = bad then failwith "boom" else n > 0

    Verify.create "raises on the must-hold input" (raisesOn 1) 1 -1
    |> assertRunsTo "a predicate that raises on the input that must hold is THREW, with its message" (Verify.Threw "boom")

    Verify.create "raises on the must-fail input" (raisesOn -1) 1 -1
    |> assertRunsTo "a predicate that raises on the input that must fail is THREW too" (Verify.Threw "boom")

    assertTrue "THREW has its own label and its detail carries the exception's message"
        (Verify.verdictLabel (Verify.Threw "boom") = "THREW"
         && (Verify.verdictDetail (Verify.Threw "boom")).Contains "boom")

    // runAll must COUNT the bad ones rather than only print them. An earlier
    // JavaScript summarizer returned the total instead of the failures and every
    // run looked identical.
    let counted =
        Verify.runAll "  (counting probe — one of each, two must be counted)"
            [ Verify.check "holds" (fun n -> n > 0) 1 -1
              Verify.check "toothless" (fun n -> n > 0) 1 2
              Verify.check "broken" (fun n -> n > 0) -1 -2 ]
    assertVerdict "runAll counts both bad outcomes"
        Verify.Held
        (if counted = 2 then Verify.Held else Verify.Broke)

    // --- the gate: does a majority still get vetoed? ------------------------
    //
    // Rule 90's own rule, applied here: these assert the gate can BLOCK, not
    // only that it can pass. A gate that has only ever been shown passing is
    // the average all over again, one level up.

    let allHold =
        [ Verify.check "a" (fun n -> n > 0) 1 -1
          Verify.check "b" (fun n -> n > 0) 2 -2 ]

    // Nine hold, one has no teeth. 90% — comfortably past any bar anyone would
    // write — and it must not pass, because none of these rows is a matter of
    // degree.
    let nineOfTen =
        [ for i in 1..9 -> Verify.check (sprintf "row %d" i) (fun n -> n > 0) i -i ]
        @ [ Verify.check "toothless row" (fun n -> n > 0) 1 2 ]

    assertTrue "a suite where every row holds Passes"
        (match Verify.decide (Verify.runRows allHold) with
         | Verify.Passed _ -> true
         | Verify.Blocked _ -> false)

    assertTrue "the passing witness counts the rows it saw"
        (match Verify.decide (Verify.runRows allHold) with
         | Verify.Passed w -> Verify.heldCount w = 2
         | Verify.Blocked _ -> false)

    assertTrue "NINE OF TEN IS BLOCKED, and the score says 90"
        (Verify.percent (Verify.score (Verify.runRows nineOfTen)) = 90
         && (match Verify.decide (Verify.runRows nineOfTen) with
             | Verify.Blocked _ -> true
             | Verify.Passed _ -> false))

    assertTrue "a blocked gate names the row that failed"
        (match Verify.decide (Verify.runRows nineOfTen) with
         | Verify.Blocked [ (name, Verify.NoTeeth) ] -> name = "toothless row"
         | _ -> false)

    assertTrue "a row whose predicate raises is a named failing row and the gate is blocked, not ended"
        (try
            match Verify.decide (Verify.runRows [ Verify.check "holds" (fun n -> n > 0) 1 -1
                                                  Verify.check "raises" (raisesOn 1) 1 -1 ]) with
            | Verify.Blocked [ (name, Verify.Threw message) ] -> name = "raises" && message = "boom"
            | _ -> false
         with _ -> false)

    assertTrue "the exit code comes from the decision, not the score"
        (Verify.exitCode (Verify.decide (Verify.runRows nineOfTen)) = 1
         && Verify.exitCode (Verify.decide (Verify.runRows allHold)) = 0)

    // An empty suite. `decide []` returns Passed, and that is deliberate — it is
    // the vacuous truth "no row failed" — but it must not be reachable as a
    // silent pass, so the witness says zero and the caller can see it.
    assertTrue "an empty suite passes with a witness of zero, not of one"
        (match Verify.decide (Verify.runRows []) with
         | Verify.Passed w -> Verify.heldCount w = 0
         | Verify.Blocked _ -> false)

    printfn ""
    printfn "  self-test: %s" (if failures = 0 then "the harness can still tell the difference"
                               else sprintf "%d SELF-TEST FAILURES" failures)
    failures

// --- phase 2: the real suite ------------------------------------------------

let private blind = selfTest ()

// The exit code is the GATE's, not a count compared against zero.
//
// `exit (if failures = 0 then 0 else 1)` was correct and was still a number
// standing where a decision belongs — one edit from `failures <= 2`, which is
// how `confidence.mjs` acquired its average in the first place. `Verify.exitCode`
// takes a `Gate`, and a `Gate` cannot be built from a score.
let private code =
    if blind > 0 then
        printfn ""
        printfn "Suite NOT run: the harness failed its own self-test, so its verdicts mean nothing."
        1
    else
        // The captures, read from disk, BEFORE the suite is built.
        //
        // `Suite.groups ()` builds each row's inputs as it goes, and the tennis
        // and draw rows carry `Fixtures.tennisDraw ()`. Loading here rather than
        // at module level is what makes the ordering visible: an ES import is
        // hoisted, so a module-level load would run after `Suite`'s own
        // initialisation, not before it. That is why every group in `Suite.fs`
        // is a function.
        FixturesNode.loadAll ()
        Verify.exitCode (Verify.runGate "F# suite" (Suite.all ()))

exit code
