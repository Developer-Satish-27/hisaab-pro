import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const VIDEO_DIR = path.join(ROOT, 'tools', 'video');
const OUT_DIR = path.join(VIDEO_DIR, 'out');
const MEDIA_DIR = path.join(ROOT, 'public', 'media');
const SCRIPT_PATH = path.join(VIDEO_DIR, 'script.hi.json');

const VOICE = process.env.HISAAB_TTS_VOICE || 'hi-IN-SwaraNeural';

function hasBinary(cmd, args = ['--version']) {
  const res = spawnSync(cmd, args, { stdio: 'ignore', shell: false });
  return res.status === 0;
}

function formatVttTime(totalSec) {
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(Math.floor(totalSec % 60)).padStart(2, '0');
  return `${h}:${m}:${s}.000`;
}

function writeVttFromScript(script) {
  const lines = ['WEBVTT', ''];
  for (const scene of script.scenes) {
    for (const sub of scene.subtitles) {
      const start = scene.startSec + sub.offsetSec;
      const end = scene.startSec + sub.endSec;
      lines.push(`${formatVttTime(start)} --> ${formatVttTime(end)}`);
      lines.push(sub.text);
      lines.push('');
    }
  }
  const content = lines.join('\n');
  fs.writeFileSync(path.join(VIDEO_DIR, 'subtitles.hi.vtt'), content, 'utf8');
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.writeFileSync(path.join(MEDIA_DIR, 'hisaabpro-aasaan-guide-hi.vtt'), content, 'utf8');
  console.log('Generated synchronized subtitles.hi.vtt');
}

function main() {
  const script = JSON.parse(fs.readFileSync(SCRIPT_PATH, 'utf8'));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  writeVttFromScript(script);

  const hasEdgeTts = hasBinary('edge-tts', ['--help']);
  const hasFfmpeg = hasBinary('ffmpeg', ['-version']);

  if (!hasEdgeTts || !hasFfmpeg) {
    console.warn('Video audio/mux prerequisites missing:');
    if (!hasEdgeTts) console.warn(' - edge-tts not found (install Python + pip install edge-tts)');
    if (!hasFfmpeg) console.warn(' - ffmpeg not found (install ffmpeg in PATH)');
    console.warn(
      'Screen recording (.webm), poster PNG, screenshots, script.hi.json & subtitles.hi.vtt are ready.'
    );
    process.exit(0);
  }

  // Generate per-scene MP3s via edge-tts
  const sceneAudioFiles = [];
  for (const scene of script.scenes) {
    const mp3Path = path.join(OUT_DIR, `${scene.id}.mp3`);
    execFileSync(
      'edge-tts',
      ['--voice', VOICE, '--text', scene.narration, '--write-media', mp3Path],
      { stdio: 'inherit' }
    );
    sceneAudioFiles.push(mp3Path);
  }

  const concatList = path.join(OUT_DIR, 'audio-concat.txt');
  fs.writeFileSync(
    concatList,
    sceneAudioFiles.map((f) => `file '${f.replaceAll('\\', '/')}'`).join('\n'),
    'utf8'
  );

  const combinedAudio = path.join(OUT_DIR, 'voice-full.mp3');
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', combinedAudio],
    { stdio: 'inherit' }
  );

  const recordingPath = path.join(OUT_DIR, 'screen-recording.webm');
  if (!fs.existsSync(recordingPath)) {
    throw new Error('Missing tools/video/out/screen-recording.webm. Run record-demo.mjs first.');
  }

  const finalMp4 = path.join(MEDIA_DIR, 'hisaabpro-aasaan-guide-hi.mp4');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      recordingPath,
      '-i',
      combinedAudio,
      '-vf',
      'scale=-2:720,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#0f172a',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '28',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      finalMp4,
    ],
    { stdio: 'inherit' }
  );

  const sizeMb = fs.statSync(finalMp4).size / (1024 * 1024);
  console.log(`Built ${finalMp4} (${sizeMb.toFixed(2)} MB)`);
  if (sizeMb > 25) {
    console.warn('Warning: MP4 exceeds 25 MB budget; increase -crf to 30 or lower bitrate.');
  }
}

main();
