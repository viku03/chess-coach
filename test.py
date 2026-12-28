#!/usr/bin/env python3
"""Run every test:  .venv/bin/python test.py   (the app's tests need Node)"""
import glob, os, shutil, subprocess, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
rc = subprocess.call([sys.executable, "-m", "unittest", "discover", "-s", "tests"])
if shutil.which("node"): rc |= subprocess.call(["node", "--test", *sorted(glob.glob("tests/*.test.mjs"))])
else: print("SKIPPED: app tests (Node not installed)"); rc = 1
sys.exit(rc)
