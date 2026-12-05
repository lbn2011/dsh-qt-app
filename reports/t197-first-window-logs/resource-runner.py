import os
import pathlib
import subprocess
import sys

ROOT = '/data/EAC-Desktop/.worktrees/dsh-qt-app/t132-repair'
if sys.argv[1] == '--inside':
    rel = pathlib.Path('/proc/self/cgroup').read_text().strip().split('::', 1)[1].lstrip('/')
    cg = pathlib.Path('/sys/fs/cgroup') / rel
    expected = {'cpu.max': '50000 100000', 'memory.max': '402653184', 'memory.swap.max': '0', 'pids.max': '64'}
    print('cgroup=' + str(cg), flush=True)
    for key, value in expected.items():
        actual = (cg / key).read_text().strip()
        print(key + '=' + actual, flush=True)
        assert actual == value, (key, actual, value)
    result = subprocess.run(['systemctl', 'show', pathlib.Path(rel).name, '-p', 'RuntimeMaxUSec', '--value'], text=True, capture_output=True, check=True)
    print('RuntimeMaxUSec=' + result.stdout.strip(), flush=True)
    assert result.stdout.strip() == '1min 30s'
    print('resource-limits-verified', flush=True)
    os.chdir(ROOT)
    os.execvp(sys.argv[2], sys.argv[2:])
else:
    label = sys.argv[1]
    command = ['systemd-run', '--unit=t197-' + label, '--wait', '--pipe', '--collect', '-p', 'CPUQuota=50%', '-p', 'MemoryMax=384M', '-p', 'MemorySwapMax=0', '-p', 'TasksMax=64', '-p', 'RuntimeMaxSec=90', '-p', 'WorkingDirectory=' + ROOT, '/usr/bin/python3', __file__, '--inside', *sys.argv[2:]]
    result = subprocess.run(command, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    text = 'COMMAND: ' + repr(command) + '\n' + result.stdout + '\n[exit code: ' + str(result.returncode) + ']\n'
    out = pathlib.Path(ROOT) / 'reports/t197-first-window-logs'
    out.mkdir(parents=True, exist_ok=True)
    (out / (label + '.log')).write_text(text)
    print(text, end='')
    sys.exit(result.returncode)
