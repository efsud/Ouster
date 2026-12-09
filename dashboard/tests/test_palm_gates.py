import sqlite3
import unittest

from scripts.watch_palm_gates import save_bins, summary, watermark


class PalmAuditTests(unittest.TestCase):
    def test_fresh_completed_bins_only(self):
        self.assertEqual(watermark({"buffer_end":601,"ingestion_state":"receiving"},605),300)
        self.assertEqual(watermark({"buffer_end":605,"ingestion_state":"receiving"},610),600)
        self.assertIsNone(watermark({"buffer_end":605,"ingestion_state":"receiving"},800))
        self.assertIsNone(watermark({"buffer_end":605,"ingestion_state":"stopped"},610))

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
