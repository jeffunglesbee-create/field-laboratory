module BriefAge

open System
open Fable.Core

// A5 of docs/CC-CMD-2026-08-23-finality-dimension.md: say when a live brief is from.
//
// THE OWNER'S RULING, 2026-12-18: "Only past the next cron tick". A live brief
// carries a label, "as of 8:17 PM ET", only when it is older than the next cron
// tick. A brief from the latest tick carries nothing, because it is current.
//
// THE RULE, AS A NUMBER (measured 2026-12-18, read-only, field-archive): the 32
// `game_live` rows last written since 2026-12-17 21:17Z are all `source` `cron`
// and all land 1 to 3 minutes after a quarter hour (14 at +1, 15 at +2, 3 at
// +3), which fits the journalism cycle on `*/15 * * * *`. So:
//
//     the label shows when now is LATER than
//         the quarter-hour mark that opens the brief's `updated_at`,
//         plus 15 minutes (the next tick),
//         plus 4 minutes (slack: the next tick's write lands up to 3 minutes
//         after its mark, and the 4th covers the 32 of 32 measured).
//
// The 4 minutes are a choice, not a measurement of a limit. A cycle slower than
// the sample shows the label early, which is the safe direction: a label that
// says "as of" on a brief that is in fact current costs a line of text; a
// missing label on a stale brief is the bug A5 exists to close.
//
// WHICH TIME. `updated_at` is the relay's `briefs.updated_at`, moved by a trigger
// only when `brief_text` changes (field-relay-nba `src/index.js`, the
// `briefs_set_updated_at` trigger and its stated scope), so it is when the PROSE
// was last written. It is a UTC string, "YYYY-MM-DD HH:MM:SS", with no zone
// marker. `generatedAt` and `cycleId` are NOT on this route (0 of 267 rows,
// measured on /context/date/2026-12-17); that was the CC-CMD's premise and it
// was refuted before this was written.
//
// A BRIEF WITH NO USABLE `updated_at` GETS NO LABEL, because there is no time to
// say. That is a statement about the data, not a fallback: all 32 measured live
// rows carry one.
//
// WHAT THIS DOES NOT DO. It reads no clock: `now` is an argument, so the rule is
// a pure function tested at fixed instants (the lab's convention, Desk.fieldDayAt:
// a rule that reads `new Date()` inside can only be asserted against "today",
// which is true for most of the day under the wrong rule too). The page is pull
// only, so the label is computed when the card is drawn and does not tick.

/// The slack past the next tick, in milliseconds.
let private slackMs = 4.0 * 60.0 * 1000.0

/// One cron tick of the journalism cycle, in milliseconds.
let private tickMs = 15.0 * 60.0 * 1000.0

let private allDigits (s: string) = s.Length > 0 && s |> Seq.forall Char.IsDigit

/// The relay's `updated_at`: "YYYY-MM-DD HH:MM:SS", UTC. Anything else is `None`,
/// including a well-shaped string with an impossible date.
let parseStamp (stamp: string) : DateTimeOffset option =
    let s = stamp.Trim()
    if s.Length <> 19 || s.[4] <> '-' || s.[7] <> '-' || s.[10] <> ' ' || s.[13] <> ':' || s.[16] <> ':' then
        None
    else
        let year, month, day = s.Substring(0, 4), s.Substring(5, 2), s.Substring(8, 2)
        let hour, minute, second = s.Substring(11, 2), s.Substring(14, 2), s.Substring(17, 2)
        if not (List.forall allDigits [ year; month; day; hour; minute; second ]) then
            None
        else
            let y, mo, d = int year, int month, int day
            let h, mi, sec = int hour, int minute, int second
            if mo < 1 || mo > 12 || h > 23 || mi > 59 || sec > 59 || d < 1 || d > DateTime.DaysInMonth(y, mo) then
                None
            else
                Some(DateTimeOffset.Parse(sprintf "%sT%s:%s:%sZ" (s.Substring(0, 10)) hour minute second,
                                          Globalization.CultureInfo.InvariantCulture))

/// The instant after which a brief written at `written` is older than the next
/// cron tick. The tick mark is the UTC quarter hour that opens `written`; epoch
/// milliseconds are aligned to it because a day is a whole number of quarters.
let labelFrom (written: DateTimeOffset) : DateTimeOffset =
    let ms = float (written.ToUnixTimeMilliseconds())
    let tickOpen = ms - (ms % tickMs)
    DateTimeOffset.FromUnixTimeMilliseconds(int64 (tickOpen + tickMs + slackMs))

/// "8:17 PM" in FIELD's zone, through `Intl` and the IANA name as `Desk.fieldDayAt`
/// does, so EST and EDT come from the platform's rules. Assembled from parts with
/// an ordinary space: newer ICU puts a narrow no-break space before the period.
[<Emit("""(() => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York',
    hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).formatToParts(new Date($0));
  const g = t => p.find(x => x.type === t).value;
  return `${g('hour')}:${g('minute')} ${g('dayPeriod')}`;
})()""")>]
let private clockInFieldZone (epochMs: float) : string = jsNative

/// The label for one brief, or `None` when the brief needs none: it is not a live
/// brief, it has no usable time, or it is no older than the next cron tick.
let asOfText (now: DateTimeOffset) (briefType: string option) (updatedAt: string option) : string option =
    match briefType, updatedAt with
    | Some "game_live", Some stamp ->
        match parseStamp stamp with
        | Some written when now > labelFrom written ->
            Some(sprintf "as of %s ET" (clockInFieldZone (float (written.ToUnixTimeMilliseconds()))))
        | _ -> None
    | _ -> None
