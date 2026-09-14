from pathlib import Path
path = Path(r"D:\Projects\cpgchat\web\src\pages\CallOverlay.jsx")
text = path.read_text(encoding="utf-8")

# Fix playMediaEl
text2 = text.replace(
"""async function playMediaEl(el) {
  if (!el) return;
  try {
    el.muted = el === undefined ? el.muted : el.muted;
    await el.play();
  } catch {
    /* autoplay policies — user gesture usually already happened via Accept/Call */
  }
}""",
"""async function playMediaEl(el) {
  if (!el) return;
  try {
    await el.play();
  } catch {
    /* autoplay policies — user gesture usually already happened via Accept/Call */
  }
}""")
if text2 == text:
    print("WARN: playMediaEl not replaced")
else:
    text = text2
    print("OK: playMediaEl")

# Find and replace addLocalMedia by markers
start = text.find("async function addLocalMedia(wantVideo)")
end = text.find("async function startCaller()")
if start < 0 or end < 0:
    raise SystemExit(f"markers not found start={start} end={end}")
new_fn = '''async function addLocalMedia(wantVideo) {
    try {
      const stream = await getLocalStream(wantVideo);
      const hasVideo = stream.getVideoTracks().length > 0;
      if (hasVideo) setVideoActive(true);
      setCamOff(!hasVideo);
      localStreamRef.current = stream;
      const cam = stream.getVideoTracks()[0] || null;
      cameraTrackRef.current = cam;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      const pc = await ensurePc();
      // Prefer replaceTrack on existing transceivers so m-lines stay stable
      for (const track of stream.getTracks()) {
        const target = pc.getSenders().find((s) => s.track?.kind === track.kind);
        if (target) {
          await target.replaceTrack(track);
          continue;
        }
        const idle = pc.getTransceivers().find((tr) => (
          !tr.sender.track && (tr.receiver?.track?.kind === track.kind || tr.mid == null)
        ));
        if (idle) await idle.sender.replaceTrack(track);
        else pc.addTrack(track, stream);
      }
      // Ensure every local audio track is actually being sent
      const sendingAudio = pc.getSenders().some((s) => s.track?.kind === "audio");
      if (!sendingAudio) {
        for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
      }
      return stream;
    } catch (err) {
      setError(mediaErrorMessage(err, t, wantVideo));
      throw err;
    }
  }

  '''
text = text[:start] + new_fn + text[end:]
path.write_text(text, encoding="utf-8")
print("OK: addLocalMedia replaced")
print("lines", len(text.splitlines()))
