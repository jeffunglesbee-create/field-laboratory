# GIO-INTELLIGENCE-PROOF

What `Intelligence` makes impossible, demonstrated by compiling the violation. Each case below is injected into
`src/Scoreboard.fs` and built by `scripts/proof-check.mjs`. A case passes only if the compiler refuses it with the
stated code.

The plan is `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, sections 6 and 7; the contracts are
`docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`.

## 1. A finding that no method concluded

A finding comes from `Intelligence.conclude`, which counts the observations first. It cannot be written out by hand:

<!-- proof: FS1093 -->
```fsharp
let evidence = Unchecked.defaultof<Intelligence.Evidence>
let byHand : Intelligence.Finding =
    { Evidence = evidence
      Method = { Name = "by hand"; Version = 1; Needs = 0 }
      Sample = 0 }
byHand
```

## 2. A subject that skipped the blank-id check

<!-- proof: FS1093 -->
```fsharp
let nobody : Intelligence.Subject =
    { Kind = Intelligence.Team
      Name = ""
      Ids = ({ Provider = ""; Id = "" }, [])
      Linked = Intelligence.ByProviderId }
nobody
```

## 3. An inference with no other explanation beside it

<!-- proof: FS0019 -->
```fsharp
let sure = Intelligence.Inferred("they sat deeper", "fewer shots")
sure
```

## 4. A computed fact with nothing under it

<!-- proof: FS0019 -->
```fsharp
let fromNothing = Intelligence.Computed("shots", 14.0, "sum")
fromNothing
```
