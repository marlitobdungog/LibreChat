#!/usr/bin/env python3
"""Isolated installer/launcher integration checks. No Docker daemon or live secrets."""
from pathlib import Path
import contextlib
import getpass
import grp
import io
import json
import os
import runpy
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

root = Path(__file__).resolve().parent
setup = root / 'bin/orbit-scheduler-setup'
helper = root / 'orbit-scheduler-config.cjs'
launcher = root / 'bin/librechat'

class InstallerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.out = self.dir / 'orbit-scheduler'
        self.yaml = self.dir / 'librechat.yaml'
        self.release = self.dir / 'release.json'
        self.uri = 'registry.example/librechat-api:v0.8.12-orbit.1'
        self.release.write_text(json.dumps({'version':'v0.8.12-orbit.1','images':{'API':self.uri,'WEB':'web','DB':'db'}}, indent=2))
        self.yaml.write_text("""version: '1.3.19'
interface:
  agentEvents: {use: true, create: true}
  schedules: {use: true, create: true, fixed: true, fixedDispatch: true}
endpoints:
  agents:
    events: {enabled: true}
mcpServers:
  weather: {type: streamable-http, url: 'https://example.invalid/mcp'}
""")
        self.token = 'dummy_sched_key_0123456789'

    def prepare(self, *flags, agent=True):
        args = [str(setup),'--owner','a'*24,'--uid','1001','--gid','1001',
                '--yaml',str(self.yaml),'--release',str(self.release),'--out',str(self.out),
                '--helper',str(helper),'--fragment',str(root/'librechat.agent-scheduler.yaml'),'--port','3090']
        if agent:
            args += ['--agent', 'agent_demo_1']
        args.extend(flags)
        run = subprocess.run
        def stub(cmd, **kwargs):
            assert cmd[:3] == ['docker', 'run', '--rm']
            assert '--network=none' in cmd and '--pull=never' in cmd
            return run(['node','-e',cmd[-1]], cwd=root.parent, **kwargs)
        with patch('sys.argv',args), patch.object(os,'geteuid',return_value=0), \
             patch.object(os,'chown'), patch.object(grp,'getgrnam',return_value=type('Group',(),{'gr_gid':972})()), \
             patch.object(subprocess,'run',side_effect=stub), patch.object(getpass,'getpass',return_value=self.token), \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            runpy.run_path(str(setup),run_name='__main__')

    def test_opt_in_merge_restart_persistence(self):
        original = self.yaml.read_bytes()
        self.prepare()
        self.assertEqual(self.yaml.read_bytes(), original)
        merged = (self.out/'librechat.yaml').read_text()
        self.assertIn('agent-scheduler:',merged)
        self.assertIn('weather:',merged)
        self.assertIn('{{LIBRECHAT_USER_ID}}',merged)
        self.assertIn('startup: false',merged)
        self.assertNotIn(self.token,merged)
        compose = json.loads((self.out/'compose.json').read_bytes())['services']
        api, worker = compose['api'],compose['orbit-scheduler']
        self.assertEqual(api['volumes'][0],worker['volumes'][0])
        self.assertEqual(worker['environment']['LIBRECHAT_BASE_URL'],'http://127.0.0.1:3090')
        self.assertEqual(worker['user'],'1001:1001')
        self.assertNotIn(self.token,json.dumps(compose))
        self.assertEqual((self.out/'worker.env').stat().st_mode & 0o777,0o640)
        self.assertEqual((self.out/'jobs').stat().st_mode & 0o777,0o700)
        job = self.out/'jobs'/'jobs.sqlite'
        job.write_bytes(b'test-pending-job')
        with self.assertRaises(SystemExit): self.prepare()
        self.assertEqual(job.read_bytes(),b'test-pending-job')

    def add_main_scheduler(self):
        fragment = (root/'librechat.agent-scheduler.yaml').read_text()
        self.yaml.write_text(self.yaml.read_text() + fragment.removeprefix('mcpServers:\n'))

    def test_canonical_install_uses_only_main_yaml(self):
        self.add_main_scheduler()
        original = self.yaml.read_bytes()
        self.prepare('--canonical-yaml')
        spec = json.loads((self.out/'compose.json').read_text())['services']
        self.assertEqual(self.yaml.read_bytes(), original)
        self.assertFalse((self.out/'librechat.yaml').exists())
        self.assertEqual(spec['api']['environment']['CONFIG_PATH'], '/app/librechat.yaml')
        self.assertEqual(spec['api']['volumes'][1]['source'], str(self.yaml))
        self.assertEqual(spec['api']['volumes'][1]['read_only'], True)

    def test_per_agent_uses_dedicated_key_id_without_legacy_agent(self):
        self.add_main_scheduler()
        key_id = 'b' * 24
        self.prepare('--canonical-yaml', '--per-agent', '--worker-key-id', key_id, agent=False)
        spec = json.loads((self.out/'compose.json').read_text())['services']
        api, worker = (spec[name]['environment'] for name in ('api','orbit-scheduler'))
        self.assertEqual(api['AGENT_SCHEDULER_WORKER_KEY_ID'], key_id)
        self.assertNotIn('AGENT_SCHEDULER_WORKER_KEY_ID', worker)
        self.assertNotIn('BRUNO_AGENT_ID', worker)
        for env in (api, worker):
            self.assertEqual(env['AGENT_SCHEDULER_PER_AGENT_ENABLED'], 'true')
            self.assertEqual(env['AGENT_SCHEDULER_FIXED_ENABLED'], 'true')
            self.assertNotIn('LIBRECHAT_AGENTS_KEY', env)

    def test_per_agent_rejects_missing_key_id(self):
        self.add_main_scheduler()
        with self.assertRaises(SystemExit):
            self.prepare('--canonical-yaml', '--per-agent', agent=False)
        self.assertFalse(self.out.exists())

    def test_per_agent_rejects_disabled_native_fixed_dispatch(self):
        self.add_main_scheduler()
        self.yaml.write_text(self.yaml.read_text().replace('fixedDispatch: true', 'fixedDispatch: false'))
        with self.assertRaises(SystemExit):
            self.prepare('--canonical-yaml', '--per-agent', '--worker-key-id', 'b'*24, agent=False)
        self.assertFalse(self.out.exists())

    def test_per_agent_migration_retains_legacy_dispatch_for_old_jobs(self):
        self.prepare()
        self.add_main_scheduler()
        jobs = self.out/'jobs'/'jobs.sqlite'
        jobs.write_bytes(b'pending-old-job')
        old_key = (self.out/'worker.env').read_bytes()
        with self.assertRaisesRegex(SystemExit, '^0$'):
            self.prepare('--migrate-canonical', '--per-agent', '--worker-key-id', 'b'*24)
        services = json.loads((self.out/'compose.json').read_text())['services']
        api, worker = (services[name]['environment'] for name in ('api', 'orbit-scheduler'))
        self.assertEqual(worker['BRUNO_AGENT_ID'], 'agent_demo_1')
        self.assertEqual(worker['AGENT_SCHEDULER_PER_AGENT_ENABLED'], 'true')
        self.assertEqual(api['AGENT_SCHEDULER_WORKER_KEY_ID'], 'b'*24)
        self.assertEqual(jobs.read_bytes(), b'pending-old-job')
        self.assertEqual((self.out/'worker.env').read_bytes(), old_key)

    def test_canonical_refuses_missing_scheduler_config(self):
        with self.assertRaises(SystemExit):
            self.prepare('--canonical-yaml')
        self.assertFalse(self.out.exists())

    def test_migrate_preserves_sqlite_key_and_rollback(self):
        self.prepare()
        legacy = (self.out/'compose.json').read_bytes()
        creds = (self.out/'worker.env').read_bytes()
        previous = (self.out/'librechat.yaml').read_bytes()
        jobs = self.out/'jobs'/'jobs.sqlite'
        jobs.write_bytes(b'pending')
        self.add_main_scheduler()
        self.assertRaisesRegex(SystemExit, '^0$', self.prepare, '--migrate-canonical')
        self.assertEqual((self.out/'compose.json.legacy').read_bytes(), legacy)
        self.assertEqual((self.out/'worker.env').read_bytes(), creds)
        self.assertEqual((self.out/'librechat.yaml').read_bytes(), previous)
        self.assertEqual(jobs.read_bytes(), b'pending')
        current = json.loads((self.out/'compose.json').read_bytes())['services']
        self.assertEqual(current['api']['environment']['CONFIG_PATH'], '/app/librechat.yaml')
        self.assertEqual(current['orbit-scheduler'], json.loads(legacy)['services']['orbit-scheduler'])

    def test_migrate_refuses_drift_without_overwriting_either_yaml(self):
        self.prepare()
        self.add_main_scheduler()
        with self.yaml.open('a') as file:
            file.write('cache: true\n')
        legacy = (self.out/'compose.json').read_bytes()
        original = self.yaml.read_bytes()
        self.assertRaisesRegex(SystemExit, '^1$', self.prepare, '--migrate-canonical')
        self.assertEqual((self.out/'compose.json').read_bytes(), legacy)
        self.assertEqual(self.yaml.read_bytes(), original)
        self.assertFalse((self.out/'compose.json.legacy').exists())

    def test_does_not_replace_existing_tool(self):
        self.yaml.write_text(self.yaml.read_text()+'  agent-scheduler: {type: stdio}\n')
        with self.assertRaises(SystemExit): self.prepare()
        self.assertFalse(self.out.exists())

    def test_does_not_enable_global_events(self):
        self.yaml.write_text(self.yaml.read_text().replace('enabled: true','enabled: false'))
        with self.assertRaises(SystemExit): self.prepare()
        self.assertFalse(self.out.exists())

    @unittest.skipUnless(shutil.which('docker'), 'Docker CLI not installed')
    def test_real_compose_accepts_the_generated_overlay(self):
        self.prepare()
        temp = self.dir / 'runtime.env'
        temp.write_text('PORT=3090\n')
        env = dict(os.environ, API=self.uri, WEB='example.invalid/web:1', DB='example.invalid/db:1',
                   BUILD_BRANCH='v0.8.12-orbit.1', LIBRECHAT_ENV_FILE=str(temp))
        output = subprocess.check_output(['docker','compose','--env-file',str(temp),
            '-f',str(root/'docker-compose.yml'),'-f',str(self.out/'compose.json'),
            'config','--format','json'],env=env,text=True,stderr=subprocess.PIPE)
        spec = json.loads(output)['services']
        self.assertEqual(spec['orbit-scheduler']['image'],self.uri)
        self.assertEqual(spec['orbit-scheduler']['network_mode'],'service:api')
        self.assertNotIn('LIBRECHAT_AGENTS_KEY',spec['api']['environment'])
        self.assertIn('mongodb',spec)
        self.assertEqual(spec['api']['environment']['CONFIG_PATH'],'/app/orbit-scheduler.yaml')

    @unittest.skipUnless(shutil.which('docker'), 'Docker CLI not installed')
    def test_canonical_compose_keeps_only_the_main_config_mount(self):
        self.add_main_scheduler()
        self.prepare('--canonical-yaml', '--per-agent', '--worker-key-id', 'b'*24, agent=False)
        temp = self.dir/'runtime.env'
        temp.write_text('PORT=3090\n')
        env = dict(os.environ, API=self.uri, WEB='example.invalid/web:1', DB='example.invalid/db:1',
                   BUILD_BRANCH='v0.8.12-orbit.1', LIBRECHAT_ENV_FILE=str(temp),
                   LIBRECHAT_ENV_GID='972', LIBRECHAT_CONFIG_FILE=str(self.yaml))
        output = subprocess.check_output(['docker','compose','--env-file',str(temp),
            '-f',str(root/'docker-compose.yml'),'-f',str(root/'docker-compose.override.yaml.example'),
            '-f',str(self.out/'compose.json'),'config','--format','json'],env=env,text=True,stderr=subprocess.PIPE)
        spec = json.loads(output)['services']
        mounts = spec['api']['volumes']
        self.assertEqual(len([m for m in mounts if m['target']=='/app/librechat.yaml']),1)
        self.assertFalse(any(m['target']=='/app/orbit-scheduler.yaml' for m in mounts))
        self.assertNotIn('LIBRECHAT_AGENTS_KEY',spec['api']['environment'])
        self.assertNotIn('BRUNO_AGENT_ID',spec['orbit-scheduler']['environment'])
        self.assertIn('mongodb',spec)

    def test_launcher_scopes_restart_and_no_overlay_before_opt_in(self):
        bindir = self.dir/'bin'
        bindir.mkdir()
        docker = bindir/'docker'
        docker.write_text("""#!/bin/sh
case "$1" in
  image) exit 0 ;;
  run) for last do :; done; exec node -e "$last" ;;
  compose)
    for arg do
      if [ -f "$arg" ] && grep -q '"orbit-scheduler"' "$arg"; then
        cat "$arg"
      fi
    done ;;
esac
""")
        docker.chmod(0o755)
        stat_cmd = bindir/'stat'
        stat_cmd.write_text('#!/bin/sh\nprintf "972\n"\n')
        stat_cmd.chmod(0o755)
        envfile = self.dir/'runtime.env'
        envfile.touch()
        credentials = self.dir/'worker.env'
        credentials.write_text(f'LIBRECHAT_AGENTS_KEY={self.token}\n')
        credentials.chmod(0o600)
        env = dict(os.environ, PATH=f"{bindir}:{os.environ['PATH']}",
                   LIBRECHAT_UID=str(os.getuid()), LIBRECHAT_GID=str(os.getgid()),
                   LIBRECHAT_RELEASE_FILE=str(self.release), LIBRECHAT_ENV_FILE=str(envfile),
                   LIBRECHAT_COMPOSE_FILE='/base.yaml',
                   LIBRECHAT_SCHEDULER_COMPOSE_FILE=str(self.out/'compose.json'),
                   LIBRECHAT_SCHEDULER_ASSETS=str(root),
                   LIBRECHAT_SCHEDULER_HELPER=str(root/'bin/librechat-orbit'),
                   LIBRECHAT_CONFIG_FILE=str(self.yaml),
                   LIBRECHAT_ORBIT_OWNER_ID='a' * 24, LIBRECHAT_ORBIT_WORKER_KEY_ID='b' * 24,
                   LIBRECHAT_ORBIT_WORKER_ENV=str(credentials),
                   LIBRECHAT_ORBIT_JOBS=str(self.dir/'jobs'))

        def up():
            return subprocess.check_output(['sh', str(launcher), 'up'], env=env, text=True)

        release = json.loads(self.release.read_text())
        release['version'] = 'v0.8.12-orbit.4'
        self.release.write_text(json.dumps(release, indent=2))
        self.assertEqual(up(), '')
        env['LIBRECHAT_ORBIT_ENABLED'] = '1'
        if os.getuid() == 0:
            self.skipTest('Managed runtime must be a non-root operator.')
        before = self.yaml.read_text()
        spec = json.loads(up())['services']
        self.assertIn('weather:', self.yaml.read_text())
        self.assertIn('agent-scheduler:', self.yaml.read_text())
        self.assertNotIn(self.token, json.dumps(spec))
        self.assertEqual(spec['api']['environment']['CONFIG_PATH'], '/app/librechat.yaml')
        self.assertEqual(spec['orbit-scheduler']['volumes'][0], spec['api']['volumes'][0])
        merged = self.yaml.read_bytes()
        up()
        self.assertEqual(self.yaml.read_bytes(), merged)

        self.yaml.write_text(before)
        self.prepare()
        initial = (self.out/'compose.json').read_bytes()
        queue = self.out/'jobs'/'jobs.sqlite'
        queue.write_bytes(b'pending')
        env.pop('LIBRECHAT_ORBIT_ENABLED')
        spec = json.loads(up())['services']
        self.assertEqual(spec['orbit-scheduler']['environment']['BRUNO_AGENT_ID'], 'agent_demo_1')
        self.assertEqual((self.out/'compose.json').read_bytes(), initial)
        self.assertEqual(queue.read_bytes(), b'pending')

        self.yaml.write_text(self.yaml.read_text().replace('weather:', 'different:'))
        (self.yaml.parent / '.librechat.yaml.orbit-canonical').unlink()
        with self.assertRaises(subprocess.CalledProcessError):
            up()
        self.assertEqual((self.out/'compose.json').read_bytes(), initial)

        release['version'] = 'v0.8.12-orbit.3'
        self.release.write_text(json.dumps(release, indent=2))
        self.assertEqual(json.loads(up()), json.loads(initial))

if __name__ == '__main__': unittest.main()
