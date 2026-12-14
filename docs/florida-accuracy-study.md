# SR-436 physical CTM accuracy study

[Compare the validation runs](http://127.0.0.1:8773/florida-accuracy.html?period=valid) · [Review December 10](http://127.0.0.1:8773/florida-accuracy.html?period=test) · [Inspect the November gate diagnostic](http://127.0.0.1:8773/florida-accuracy.html?period=train)

**Keep the existing model.** Of 69 validation candidates, 48 reduced delay error and three preserved both directional count errors. No candidate did both. The best delay result reduced error by 1.60 seconds per vehicle (7.9%) but raised eastbound count error by 0.86 vehicles per five minutes. The automated selection rejected it. The current CTM still has large errors and should not yet be used to rank signal plans as if their effects were known.

## Read the map

Use **CTM accuracy study** in the Florida navigation rail. Select a recording, direction, intersection and interval. Switch between entries and delay. The map labels show measured and modeled values. The cell colors show simulated density in vehicles per kilometre per lane. The cells follow approximate local carriageway geometry. Intersection turn cells are offset for legibility. Hover over a cell to see its length and lanes.

The December 8 view overlays the lowest-delay rejected trial. Switch the density selector to compare it with the baseline. The November and December 10 views show the retained baseline. All seven sites are listed even when their observations fail the quality checks. The table gives the reasons. The matched reference is a separate sensitivity layer. The CSV contains 504 approach intervals × two measures, with signed errors and exclusions. The rejected trial has rows only on December 8.

## Three separate recordings

All times are local to Florida in America/New_York. Computation uses each exact recording start, including the fractional seconds. A bin is 300 seconds, including its start and excluding its end.

| Recording in 2026 | Use | Delay MAE (s/vehicle) | EB count MAE (vehicles/5 min) | WB count MAE (vehicles/5 min) |
| --- | --- | ---: | ---: | ---: |
| Nov 24, 13:16:39–14:16:39 | Baseline on calibration data | 16.64 (98) | 37.76 (36) | 63.01 (44) |
| Dec 8, 20:01–21:01 | Validation baseline | 20.25 (94) | 32.94 (52) | 50.53 (35) |
| Same Dec 8 hour | Rejected FDOT link and green discharge trial | 18.65 (94) | 33.80 (52) | 50.43 (35) |
| Dec 10, 14:39:20–15:39:20 | Retained baseline on retrospective test | 15.18 (111) | 28.43 (43) | 77.44 (47) |

Parentheses give scored five-minute approach intervals. Different dates have different traffic and coverage. A smaller error on another date does not demonstrate that a model change helped. December 8 previously informed signal recovery. December 10 overlapped earlier dashboard and trajectory reviews. A blind evaluation needs a later recording. No rejected model was run on the December 10 test.

The December 10 archive contained 251,009 saved frames. A read transaction preserved 5,294 in-hour polls in the same sessions, plus surrounding records. Its integrity check and frame archive checksums passed. Known through signal ranged from 3,244 to 3,581 seconds. The phase mappings for Renaissance Drive and Plaza Entrance remain assumptions. Receipt times with bounded delivery corrections do not establish exact clock synchronization.

## Model and search

The [previous CTM](florida-physical-ctm-validation.md) uses 217 cells, a one-second update, finite storage, a ten-minute warm-up and an effective capacity of 2,300 vehicles/hour/lane. The development replay reproduced the archived November modeled values and the December 8 [Boston and Plaza update](florida-boston-westbound-replay.md) cell densities. The baseline demand series and signal schedules stay identical across candidates. Unknown signals prevent discharge. Local measured side-street movement totals are spread over the hour. Unmeasured driveway demand remains uncertain. The experiment measures replay conditional on these inputs.

1. Fit on November 24. Test 1,700, 1,850, 2,000, 2,150 and 2,300 vehicles/hour/lane. Vary the green discharge share from 0 to 1 in quarters and the start-up loss from 0 to 2 seconds after a known non-green state. Try common arterial parameters and a variant that keeps westbound discharge fixed.
2. At a multilane stop cell, let S be total sending capacity for that step, N total stock, A stock allowed to move on green, v free speed and L cell length. Each active movement with stock n requests n × [(1 − share) × S/N + share × min(v/L, S/A)]. When A is zero, demand is zero. Single lanes retain proportional sharing. Turn proportions, downstream receiving limits and signal rules still apply. This is an assumption about passing blocked movements in other lanes.
3. The first 75 global settings yielded only the baseline when both count checks were imposed during calibration. The expanded experiment considered 150 settings including those 75. For each direction policy, release share and start-up loss, retain the lowest November delay error below baseline with no lost delay intervals and the best such fit protecting both counts, if distinct. This yielded 34 candidates. Also evaluate the public inventory link widths with those same 34 settings and the original settings. That brought the total to 185 calibration evaluations. No data from the final test were used to rank these models.
4. Validate on December 8. Require a strict reduction in corridor delay MAE and no increase in either directional count MAE, using unrounded values. Reject a loss of baseline coverage. Keep the baseline when no alternative qualifies. The lowest-delay trial with original link widths improved delay by 0.43 s/vehicle but exceeded the westbound limit by 0.00144 vehicles per interval. This is a decision under a strict rule, not evidence of a meaningful difference in the field.
5. Only after locking that choice, score the retained baseline once on December 10. Its delay MAE was 17.58 seconds eastbound and 12.82 westbound. The largest supported westbound count shortfalls were Cranes Roost (111.06 vehicles per five minutes) and Palm Springs (94.17). The model conserved vehicle mass to within 0.000001 vehicle. Its end-of-hour external backlog was about 952 vehicles, including warm-up effects and side streets. Conservation alone does not establish accuracy.

## Scoring and coverage

Counts measure upstream crossings at 70 m. The Cranes Roost eastbound and Boston westbound counts supply boundary traffic and earn no count prediction credit. Delay uses continuous observed trips between 70 m and 10 m upstream, minus 60 m divided by the fixed free speed. Bin entries by upstream crossing and delay by downstream completion. For each metric take the mean of absolute modeled minus observed differences over supported approach intervals. Each interval has equal weight. These are approach-segment delay errors, not complete corridor travel times.

Require 240 seconds of frames and known through signal, and at least half the downstream crossings supported at both gates. Exclude unverified zeros. Delay needs 15 measured traversals and at least one simulated completion. Seven otherwise eligible validation intervals had insufficient simulated service. The December 8 Palm Springs westbound count of 23 reflects clipped data and is excluded from both scores. Without its raw positions that historical count cannot be repaired. Three December 10 approaches had no scored delay intervals (Hattaway westbound, Renaissance westbound and Boston eastbound).

For December 10, 99 intervals had both delay references. Holding those intervals fixed, error was 15.12 seconds against observations and 10.68 with matched estimates included. This difference illustrates how a reconstruction can change the reference. It cannot confirm any vehicle identity. The road-aligned Palm reference has no directly comparable matched layer.

## Independent checks on geometry and demand

The [FDOT signal inventory](https://services1.arcgis.com/O1JpcwDW8sjYuddV/ArcGIS/rest/services/Traffic_Signal_Locations_TDA/FeatureServer/0) returned seven signals on roadway 77080000. Their points lie 2.6–11.5 m from the supplied sensor origins. The [posted limit](https://services1.arcgis.com/O1JpcwDW8sjYuddV/ArcGIS/rest/services/Maximum_Speed_Limit_TDA/FeatureServer/0) is 40 mph. This agrees with the reference speed but does not measure free-flow speed. The [lane inventory](https://services1.arcgis.com/O1JpcwDW8sjYuddV/ArcGIS/rest/services/Number_of_Lanes_TDA/FeatureServer/0) suggests four lanes at the approximate entry mileposts. Applying that at the upstream links of Plaza westbound, Palm westbound and Boston eastbound was a hypothesis. The final 60 m retained the original turn pockets. The annual volumes have no equivalent five-minute timestamps. The FDOT interval query returned no features in this corridor box.

At Palm, the road-aligned filter counted 1,294 versus 85 November entries and 1,601 versus 55 December 10 entries. These are local track counts. Neither corridor ownership nor identity is field verified. The December 10 Boston westbound boundary supplied just 437 entries. Some discrepancy may be attributable to gate clipping, local driveways or fragmented tracks.

**Boston training-only audit.** On the same 34,194 November raw frames (6,590 processed), 942 of 1,274 westbound through gate crossings in a wide diagnostic strip lay outside the original 18 m limit. The median lateral offset was 20.87 m. A 12 m half-width strip around the cached westbound OpenStreetMap centreline retained 1,438 total entries versus the original 409. Neither the wide strip nor the mapped strip is an independently counted traffic volume. In a separate November-only run, replacing only Boston westbound demand reduced westbound count error from 63.01 to 38.34, increased eastbound count error from 37.76 to 38.17, and raised delay error from 17.11 to 18.52 over the same 92 intervals, excluding delay at the changed boundary. This finding did not change the frozen comparison.

Prioritize a lane and boundary audit and new synchronized recordings before a signal optimization experiment. One calibration hour cannot support a defensible GNN performance claim.

## Reproduce safely

Use Python 3.11 and Node 22 from the project root. Keep raw records, the SQLite files and per-vehicle traces local. The archived November sample, the previous validation directory, the December 10 snapshot and phase archive, and local GIS layers are required. Existing study files are retained. The model commands refuse to replace locked output. Do not rerun the December test to select another model.

Refresh only the aggregate dashboard and test it with the existing results.

~~~sh
python3 scripts/publish_accuracy_study.py
node --test dashboard/tests/test_accuracy_study.js dashboard/tests/test_florida_ctm_validation.js dashboard/tests/test_florida_simulation.js dashboard/tests/test_florida_ctm_views.js dashboard/tests/test_palm_gates.js
python3 -m unittest dashboard.tests.test_accuracy_export dashboard.tests.test_boston_gap_study dashboard.tests.test_plaza_gap dashboard.tests.test_palm_gates dashboard.tests.test_florida_simulation_inputs
python3 -m dashboard.server --combined-live --port 8773
~~~

For provenance, the build order in an isolated copy with the original source archives is as follows. Use the preserved phase snapshot when the rolling database no longer contains the hour. Public services can change, so retain the original extractions for exact reproduction.

~~~sh
python3 scripts/prepare_accuracy_study.py archive
python3 scripts/prepare_accuracy_study.py verify-test
python3 scripts/prepare_accuracy_study.py development
python3 scripts/accuracy_fdot.py
python3 scripts/publish_accuracy_study.py --inventory
node scripts/study_accuracy.cjs develop
python3 scripts/prepare_accuracy_study.py test-gate
node scripts/study_accuracy.cjs test
python3 scripts/audit_accuracy_boundaries.py > data/mgctm/accuracy-20261213/nov-boston-audit.json
node scripts/check_training_boundary.cjs > data/mgctm/accuracy-20261213/nov-boston-sensitivity.json
python3 scripts/publish_accuracy_study.py
~~~

Local results are under `data/mgctm/accuracy-20261213`. The final selection, test input and test result are separate files. The browser reads aggregate values only. The CSV test recalculates displayed errors and verifies timestamps. Software tests, map alignment checks and retrospective performance are distinct from independent field validation.
