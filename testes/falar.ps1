# Gera um WAV com a voz brasileira do Windows, para servir de microfone no teste.
param($saida)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Maria Desktop')
$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($saida, $f)
$s.Speak('Matei o chefe da floresta na quinta tentativa. Depois quero voltar para falar com o ferreiro.')
$s.Dispose()
