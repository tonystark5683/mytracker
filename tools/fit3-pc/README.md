# Fit3 PC test tool

Talks to the Galaxy Fit3 from a Windows PC over Bluetooth LE, to test the protocol without an iPhone build.
Used in Cycle 1, task 0 (see `.claude/dev-cycles/cycle-01-band-link-proof.md`).

```powershell
cd tools\fit3-pc
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python fit3_pc_test.py --selftest    # offline checks
.venv\Scripts\python fit3_pc_test.py               # scan, connect, run everything
```

The band must be **paired in Windows Settings → Bluetooth** first (it refuses unpaired connections).
Logs go to `captures/` at the repo root, which git ignores because they hold personal health data.

Protocol ported from [yuriyurin/Fit3-App](https://github.com/yuriyurin/Fit3-App) (GPL-3.0-only).
