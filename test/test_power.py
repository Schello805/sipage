import datetime as dt
import importlib.util
from pathlib import Path
import unittest
from zoneinfo import ZoneInfo
from unittest.mock import patch
import tempfile
import json

spec = importlib.util.spec_from_file_location('power_helper', Path(__file__).parent.parent / 'deploy/sipage-power.py')
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)

def plan():
    return {'enabled': True, 'rtcConfirmed': True, 'timezone': 'Europe/Berlin', 'days': [{'day': i, 'enabled': i < 6, 'wake': '06:00', 'shutdown': '18:00'} for i in range(1, 8)]}

class PowerTests(unittest.TestCase):
    def test_weekend_and_timezone(self):
        p = plan()
        _, zone = helper.parse_plan({'power': p})
        wake = helper.next_wake(p, zone, dt.datetime(2026, 12, 11, 18, tzinfo=dt.timezone.utc))
        self.assertEqual(wake.isoformat(), '2026-12-14T06:00:00+01:00')
        self.assertTrue(helper.scheduled_shutdown(p, zone, dt.datetime(2026, 12, 14, 17, tzinfo=dt.timezone.utc)))

    def test_invalid_times_and_missing_verification(self):
        p = plan()
        p['days'][0]['wake'] = '22:00'
        self.assertRaises(ValueError, helper.parse_plan, {'power': p})
        p = plan()
        p['rtcConfirmed'] = False
        self.assertRaises(ValueError, helper.parse_plan, {'power': p})

    def test_does_not_poweroff_after_rtc_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'config.json'
            file.write_text(json.dumps({'power': plan()}))
            now = dt.datetime.now(dt.timezone.utc)
            (Path(directory) / 'power-request.json').write_text(json.dumps({'action': 'shutdown', 'requestedAt': now.isoformat(), 'expiresAt': (now + dt.timedelta(seconds=100)).isoformat()}))
            with patch.object(helper.shutil, 'which', side_effect=lambda name: '/usr/bin/' + name), patch.object(helper.Path, 'exists', return_value=True), patch.object(helper.subprocess, 'run', side_effect=RuntimeError('RTC failed')) as run:
                helper.main(file)
                self.assertEqual(run.call_count, 1)
                self.assertIn('rtcwake', run.call_args.args[0][0])
                self.assertIn('RTC failed', json.loads((Path(directory) / 'power-status.json').read_text())['lastError'])

if __name__ == '__main__':
    unittest.main()
