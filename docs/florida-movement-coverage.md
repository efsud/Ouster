# SR-436 movement and phase coverage

[Plaza Entrance](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#movements) · [Renaissance Dr](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=2&bin=0#movements) · [December map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=eastbound&metric=count&site=5&bin=0#overview)

**The physical CTM routes through, left-turn and right-turn traffic at all seven intersections. Coverage is incomplete.** Of 28 possible approaches, 27 have a classified sample. All 14 approaches on SR-436 are represented. The south approach at Renaissance had no classified turns and is omitted. On active approaches, 75 of 81 possible movements have a positive share. A zero share does not establish whether a turn is legal or whether a road exists.

## Read the map

Select an intersection on **Westbound CTM** and open **Turns and signal coverage**. The same site, recording and five-minute window drive the map and the panel. The highlighted row follows the selected SR-436 direction. The two side rows indicate where traffic comes from. The arrows on the error map still compare the selected studies. The movement panel always describes the timed physical baseline.

The table reports two different quantities.

- **Share** is the November 24 classification count for that movement divided by the sum of the three known movement counts on that approach. The model keeps that split on both dates. Vehicles continuing to another intersection are assigned the next approach's split. This is an aggregate routing model.
- **Classified** is the selected recording's full-hour sample. It is neither a five-minute gate count nor the number that the simulation discharged. Selecting five minutes changes the signal coverage only. In the [seven-site export](../dashboard/static/florida-movements.js), rows with an omitted approach have blank shares and blank phase fields. Coverage can be repeated for several movements that share a phase. Never sum those seconds across movements.

For example, November Plaza westbound has 1,513 through, 1 left and 105 right, giving 93.45%, 0.06% and 6.49% of the 1,619 classified movements. One left turn provides little information about a reliable left-turn rate. The December archive also includes three through classifications from the north at Plaza and one westbound right at Palm Springs where the November model has zero share. They need independent map and track review. December has supplied no new fitted splits.

Side-street demand is spread uniformly using that hour's classified total. The two external arterial inputs supply demand, while the interior counts serve as observations. The model does not account for every driveway exchange. Dedicated pockets are used only where present in the CTM geometry. Right turns use the through indication. Some left turns share the through indication and others have a separate phase. Permissive turns, yielding and right-on-red operation are not verified from the available channels. The assignments at Plaza and Renaissance remain provisional.

## Missing seconds on the through-phase channels

Each number counts seconds in one 3,600-second replay. Wording such as “westbound P2” refers to the modeled assignment. Original → timed compares the original unknown seconds with the unknown seconds remaining after the existing [report recovery](florida-phase-recovery.md). The check found no overwritten indications.

| Site | Nov 24 WB P2 | Nov 24 EB P6 | Dec 10 WB P2 | Dec 10 EB P6 |
| --- | ---: | ---: | ---: | ---: |
| Plaza | 71 → 71 | 108 → 108 | 96 → 96 | 162 → 162 |
| Renaissance | 642 → 248 | 836 → 476 | 58 → 58 | 356 → 356 |

In November, **394 P2 and 360 P6 seconds** at Renaissance already had usable individual channel evidence in the timed baseline. Remaining gaps are unknown. The CTM withholds service on unknown indications, which can overstate waiting. Eligibility still uses the original coverage. No clock or score changed in this audit.

### Could the phase IDs be interchangeable?

Compare the original color at both phase IDs at exactly the same second. Discard the second if either is unknown. The numerator below is the number of different colors. The denominator is jointly known seconds.

| November 24 | P2 vs P4 | P2 vs P6 | P3 vs P8 |
| --- | ---: | ---: | ---: |
| Plaza | 1,068 / 1,262 | 321 / 3,471 | 181 / 2,868 |
| Renaissance | 277 / 355 | 350 / 2,764 | 0 / 2,639 |

P2 and P4 must remain distinct at both sites. P3 and P8 agreed in the jointly known Renaissance seconds on both dates, but disagreed at Plaza. Agreement cannot fill an outage when both channels are missing. Movement-to-phase registration still needs an independent controller event log and a site-specific phase diagram.

## Reproduce the audit

With the saved aggregate study inputs available locally, run these from the repository root.

```sh
node scripts/sr436_movement_coverage.cjs --publish
node --test dashboard/tests/test_florida_movements.js
```

The [builder](../scripts/sr436_movement_coverage.cjs) verifies the model's actual lane groups, route weights and phases against the fixed inputs and reconciles each five-minute channel total with the saved recovery audit. It refuses to replace a different local packet. The browser cross-checks phase assignments, original through coverage, full-hour recovery totals and recording times before displaying it. [Earlier physical comparisons](florida-ctm-decision.md) remain available. These checks verify the implementation against stored evidence. They cannot verify the field signal wiring or the identities of individual vehicles.
