"""MAESTRO v3 の実演の記録から、サンプル曲を切り出す。 python make_performances.py <maestro-v3.0.0> src/songs"""
import sys
import mido
ROOT, OUT = sys.argv[1:3]
LIST = dict(
    clairdelune=('2006/MIDI-Unprocessed_03_R1_2006_01-05_ORIG_MID--AUDIO_03_R1_2006_04_Track04_wav.midi', (460, 730)),  # ベルガマスク組曲の 3 曲め
    nocturne=('2011/MIDI-Unprocessed_06_R3_2011_MID--AUDIO_R3-D3_05_Track05_wav.midi', None),
    campanella=('2008/MIDI-Unprocessed_10_R1_2008_01-04_ORIG_MID--AUDIO_10_R1_2008_wav--4.midi', None),
    revolution=('2011/MIDI-Unprocessed_07_R1_2011_MID--AUDIO_R1-D3_03_Track03_wav.midi', None),
    heroique=('2011/MIDI-Unprocessed_22_R2_2011_MID--AUDIO_R2-D5_11_Track11_wav.midi', None),
    ballade=('2004/MIDI-Unprocessed_SMF_17_R1_2004_01-03_ORIG_MID--AUDIO_17_R1_2004_06_Track06_wav.midi', None),
)


def events(path):
    t, ev = 0.0, []
    for m in mido.MidiFile(path):
        t += m.time
        if m.type in ('note_on', 'note_off') or (m.type == 'control_change' and m.control == 64):
            ev.append((t, m))
    return ev


for name, (f, movement) in LIST.items():
    ev = events(f'{ROOT}/{f}')
    if movement is not None:
        a, b = movement
        ev = [(t, m) for t, m in ev if a <= t <= b and (t > a + 1 or m.type == 'control_change')]
    t0 = next(t for t, m in ev if m.type == 'note_on' and m.velocity) - .3
    end = max(t for t, m in ev if m.type != 'control_change')
    out = mido.MidiFile(type=0, ticks_per_beat=960); tr = mido.MidiTrack(); out.tracks.append(tr)
    now, ped, vels = 0, None, []
    for t, m in ev:
        tick = max(0, round((t - t0) * 1920))
        if m.type == 'control_change':
            v = 0 if m.value < 8 else m.value
            if ped is not None and abs(v - ped) < 5 and (v >= 64) == (ped >= 64) and v != 0 or v == ped or t > end + 6: continue
            ped = v; e = mido.Message('control_change', control=64, value=v)
        else:
            e = mido.Message('note_on', note=m.note, velocity=m.velocity if m.type == 'note_on' else 0)
            if e.velocity: vels.append(e.velocity)
        tr.append(e.copy(time=max(0, tick - now))); now = max(now, tick)
    out.save(f'{OUT}/{name}.mid')
    print(name, 'sec', round(end - t0), 'notes', len(vels), 'vel', min(vels), sorted(vels)[len(vels) // 2], max(vels), 'first', [m.note for t, m in ev if m.type == 'note_on' and m.velocity][:8])
