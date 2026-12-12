#!/usr/bin/env python3
"""Root-owned RTC/power helper; no shell, downloaded code or arbitrary commands."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import shutil
import subprocess
import uuid
from zoneinfo import ZoneInfo

UTC = dt.timezone.utc

def parse_plan(config):
    p = config.get('power', {})
    if not isinstance(p.get('enabled', False), bool):
        raise ValueError('enabled muss boolean sein')
    timezone = ZoneInfo(p.get('timezone', 'Europe/Berlin'))
    days = p.get('days', [])
    if len(days) != 7 or {d.get('day') for d in days} != set(range(1, 8)):
        raise ValueError('Ungültiger Wochenplan')
    for d in days:
        if not isinstance(d.get('enabled'), bool):
            raise ValueError('Ungültiger Tag')
        for field in ('wake', 'shutdown'):
            time = dt.time.fromisoformat(d[field])
            if time.strftime('%H:%M') != d[field]:
                raise ValueError('Uhrzeit muss HH:MM sein')
        if d['enabled'] and d['wake'] >= d['shutdown']:
            raise ValueError('Startzeit muss vor Ausschaltzeit liegen')
    if p.get('enabled') and (p.get('rtcConfirmed') is not True or not any(d['enabled'] for d in days)):
        raise ValueError('RTC-Freigabe oder aktiver Tag fehlt')
    return p, timezone

def next_wake(plan, timezone, now):
    local = now.astimezone(timezone)
    for offset in range(9):
        date = local.date() + dt.timedelta(days=offset)
        day = next((d for d in plan['days'] if d['day'] == date.isoweekday() and d['enabled']), None)
        if not day:
            continue
        candidate = dt.datetime.combine(date, dt.time.fromisoformat(day['wake']), tzinfo=timezone)
        # Reject nonexistent local times during the spring DST transition.
        if candidate.astimezone(UTC).astimezone(timezone).replace(tzinfo=None) != candidate.replace(tzinfo=None):
            continue
        if candidate.astimezone(UTC) > now:
            return candidate
    raise ValueError('Kein nächster Start innerhalb von acht Tagen')

def scheduled_shutdown(plan, timezone, now):
    local = now.astimezone(timezone)
    return any(d['enabled'] and d['day'] == local.isoweekday() and d['shutdown'] == local.strftime('%H:%M') for d in plan['days'])

def atomic_json(file, value):
    temporary = file.with_name(file.name + '.' + str(uuid.uuid4()) + '.tmp')
    temporary.write_text(json.dumps(value), encoding='utf8')
    os.chmod(temporary, 0o644)
    temporary.replace(file)

def main(config_path):
    now = dt.datetime.now(UTC)
    directory = config_path.parent
    status_path = directory / 'power-status.json'
    request_path = directory / 'power-request.json'
    status = {}
    try:
        status = json.loads(status_path.read_text())
    except (OSError, ValueError):
        pass
    rtcwake = shutil.which('rtcwake')
    systemctl = shutil.which('systemctl')
    ready = bool(rtcwake and systemctl and Path('/sys/class/rtc/rtc0/wakealarm').exists())
    status.update(checkedAt=now.isoformat(), ready=ready)
    try:
        config = json.loads(config_path.read_text())
        plan, timezone = parse_plan(config)
        if not ready:
            raise ValueError('rtcwake, systemctl oder RTC-Wake-Schnittstelle fehlt')
        if not plan.get('enabled'):
            atomic_json(status_path, status)
            return
        request = None
        try:
            request = json.loads(request_path.read_text())
            request_path.unlink()
            expires = dt.datetime.fromisoformat(request['expiresAt'].replace('Z', '+00:00'))
            issued = dt.datetime.fromisoformat(request['requestedAt'].replace('Z', '+00:00'))
            if not (issued <= now <= expires and (expires - issued).total_seconds() <= 120):
                request = None
        except FileNotFoundError:
            pass
        action = request.get('action') if request else None
        event_key = now.astimezone(timezone).strftime('%Y-%m-%dT%H:%M')
        if not action and scheduled_shutdown(plan, timezone, now) and status.get('lastScheduledEvent') != event_key:
            action = 'shutdown'
            status['lastScheduledEvent'] = event_key
        if action in ('arm', 'shutdown'):
            wake = next_wake(plan, timezone, now)
            # Never shut down unless programming the RTC alarm succeeded.
            subprocess.run([rtcwake, '-m', 'no', '-t', str(int(wake.timestamp()))], check=True, timeout=15, capture_output=True)
            status.update(lastAction=action, nextWake=wake.isoformat(), lastError=None)
            atomic_json(status_path, status)
            if action == 'shutdown':
                subprocess.run([systemctl, 'poweroff'], check=True, timeout=15, capture_output=True)
        atomic_json(status_path, status)
    except Exception as error:
        status['lastError'] = str(error)
        atomic_json(status_path, status)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', type=Path, default=Path('/opt/hallenmonitor/data/config.json'))
    args = parser.parse_args()
    main(args.config)
