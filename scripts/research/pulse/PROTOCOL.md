# Camera pulse: how to test it on people

Written 29 December 2026, before anyone was measured.

**You need** a finger pulse meter, a laptop with the page `/pulse` open, and 10 or more adults who agree.

**Before you start**

- Ask your teacher or college whether this needs their approval.
- Tell each person: the video is not saved, only the numbers are written down, and they can stop at any time.
- Write no names. Use 1, 2, 3 and so on. This is not a health check: do not tell anyone their heart is fine or not fine.
- Try to include different skin tones.

**For each person, twice:** once in a bright room, once in ordinary room light.

1. The person sits still for 2 minutes, then puts the meter on a finger.
2. Press **Start camera**.
3. Write down the meter's number when the countdown shows 15 and again when it shows 5.
4. Write down the page's number. If it gives none, leave it empty. **Never leave a bad reading out.**

**Write it in** `data/pulse-test/readings.csv` (kept out of git):

```csv
person,skin,light,meter_15,meter_5,camera
1,4,bright,72,74,73
1,4,room,71,72,
```

`skin` is 1 (lightest) to 10 (darkest) on the [Monk Skin Tone Scale](https://skintone.google/). The two rows are examples: delete them.

**Score it once,** when everyone is measured:

    .venv-ecg/Scripts/python -I scripts/research/pulse/score.py

**True pulse:** the middle of the two meter numbers.

**Pass mark:** the average error is 5 beats a minute or less, with at least 10 people. How often no number was given is always
reported beside it, also for each skin group and each light. Ten people is a first check, not proof. The reader is not
changed after its score is seen; if it is changed later, new people are needed.
