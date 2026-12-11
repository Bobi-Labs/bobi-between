# Makes an English test clip for audio mode with the built-in Windows voice (no download, no account).
# 16 kHz, 16-bit, mono WAV: what the Deepgram client is configured for.
param([string]$Out = "clip-en.wav")
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile((Join-Path $PSScriptRoot $Out), $fmt)
$lines = @(
  "Thanks for joining. Could you tell us a little about your company?",
  "How long would a project like ours usually take?",
  "And what would you need from us to get started next week?"
)
foreach ($l in $lines) { $s.Speak($l); $s.SpeakSsml("<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><break time='2500ms'/></speak>") }
$s.Dispose()
