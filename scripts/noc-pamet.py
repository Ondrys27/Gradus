#!/usr/bin/env python3
"""Memory watchdog of the night run (scripts/noc.sh).

    python3 scripts/noc-pamet.py <pid of claude> <flag file>

Measures the memory footprint (`top`, compressed pages included). `ps rss`
leaves compressed pages out, so on 2027-01-01 a dev server of 13.9 GB stayed
under a 9 GB limit and the Mac ran out of memory.

Ends the run when one of its processes, all of them together, or the whole
Mac crosses a limit, and writes the reason into the flag file. Remembers every
process it has seen in the run's tree (with its start time, so a reused pid is
never touched): a dev server whose parent has died is still found. When the
run ends by itself, leftover test servers and browsers of the run are ended too.
"""
import os
import re
import signal
import subprocess
import sys
import time

MAX_PROC_GB = float(os.environ.get("MEM_MAX_PROC_GB", 10))
MAX_TREE_GB = float(os.environ.get("MEM_MAX_TREE_GB", 14))
MIN_FREE_PERCENT = float(os.environ.get("MEM_MIN_FREE", 8))
INTERVAL = float(os.environ.get("MEM_INTERVAL", 10))
LEFTOVERS = re.compile(r"next dev|next-server|next/dist|playwright|chrome-headless-shell|vitest")
UNITS = {"B": 1 / 1024**3, "K": 1 / 1024**2, "M": 1 / 1024, "G": 1.0, "T": 1024.0}


def output(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


def processes():
    """pid -> (ppid, start time, command, process group)"""
    found = {}
    for line in output("ps", "-axo", "pid=,ppid=,pgid=,lstart=,command=").splitlines():
        parts = line.split(None, 8)
        if len(parts) == 9:
            found[int(parts[0])] = (int(parts[1]), " ".join(parts[3:8]), parts[8], int(parts[2]))
    return found


def footprints():
    """pid -> GB"""
    sizes = {}
    for line in output("top", "-l", "1", "-stats", "pid,mem").splitlines():
        match = re.match(r"\s*(\d+)\*?\s+([\d.]+)([BKMGT])", line)
        if match:
            sizes[int(match[1])] = float(match[2]) * UNITS[match[3]]
    return sizes


def free_percent():
    try:
        return float(output("sysctl", "-n", "kern.memorystatus_level"))
    except ValueError:
        return 100.0


def update(known, table, root):
    """Forgets ended processes, adds new descendants of the run and of everything known."""
    for pid in [p for p, start in known.items() if p not in table or table[p][1] != start]:
        del known[pid]
    children = {}
    for pid, (ppid, _, _, group) in table.items():
        children.setdefault(ppid, []).append(pid)
        # A process whose parent died at once still carries the group of the shell that led it.
        if group != pid:
            children.setdefault(group, []).append(pid)
    queue, visited = [root, *known], set()
    while queue:
        pid = queue.pop()
        if pid in visited:
            continue
        visited.add(pid)
        for child in children.get(pid, []):
            known[child] = table[child][1]
            queue.append(child)


def end(pids, known, root):
    for sig, pause in ((signal.SIGTERM, 8), (signal.SIGKILL, 0)):
        table = processes()
        for pid in pids:
            if pid == root or (pid in table and table[pid][1] == known.get(pid)):
                try:
                    os.kill(pid, sig)
                except OSError:
                    pass
        time.sleep(pause)


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def main():
    root, flag = int(sys.argv[1]), sys.argv[2]
    known = {}
    while alive(root):
        table = processes()
        update(known, table, root)
        sizes = footprints()
        mine = {pid: sizes.get(pid, 0.0) for pid in known}
        if mine:
            top = max(mine, key=mine.get)
            total, free = sum(mine.values()), free_percent()
            if mine[top] > MAX_PROC_GB or total > MAX_TREE_GB or free < MIN_FREE_PERCENT:
                with open(flag, "w", encoding="utf-8") as out:
                    out.write(
                        f"{time.strftime('%F %T')} volná paměť {free:.0f} %, běh celkem {total:.1f} GB, "
                        f"největší proces {mine[top]:.1f} GB: {table[top][2][:160]}\n"
                    )
                end([root, *known], known, root)
                return
        waited = 0.0
        while waited < INTERVAL and alive(root):
            time.sleep(1)
            waited += 1
    table = processes()
    update(known, table, root)
    left = [pid for pid in known if LEFTOVERS.search(table[pid][2])]
    if left:
        end(left, known, -1)


if __name__ == "__main__":
    main()
