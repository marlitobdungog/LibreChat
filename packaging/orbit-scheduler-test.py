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
endpoints:
  agents:
    events: {enabled: true}
mcpServers:
  weather: {type: streamable-http, url: 'https://example.invalid/mcp'}
""")
        self.token = 'dummy_sched_key_0123456789'

    def prepare(self):
        args = [str(setup),'--owner','a'*24,'--agent','agent_demo_1','--uid','1001','--gid','1001',
                '--yaml',str(self.yaml),'--release',str(self.release),'--out',str(self.out),
                '--helper',str(helper),'--fragment',str(root/'librechat.agent-scheduler.yaml'),'--port','3090']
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

    def test_launcher_scopes_restart_and_no_overlay_before_opt_in(self):
        bindir = self.dir/'bin'
        bindir.mkdir()
        docker = bindir/'docker'
        docker.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n')
        docker.chmod(0o755)
        stat = bindir/'stat'
        stat.write_text('#!/bin/sh\nprintf "972\\n"\n')
        stat.chmod(0o755)
        envfile = self.dir/'runtime.env'
        envfile.touch()
        env = dict(os.environ, PATH=f"{bindir}:{os.environ['PATH']}",
            LIBRECHAT_RELEASE_FILE=str(self.release), LIBRECHAT_ENV_FILE=str(envfile),
            LIBRECHAT_COMPOSE_FILE='/base.yaml', LIBRECHAT_SCHEDULER_COMPOSE_FILE=str(self.out/'compose.json'))
        before = subprocess.check_output(['sh',str(launcher),'up','api'],env=env,text=True)
        self.assertNotIn('compose.json',before)
        self.prepare()
        after = subprocess.check_output(['sh',str(launcher),'scheduler','up'],env=env,text=True).splitlines()
        self.assertEqual(after[-7:],['up','-d','--no-deps','--pull','never','api','orbit-scheduler'])
        self.assertIn(str(self.out/'compose.json'),after)
        ident = bindir/'id'
        ident.write_text('#!/bin/sh\nprintf "1001\\n"\n')
        ident.chmod(0o755)
        sudo = bindir/'sudo'
        sudo.write_text('#!/bin/sh\nprintf "setup called\\n"\n')
        sudo.chmod(0o755)
        setup_run = subprocess.check_output(['sh',str(launcher),'scheduler','install',
            '--owner','a'*24,'--agent','agent_demo_1','--port','3090'],env=env,text=True).splitlines()
        self.assertEqual(setup_run[0],'setup called')
        self.assertEqual(setup_run[-7:],['up','-d','--no-deps','--pull','never','api','orbit-scheduler'])
        sudo.write_text('#!/bin/sh\nexit 9\n')
        failed = subprocess.run(['sh',str(launcher),'scheduler','install'],env=env,capture_output=True)
        self.assertEqual(failed.returncode,9)
        self.assertEqual(failed.stdout,b'')

if __name__ == '__main__': unittest.main()
