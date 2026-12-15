# Should the CTM carry a green across a short interruption?

[See the 14-second Boston example](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=6&dir=eastbound&bin=12#shortBreaks) · [Inspect the Renaissance test](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=2&dir=westbound#shortBreaks) · [Review the original gaps](florida-phase-gaps.md)

**Leave the 166-second Renaissance gap unknown.** The two original polls 10.4015 seconds apart repeated old green timestamps. Both lacked initialized snapshots. Our short-gap experiment requires both endpoints to be initialized, so it rejects that case. The existing partial-report replay and all CTM scores remain unchanged.

At Boston Avenue at 14:11:43 on November 24, the first available phase 6 reading was green. After hiding the intermediate polls, carrying that color forward would give 14 green seconds. The original one-second recording shows one green, four yellow and nine red. The next available report was red. The stricter test made no estimate for this interval.

## What happened when we hid reports?

The following windows start on the one-second recording grid in America/New_York. They are the four through-phase tests where the endpoint colors differed.

| Site and phase | Start | Hidden grid seconds | False green if held | Missed green if held |
| --- | --- | ---: | ---: | ---: |
| Plaza Entrance P2 | 13:56:40 | 12 | 0 | 1 |
| Palm Springs P2 | 14:06:44 | 12 | 5 | 0 |
| Renaissance P6 | 14:11:41 | 14 | 0 | 6 |
| Boston P6 | 14:11:43 | 14 | 13 | 0 |

There were 27 distinct site intervals. Each was tested on P2 and P6, for 54 phase comparisons. They share the same poll times within each site. Two further phase comparisons at Essex exceeded the preset 15-second limit. Every one of the 608 hidden phase-seconds had an archived reference.

| Rule inside the gap | Seconds estimated | Agreed with archive | False green | Missed green on estimated seconds | Known green left unknown |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hold the last valid color | 608 | 583 | 18 | 7 | 0 |
| Require matching endpoint colors | 556 | 556 | 0 | 0 | 15 |
| Also require the identical channel update time | 556 | 556 | 0 | 0 | 15 |

The last two rules agreed on eligibility in this sample. No example separated their performance. Of the 50 phase comparisons with identical endpoint reports, none of the hidden polls had a changed color or channel update. A cache that kept returning stale information could give the same result even if the controller had changed.

## When polling resumes

A short interruption can leave the partial decoder uncertain long after reports resume. Its reset discards updates predating the new continuous sequence. The test separately measured a possible extension from the repeated endpoint into these later unknown seconds.

| Selection | Phase comparisons | Known seconds over test horizons | Covered after reset | Covered with hypothesis | Extra seconds in break | Extra seconds after break |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First poll of each five-minute window | 54 | 9,666 | 5,636 | 8,923 | 556 | 2,731 |
| First fresh green after red | 76 | 12,297 | 2,785 | 12,135 | 836 | 8,514 |

The second selection deliberately favors long remaining greens. Every test began just after a green change and all 76 retained that same update across the short artificial break. In 11 cases a hypothetical green lasted at least 166 seconds. Seven of the 11 occurred at Renaissance. Only one of the 54 fixed-window cases lasted that long, at Plaza Entrance. The two selections can overlap. Their totals cannot be pooled.

The hypothetical additions matched the archived colors wherever both were available. Yet 1,174 of 2,202 additional green seconds in the first test and 3,517 of 9,350 in the second lacked at least one observed side-street through phase. At Renaissance, those missing side indications affected 721 of 866 added P2 green seconds and 586 of 761 added P6 green seconds in the second test. There was no independent controller reference. The agreement measures consistency among reports from the same cache. It cannot establish what a controller did while communication was interrupted.

## Protocol

1. Use only the last 20 minutes of the previously examined November 24 development recording, starting at offset 2,400 seconds. Select phase 2 and phase 6 at all seven sites. The direction assignments at Renaissance and Plaza remain provisional. No model fitting uses these tests.
2. In the first selection take the first poll in each five-minute interval as the left endpoint. In the second, choose an observed green update following a valid red poll no more than ten seconds earlier. Require a new timestamp between those polls. Skip overlapping horizons on the same channel within each selection. The second selection excluded two right-censored cases and one interval over 15 seconds.
3. Keep the first right endpoint more than ten seconds later. Hide all intervening polls before calculating estimates. Exclude empty brackets and spans over 15 seconds. Both endpoints must be initialized, in the same session and within the 180-second freshness limit. Withhold a candidate green if a visible side through phase is green or yellow at either endpoint. Missing side reports remain unresolved. Compare the three rules above at one-second resolution. The endpoint tests use information after the gap and cannot make a real-time prediction.
4. For the reset comparison, give the existing partial decoder only the right endpoint and later polls with initialization hidden. Follow each channel up to 180 seconds from the first grid point, ending earlier at the block or hour boundary. Only for an exact repeated report, consider continuing the color into unknown seconds until the next recorded legal transition. Stop on a different update, lost freshness, a session change, an opposing indication for green or a poll interval beyond ten seconds. Never replace a reset estimate. Score the break separately from the following seconds.
5. Use the original clock only after forming the hypotheses. Exclude unknown references from agreement. Keep abstentions, false green, missed green and side evidence separate. The synthetic tests include a failure case where a cache returns to an old reading after hidden contradictory changes. The tests also replace the hidden reports to verify that guesses do not use them.

The script saves an isolated private summary. The dashboard supplement contains timing diagnostics only. Run from the repository root after the phase study has been exported.

```sh
.venv-deepctm/bin/python -B scripts/sr436_mask_breaks.py
.venv-deepctm/bin/python -B scripts/publish_sr436_mask_breaks.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_mask_breaks
```
