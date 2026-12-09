import sqlite3
import unittest

from scripts.watch_palm_gates import record_positions, same_interval_totals, save_bins, summary, watermark


class PalmAuditTests(unittest.TestCase):
    def test_three_projections_reuse_one_read_in_the_same_transaction(self):
        from scripts.publish_palm_gate_audit import PALM, palm_projection_reader

        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE frames(site TEXT, session TEXT, received REAL, payload TEXT)")
            selects = []
            db.set_trace_callback(lambda q: selects.append(q) if q.startswith("SELECT session,received,payload") else None)
            args = (db, PALM, 0, 300, "receipt", False, 0., 0.)
            with self.assertRaises(ValueError), palm_projection_reader(db):
                pass
            db.execute("BEGIN")
            with palm_projection_reader(db) as read:
                for _ in range(3):
                    self.assertEqual(read(*args)[0], [])
                self.assertEqual(len(selects), 1)
                read(db, PALM, 300, 600, "receipt", False, 0., 0.)
                self.assertEqual(len(selects), 2)
            db.commit()
            db.execute("INSERT INTO frames VALUES(?,?,?,?)", (PALM, "session", 100, "{}"))
            db.commit()
            db.execute("BEGIN")
            with palm_projection_reader(db) as read:
                self.assertEqual(read(*args)[0], [100])
                self.assertEqual(len(selects), 3)

    def test_fresh_completed_bins_only(self):
        self.assertEqual(watermark({"buffer_end":601,"ingestion_state":"receiving"},605),300)
        self.assertEqual(watermark({"buffer_end":605,"ingestion_state":"receiving"},610),600)
        self.assertIsNone(watermark({"buffer_end":605,"ingestion_state":"receiving"},800))
        self.assertIsNone(watermark({"buffer_end":605,"ingestion_state":"stopped"},610))

    def test_peak_means_use_completed_trips_and_shared_intervals(self):
        def observed(count, trips, delay, covered=300):
            return {"covered": covered, "count": count, "n": trips, "delay": delay}
        def row(original, mapped, model):
            return (0, 300, {"70": {"observed": original, "mapped": mapped, "model": model}})
        one = {"count": 4.5, "trips": 2.5, "delay": 2.}
        two = {"count": 1.5, "trips": 7.5, "delay": 10.}
        values = [row(observed(0,0,None), observed(1,1,4.), one),
                  row(observed(2,1,8.), observed(6,3,12.), two),
                  row(observed(99,99,99.), observed(99,99,99.), None),
                  row(observed(0,0,None,0), observed(99,99,99.), one)]
        result = same_interval_totals(values)
        self.assertEqual(result["bins"], 2)
        self.assertEqual(result["observed"], {"entries": 2, "trips": 1, "delay": 8.})
        self.assertEqual(result["mapped"], {"entries": 7, "trips": 4, "delay": 10.})
        self.assertEqual(result["model"], {"entries": 6., "trips": 10., "delay": 8.})
        self.assertEqual(same_interval_totals(values[2:])["model"], {"entries":None,"trips":None,"delay":None})

    def test_position_ledger_preserves_overlapping_raw_checks_and_rejects_mismatched_totals(self):
        with sqlite3.connect(":memory:") as db:
            sample=dict(total=2,original=0,mapped=2,median=22.,frameSeconds=300)
            wide=dict(bins=[sample]*12,groups={"EW":{"total":24}})
            packet=dict(start=0,end=3600,lateral=wide)
            record_positions(db,packet,20,945)
            record_positions(db,packet,20,945)
            self.assertEqual([end for end, in db.execute("SELECT end FROM positions ORDER BY end")],[600,900])
            with self.assertRaises(ValueError):
                record_positions(db,dict(packet,lateral=dict(wide,groups={})),20,945)

    def test_ledger_excludes_partial_intervals_and_recovers_paired_bins_once(self):
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE bins(end INTEGER PRIMARY KEY,window_end INTEGER,covered INTEGER,records TEXT)")
            measured=dict(count=4,covered=300,stop=18,n=15,delay=7.0)
            model=dict(count=5.5,delay=6.0)
            def data(mapped,clock):
                g=dict(observed=[measured]*12,model=[model]*12)
                if mapped:g["mapped"]=[measured|{"count":9}]*12
                return dict(start=0,end=3600,site="Palm",sources={"Palm":{"knownWestboundBins":clock}},
                            gates={key:g for key in ["70","50","30"]})
            save_bins(db,data(False,[300]*12),93,1535)
            save_bins(db,data(True,[300,300,210,300,300,300]*2),93,1535)
            save_bins(db,data(True,[300]*12),93,1535)
            s=summary(db,93,1535)
            self.assertEqual((s["bins"],s["expected"],s["missingDue"]),(4,4,0))
            mapped=s["gates"]["70"]["mapped"]
            self.assertEqual((mapped["entries"],mapped["countBins"],mapped["delayBins"]),(36,3,3))
            self.assertEqual((mapped["countMAE"],mapped["delayMAE"]),(3.5,1))


if __name__ == "__main__":
    unittest.main()
