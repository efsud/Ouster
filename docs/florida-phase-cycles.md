# Does a different recorded cycle change which transfers pass?

[Inspect Essex on the November phase map](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=3&dir=eastbound&phase=6#transferCheck) · [Check the Plaza repeat](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=4&dir=westbound&phase=2#transferCheck) · [Compare the seven selected cycles](florida-phase-slots.md)

**A single Essex event changes the answer for SR-436.** In the November 24 development hour, one set of phase reports supports a hypothetical transfer of up to five seconds from phase 8 or up to eight seconds from phase 4 to the two SR-436 through phases. Each option preserves every missing indication and has explicit opposing red during the exchange. They share the same arterial interval. No second disjoint window at Essex reproduced this result. No site had all eight phases reported continuously throughout a candidate window.

Neither amount is a timing recommendation. Neither has been tested for a traffic benefit. The editor, phase replay, observed colors, published CTM scores and control settings remain unchanged.

## One event seen twice

The first of the following November 24 windows starts at a phase 6 green onset. The second starts at a phase 2 onset. Times use America/New_York, truncated to whole seconds on the recording grid.

| Reference | Start | End, excluded | Length | Seconds with missing indications |
|---|---|---|---:|---:|
| P6 | 13:37:44 | 13:41:38 | 234 s | 81 |
| P2 | 13:38:18 | 13:41:59 | 221 s | 47 |

Both contain the same 67 seconds of fully reported simultaneous P2 and P6 green beginning at 13:39:05. Both contain the same later side-street intervals.

| Interval beginning | Green phases | Duration in this state | Time available above the editor's 15 s floor |
|---|---|---:|---:|
| 13:39:05 | P2 and P6 | 67 s | 52 s |
| 13:40:20 | P8 | 20 s | 5 s |
| 13:40:47 | P4 | 23 s | 8 s |

For example, taking five seconds from P8 leaves it at 15 seconds and increases the joint arterial interval to 72 seconds. The five seconds of yellow and three seconds of all-red immediately after the arterial green each start five seconds later and retain their lengths. Phases 2 and 6 still end together. The partial records on phases 3, 5 and 7 occur before the exchange and stay in place. There is no basis here to combine the two alternatives, treat the repeated reporting as another test, or assume the controller and pedestrian timings permit either change.

## Sensitivity across the seven intersections

The last three columns count the maximum number of non-overlapping eligible windows in each category separately. A window with transfers in both directions can appear in both end columns. Counts cannot be added across those columns. The windows are from one hour and do not represent independent days.

| Site | Candidate windows | Eligible disjoint windows | Both checks, to SR-436 | Both checks, to side street |
|---|---:|---:|---:|---:|
| Cranes Roost | 28 | 14 | 0 | 0 |
| Hattaway Dr | 29 | 15 | 0 | 1 |
| Renaissance Dr | 22 | 11 | 0 | 0 |
| Essex Ave | 28 | 15 | 1 | 1 |
| Plaza Entrance | 26 | 14 | 0 | 1 |
| Palm Springs Dr | 28 | 14 | 0 | 0 |
| Boston Ave | 29 | 14 | 0 | 0 |

**Hattaway Dr.** The two anchors cover the same exchange already found in the selected cycle. Neither provides a separate recurrence.

**Plaza Entrance.** The qualifying pair only permits a transfer to the side street. The P2 window starts at 13:37:41 and ends at 13:40:54. At that next P2 onset the record shows P6 red. Repeating the window would instead place P6 on green. The end-to-start sequence is locally legal, yet it disagrees with the next observation. The stricter check excludes this window. Preserving equal changes on the tentative P3 and P8 pair does not affect this conclusion.

**Essex Ave.** Only the P6 window lies wholly outside the editor's source window. It ends just as the editor's source begins. The P2 window overlaps both. Requiring a fully reported single green per through phase, no known color mismatch at the next onset and no overlap with the editor leaves just one Essex event across the corridor. Remaining gaps prevent a complete eight-phase check.

## How to reproduce the comparison

1. Use the original November signal traces. For each of P2 and P6 separately, pair consecutive reported green onsets preceded by red or yellow, retaining lengths of 40 through 360 seconds. Unknown-to-green changes cannot start a window. Combine identical endpoints, retaining reference IDs. The 190 distinct windows can overlap. No offsets or rotations create additional samples.
2. Reject known invalid changes between consecutive colors, including the hypothetical repeat, and simultaneous arterial and side-street through greens. Five windows had an interior transition problem, 11 had a repeat transition problem and one had both. No through conflicts were seen among the reported indications. Of the 175 remaining windows, three had no eligible nonzero transfer.
3. Apply the [same two-interval tests](florida-phase-slots.md) to every remaining window. Preserve phase order, coincident edges, yellow durations, explicit all-red durations, anchors and cycle lengths. Require both arterial greens. The two evidence checks require the same unknown flags at each second on each phase, plus explicit opposing red in both intervals. A missing indication elsewhere remains unknown.
4. For each site and category separately, take the earliest finishing window, then the next window starting at or after its end. This maximizes the number of disjoint half-open windows. Separately collapse identical pairs of recorded intervals by their absolute start times and lengths. Check whether the first state of each window agrees with the actual next onset wherever both colors are known. Missing values cannot establish agreement.
5. The audit evaluated 869 interval pairs and 42,684 nonzero edits counting overlapping windows. Of those edits, 1,436 held all missing positions fixed and 506 also passed the opposing-red test. The five passing windows describe only five unique interval pairs spread over three sites. A separate Python reconstruction checked every edit's missing positions and independently solved the disjoint-window counts by dynamic programming.

After the archived template and slot checks, run `node scripts/sr436_phase_cycles.cjs --publish` and `node --test dashboard/tests/test_phase_cycles.js`. The optional local map supplement is keyed to the seven original signal traces. It stays hidden on a different date or if its source does not match. Only aggregate methods and software enter Git. No new CTM simulation, fitting or December review was used to select these windows.
