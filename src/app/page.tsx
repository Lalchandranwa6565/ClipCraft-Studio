"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BadgeCheck,
  Check,
  ChevronDown,
  Clapperboard,
  CloudUpload,
  Command,
  Download,
  Film,
  Headphones,
  History,
  Image as ImageIcon,
  Layers3,
  Lightbulb,
  LoaderCircle,
  LockKeyhole,
  Maximize2,
  Menu,
  Mic2,
  Minus,
  Music2,
  MonitorPlay,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Settings2,
  Sparkles,
  Smartphone,
  Smile,
  SlidersHorizontal,
  Sparkle,
  Type,
  Trash2,
  Undo2,
  Upload,
  WandSparkles,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import Image from "next/image";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountMenu, AuthDialog } from "./components/account-menu";
import { SectionErrorBoundary } from "./components/section-error-boundary";
import { SiteFooter } from "./components/site-footer";
import { deleteCloudProject, getCloudVideoBlob, listCloudProjects, restoreCloudProject, saveCloudProject, type CloudProject } from "./lib/cloud-project-store";
import { getAuthToken, useAuth } from "./lib/auth-context";
import {
  deleteProject,
  getProject,
  getProjects,
  saveProject,
  type ProjectRecord,
} from "./lib/project-store";

type Template = {
  name: string;
  category: string;
  description: string;
  color: string;
  icon: typeof Smartphone;
  duration: string;
};

type MediaItem = {
  name: string;
  url: string;
  kind: "image" | "video";
};

type Script = {
  hook: string;
  body: string;
  cta: string;
};

const templates: Template[] = [
  {
    name: "Apple-style 3D reveal",
    category: "Product launch",
    description: "A cinematic first impression.",
    color: "#b9a2ff",
    icon: Smartphone,
    duration: "20 sec",
  },
  {
    name: "Fast-paced SaaS launch",
    category: "High energy",
    description: "Big features, zero fluff.",
    color: "#8ce8bf",
    icon: Zap,
    duration: "15 sec",
  },
  {
    name: "Social proof & review",
    category: "Customer stories",
    description: "Let your happy users sell.",
    color: "#ffb38b",
    icon: Smile,
    duration: "30 sec",
  },
  {
    name: "Before / after solver",
    category: "Problem → solution",
    description: "Show the glow-up in seconds.",
    color: "#8acbff",
    icon: Layers3,
    duration: "20 sec",
  },
  {
    name: "Minimal feature showcase",
    category: "Clean & considered",
    description: "Less noise. More product.",
    color: "#ffc780",
    icon: SlidersHorizontal,
    duration: "30 sec",
  },
  {
    name: "Bold kinetic typography",
    category: "Type-led",
    description: "Make every word land.",
    color: "#ff8eac",
    icon: Type,
    duration: "15 sec",
  },
];

const durations = [15, 20, 30, 40] as const;
const ratios = [
  { value: "9:16", label: "Reels & Shorts", width: 9, height: 16 },
  { value: "16:9", label: "YouTube & X", width: 16, height: 9 },
  { value: "1:1", label: "Instagram feed", width: 1, height: 1 },
] as const;
const fonts = ["Geist", "Inter", "DM Sans", "Space Grotesk", "Manrope"];
const modes = [
  { id: "device", name: "App showcase", icon: Smartphone },
  { id: "slideshow", name: "Image & text", icon: Layers3 },
  { id: "avatar", name: "AI avatar", icon: Mic2 },
] as const;

type Mode = (typeof modes)[number]["id"];
type VoiceStyle = "energetic" | "friendly" | "professional";
type VoiceProvider = "google" | "elevenlabs";
type AvatarProvider = "heygen" | "tavus";
type AvatarOption = {
  id: string;
  name: string;
  imageUrl: string;
  voiceId: string;
  type: string;
};
type AvatarJob = {
  provider: AvatarProvider;
  videoId: string;
  status: "queued" | "processing" | "completed" | "failed";
  error?: string;
};
type MusicTrack = {
  id: string;
  name: string;
  category: string;
  bpm: number;
  waveform: OscillatorType;
  notes: number[];
};

const musicTracks: MusicTrack[] = [
  { id: "upbeat-tech", name: "Upbeat Tech", category: "Bright & modern", bpm: 112, waveform: "triangle", notes: [440, 554, 659, 554, 494, 587, 740, 587] },
  { id: "corporate-minimal", name: "Corporate Minimal", category: "Calm & focused", bpm: 78, waveform: "sine", notes: [261.6, 329.6, 392, 329.6, 220, 293.7, 349.2, 293.7] },
  { id: "energetic-pop", name: "Energetic Pop", category: "Playful & punchy", bpm: 124, waveform: "square", notes: [523.3, 659.3, 784, 659.3, 587.3, 740, 880, 740] },
  { id: "cinematic", name: "Cinematic", category: "Big & inspiring", bpm: 72, waveform: "sine", notes: [196, 246.9, 293.7, 369.9, 220, 277.2, 329.6, 415.3] },
  { id: "lofi", name: "Lo-Fi", category: "Warm & laid-back", bpm: 84, waveform: "triangle", notes: [196, 233.1, 293.7, 261.6, 174.6, 220, 261.6, 233.1] },
];

function captionForTime(text: string, time: number, duration: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const chunks: string[] = [];
  for (let index = 0; index < words.length; index += 5) {
    chunks.push(words.slice(index, index + 5).join(" "));
  }
  const chunkIndex = Math.min(chunks.length - 1, Math.floor((Math.max(0, time) / Math.max(0.1, duration)) * chunks.length));
  return chunks[chunkIndex];
}

function startMusicLoop(context: AudioContext, gain: GainNode, track: MusicTrack) {
  const beat = 60 / track.bpm;
  let nextTime = context.currentTime + 0.05;
  let step = 0;
  const schedule = () => {
    while (nextTime < context.currentTime + 0.4) {
      const start = nextTime;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = track.waveform;
      oscillator.frequency.setValueAtTime(track.notes[step % track.notes.length], start);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.linearRampToValueAtTime(0.035, start + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + beat * 0.78);
      oscillator.connect(envelope);
      envelope.connect(gain);
      oscillator.start(start);
      oscillator.stop(start + beat * 0.8);
      nextTime += beat / 2;
      step += 1;
    }
  };
  schedule();
  return window.setInterval(schedule, 120);
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function drawCover(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  context.drawImage(
    source,
    (sourceWidth - cropWidth) / 2,
    (sourceHeight - cropHeight) / 2,
    cropWidth,
    cropHeight,
    0,
    0,
    width,
    height,
  );
}

function drawVideoFrame({
  context,
  width,
  height,
  progress,
  mode,
  headline,
  body,
  captionEnabled,
  primary,
  accent,
  cta,
  captionText,
  logo,
  mediaImage,
  mediaVideo,
  font,
  watermark,
}: {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  progress: number;
  mode: Mode;
  headline: string;
  body: string;
  captionEnabled: boolean;
  primary: string;
  accent: string;
  cta: string;
  captionText: string;
  logo: HTMLImageElement | null;
  mediaImage: HTMLImageElement | null;
  mediaVideo: HTMLVideoElement | null;
  font: string;
  watermark: boolean;
}) {
  const scale = width / 720;
  const centerX = width / 2;
  context.save();
  context.scale(scale, scale);
  context.fillStyle = "#0e1020";
  context.fillRect(0, 0, 720, height / scale);

  if (mediaImage?.complete && mediaImage.naturalWidth) {
    drawCover(context, mediaImage, mediaImage.naturalWidth, mediaImage.naturalHeight, 720, height / scale);
    context.fillStyle = "rgba(10, 12, 24, .38)";
    context.fillRect(0, 0, 720, height / scale);
  } else if (mediaVideo?.readyState && mediaVideo.readyState >= 2) {
    drawCover(context, mediaVideo, mediaVideo.videoWidth, mediaVideo.videoHeight, 720, height / scale);
    context.fillStyle = "rgba(10, 12, 24, .36)";
    context.fillRect(0, 0, 720, height / scale);
  } else {
    const glow = context.createRadialGradient(centerX, 570, 10, centerX, 570, 590);
    glow.addColorStop(0, "rgba(140, 113, 255, .25)");
    glow.addColorStop(1, "rgba(21, 22, 38, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 720, height / scale);
  }

  const title = headline.trim() || "Your next big idea";
  const subtitle = body.trim() || "A little less busywork. A lot more room to grow.";
  const float = Math.sin(progress * Math.PI * 2) * 7;

  if (mode === "device") {
    const canvasHeight = height / scale;
    const compactDevice = canvasHeight < 700;
    const deviceZoom = 1 + Math.sin(progress * Math.PI * 2) * 0.015;
    context.save();
    context.translate(
      compactDevice ? centerX + 136 : centerX + Math.sin(progress * Math.PI * 2) * 5,
      compactDevice ? canvasHeight / 2 : canvasHeight < 900 ? canvasHeight * 0.57 : 570 + float,
    );
    if (compactDevice) context.scale(0.55 * deviceZoom, 0.55 * deviceZoom);
    else if (canvasHeight < 900) context.scale(0.55 * deviceZoom, 0.55 * deviceZoom);
    else context.scale(deviceZoom, deviceZoom);
    context.rotate(Math.sin(progress * Math.PI * 2) * 0.018);
    context.shadowColor = "rgba(0, 0, 0, .56)";
    context.shadowBlur = 50;
    context.shadowOffsetY = 26;
    roundedRect(context, -173, -319, 346, 638, 52);
    context.fillStyle = "#171822";
    context.fill();
    context.shadowColor = "transparent";
    roundedRect(context, -159, -304, 318, 608, 40);
    context.fillStyle = "#fbfaf8";
    context.fill();
    roundedRect(context, -53, -294, 106, 22, 11);
    context.fillStyle = "#171822";
    context.fill();
    context.textAlign = "left";
    context.fillStyle = "#20212b";
    context.font = `700 22px "${font}", Arial, sans-serif`;
    context.fillText("monday, 9:41", -125, -244);
    context.fillStyle = primary;
    roundedRect(context, -126, -216, 252, 154, 22);
    context.fill();
    context.fillStyle = "rgba(255,255,255,.82)";
    context.font = `500 13px "${font}", Arial, sans-serif`;
    context.fillText("YOUR WEEK, AT A GLANCE", -107, -184);
    context.font = `700 29px "${font}", Arial, sans-serif`;
    context.fillText("Looking good.", -107, -145);
    context.font = `500 14px "${font}", Arial, sans-serif`;
    context.fillText("You are right on track.", -107, -119);
    context.fillStyle = "#eeedf4";
    roundedRect(context, -126, -42, 252, 89, 15);
    context.fill();
    context.fillStyle = "#777783";
    context.font = `500 12px "${font}", Arial, sans-serif`;
    context.fillText("TODAY'S PROGRESS", -106, -14);
    context.fillStyle = "#23232d";
    context.font = `700 21px "${font}", Arial, sans-serif`;
    context.fillText("4 of 5 tasks", -106, 18);
    context.fillStyle = primary;
    roundedRect(context, -106, 27, 212, 7, 4);
    context.fill();
    context.fillStyle = accent;
    roundedRect(context, -106, 27, 164 + progress * 43, 7, 4);
    context.fill();
    context.fillStyle = "#eeedf4";
    roundedRect(context, -126, 67, 252, 86, 15);
    context.fill();
    context.fillStyle = primary;
    context.beginPath();
    context.arc(-96, 110, 14, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#23232d";
    context.font = `600 13px "${font}", Arial, sans-serif`;
    context.fillText("Your next milestone", -70, 105);
    context.fillStyle = "#777783";
    context.font = `400 11px "${font}", Arial, sans-serif`;
    context.fillText("Plan the launch · 2 days", -70, 126);
    context.fillStyle = "#b7b6c1";
    roundedRect(context, -115, 184, 230, 46, 23);
    context.fill();
    context.fillStyle = "#444450";
    context.textAlign = "center";
    context.font = `600 13px "${font}", Arial, sans-serif`;
    context.fillText((cta || "Get started").slice(0, 28), 0, 212);
    context.restore();

    context.textAlign = "center";
    context.fillStyle = "#fff";
    context.font = `700 ${compactDevice ? 24 : 34}px "${font}", Arial, sans-serif`;
    context.fillText(title.slice(0, compactDevice ? 20 : 28), compactDevice ? 175 : centerX, compactDevice ? canvasHeight / 2 - 36 : canvasHeight < 900 ? canvasHeight * 0.19 : 177);
    context.fillStyle = "rgba(255,255,255,.73)";
    context.font = `400 ${compactDevice ? 12 : 16}px "${font}", Arial, sans-serif`;
    context.fillText(subtitle.slice(0, compactDevice ? 27 : 42), compactDevice ? 175 : centerX, compactDevice ? canvasHeight / 2 + 1 : canvasHeight < 900 ? canvasHeight * 0.23 : 205);
  } else if (mode === "avatar") {
    const avatarGradient = context.createLinearGradient(80, 175, 640, 965);
    avatarGradient.addColorStop(0, primary);
    avatarGradient.addColorStop(1, "#313249");
    context.fillStyle = avatarGradient;
    roundedRect(context, 92, 176, 536, 716, 44);
    context.fill();
    context.fillStyle = "rgba(255,255,255,.15)";
    context.beginPath();
    context.ellipse(centerX, 475 + float, 143, 180, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f0d7c7";
    context.beginPath();
    context.ellipse(centerX, 425 + float, 92, 113, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#49352e";
    context.beginPath();
    context.ellipse(centerX, 389 + float, 95, 78, Math.PI, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#28232b";
    context.beginPath();
    context.arc(centerX - 31, 430 + float, 5, 0, Math.PI * 2);
    context.arc(centerX + 31, 430 + float, 5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#bb7966";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(centerX, 452 + float, 18, 0.15, Math.PI - 0.15);
    context.stroke();
    context.fillStyle = "rgba(255,255,255,.76)";
    roundedRect(context, 155, 748, 410, 94, 24);
    context.fill();
    context.fillStyle = "#24232d";
    context.font = `600 21px "${font}", Arial, sans-serif`;
    context.textAlign = "center";
    context.fillText("Say hello to your new", centerX, 786);
    context.fillText("favorite little app.", centerX, 817);
  } else {
    context.textAlign = "center";
    context.fillStyle = accent;
    context.font = `700 17px "${font}", Arial, sans-serif`;
    context.fillText("A BETTER WAY TO GET THINGS DONE", centerX, 326 + float);
    context.fillStyle = "#fff";
    context.font = `700 58px "${font}", Arial, sans-serif`;
    const words = title.split(" ");
    const lineOne = words.slice(0, Math.ceil(words.length / 2)).join(" ");
    const lineTwo = words.slice(Math.ceil(words.length / 2)).join(" ");
    context.fillText(lineOne.slice(0, 24), centerX, 422 + float);
    if (lineTwo) context.fillText(lineTwo.slice(0, 24), centerX, 494 + float);
    context.fillStyle = "rgba(255,255,255,.76)";
    context.font = `400 21px "${font}", Arial, sans-serif`;
    context.fillText(subtitle.slice(0, 42), centerX, 556 + float);
    context.fillStyle = primary;
    roundedRect(context, centerX - 95, 619, 190, 56, 28);
    context.fill();
    context.fillStyle = "#fff";
    context.font = `600 17px "${font}", Arial, sans-serif`;
    context.fillText(`${cta || "Get started"}  →`, centerX, 653);
  }

  context.textAlign = "left";
  if (logo?.complete && logo.naturalWidth) {
    context.save();
    context.globalAlpha = 0.9;
    context.drawImage(logo, 30, 34, 36, 36);
    context.restore();
  } else {
    context.fillStyle = primary;
    roundedRect(context, 30, 34, 36, 36, 11);
    context.fill();
    context.fillStyle = "#fff";
    context.font = `700 17px "${font}", Arial, sans-serif`;
    context.fillText("c", 42, 58);
  }
  context.fillStyle = "#fff";
  context.font = `600 16px "${font}", Arial, sans-serif`;
  context.fillText("YOUR BRAND", 78, 58);

  if (captionEnabled) {
    const caption = captionText || (mode === "slideshow" ? subtitle : title);
    context.textAlign = "center";
    context.font = `800 24px "${font}", Arial, sans-serif`;
    const textWidth = Math.min(context.measureText(caption).width + 36, 620);
    context.fillStyle = "rgba(6, 8, 15, .84)";
    roundedRect(context, centerX - textWidth / 2, height / scale - 136, textWidth, 54, 15);
    context.fill();
    context.fillStyle = accent;
    context.fillText(caption.slice(0, 48), centerX, height / scale - 101);
  }

  if (watermark) {
    context.globalAlpha = 0.78;
    context.fillStyle = "rgba(10, 11, 16, .72)";
    roundedRect(context, 522, height / scale - 48, 168, 28, 8);
    context.fill();
    context.fillStyle = "#ffffff";
    context.font = `600 12px "${font}", Arial, sans-serif`;
    context.textAlign = "right";
    context.fillText("Made with ClipCraft", 678, height / scale - 30);
  }

  context.restore();
}

function CreditUpgradeDialog({ remaining, onClose }: { remaining: number; onClose: () => void }) {
  return <div className="auth-overlay credit-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="credit-dialog" role="dialog" aria-modal="true" aria-labelledby="credits-title">
      <button className="auth-close" onClick={onClose} aria-label="Close upgrade options"><X size={17} /></button>
      <span className="auth-mark"><Sparkles size={17} /></span><span className="section-kicker">MORE ROOM TO CREATE</span>
      <h2 id="credits-title">{remaining === 0 ? "You’ve used your free exports." : "One credit per finished video."}</h2>
      <p>Your current balance is {remaining} {remaining === 1 ? "credit" : "credits"}. Choose a monthly plan to keep exporting; credits are added after a verified payment.</p>
      <a className="upgrade-primary" href="/pricing">See plans & checkout <ArrowRight size={15} /></a>
      <button className="upgrade-secondary" onClick={onClose}>Maybe later</button>
      <small>Failed browser renders return the reserved credit. Third-party AI generation may be billed separately.</small>
    </section>
  </div>;
}

export default function Home() {
  return (
    <SectionErrorBoundary source="video-studio">
      <HomeContent />
    </SectionErrorBoundary>
  );
}

function HomeContent() {
  const { user, credits, plan, isAdmin, maintenanceMode, avatarVideosRemaining, refreshAccount } = useAuth();
  const [view, setView] = useState<"home" | "studio" | "videos">("home");
  const [authOpen, setAuthOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [projectName, setProjectName] = useState("Untitled project");
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [cloudProjects, setCloudProjects] = useState<CloudProject[]>([]);
  const [cloudProjectError, setCloudProjectError] = useState("");
  const [projectVideoUrls, setProjectVideoUrls] = useState<Record<string, string>>({});
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryError, setGalleryError] = useState("");
  const [projectSaveMessage, setProjectSaveMessage] = useState("");
  const [galleryReturnsToStudio, setGalleryReturnsToStudio] = useState(false);
  const [mode, setMode] = useState<Mode>("device");
  const [activeTemplate, setActiveTemplate] = useState(0);
  const [selectedTool, setSelectedTool] = useState("Templates");
  const [duration, setDuration] = useState<number>(20);
  const [timelineZoom, setTimelineZoom] = useState(100);
  const [ratio, setRatio] = useState<(typeof ratios)[number]["value"]>("9:16");
  const [primary, setPrimary] = useState("#a78bfa");
  const [accent, setAccent] = useState("#b5f27c");
  const [font, setFont] = useState("Geist");
  const [captions, setCaptions] = useState(true);
  const [headline, setHeadline] = useState("Work smarter, not harder.");
  const [body, setBody] = useState("The little app that gives your big ideas room to grow.");
  const [cta, setCta] = useState("Get started");
  const [idea, setIdea] = useState("");
  const [script, setScript] = useState<Script | null>(null);
  const [scriptError, setScriptError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [mediaError, setMediaError] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [avatarExporting, setAvatarExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>("google");
  const [googleTtsKey, setGoogleTtsKey] = useState("");
  const [elevenLabsKey, setElevenLabsKey] = useState("");
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>("friendly");
  const [voiceScript, setVoiceScript] = useState("Work smarter, not harder. The little app that gives your big ideas room to grow. Get started today.");
  const [voiceoverUrl, setVoiceoverUrl] = useState("");
  const [voiceoverBlob, setVoiceoverBlob] = useState<Blob | null>(null);
  const [voiceoverDuration, setVoiceoverDuration] = useState(0);
  const [voiceoverLoading, setVoiceoverLoading] = useState(false);
  const [voiceoverError, setVoiceoverError] = useState("");
  const [musicTrackId, setMusicTrackId] = useState("upbeat-tech");
  const [musicVolume, setMusicVolume] = useState(0.2);
  const [audioDucking, setAudioDucking] = useState(true);
  const [avatarProvider, setAvatarProvider] = useState<AvatarProvider>("heygen");
  const [heygenKey, setHeygenKey] = useState("");
  const [tavusKey, setTavusKey] = useState("");
  const [avatars, setAvatars] = useState<AvatarOption[]>([]);
  const [selectedAvatarId, setSelectedAvatarId] = useState("");
  const [avatarScript, setAvatarScript] = useState("I used to spend my whole Sunday planning the week. Then I found this little app. Now I get my time back, stay on top of everything, and actually enjoy my weekends. Try it for yourself.");
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [avatarSubmitting, setAvatarSubmitting] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [avatarGeneration, setAvatarGeneration] = useState<AvatarJob | null>(null);
  const [avatarVideoUrl, setAvatarVideoUrl] = useState("");
  const [mobilePanel, setMobilePanel] = useState<"left" | "right" | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaVideoRef = useRef<HTMLVideoElement>(null);
  const mediaImageRef = useRef<HTMLImageElement | null>(null);
  const logoImageRef = useRef<HTMLImageElement | null>(null);
  const playheadRef = useRef(0);
  const playStartRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mediaUrlsRef = useRef<string[]>([]);
  const logoUrlRef = useRef("");
  const voiceoverUrlRef = useRef("");
  const avatarVideoUrlRef = useRef("");
  const projectVideoUrlsRef = useRef<Record<string, string>>({});
  const projectIdRef = useRef("");
  const projectCreatedAtRef = useRef("");
  const saveVideoToHistoryRef = useRef<(video: Blob, modeOverride?: Mode) => Promise<void>>(async () => {});
  const avatarDownloadIdRef = useRef("");
  const audioContextRef = useRef<AudioContext | null>(null);
  const voiceGainRef = useRef<GainNode | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const voiceAnalyserRef = useRef<AnalyserNode | null>(null);
  const mixDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const musicTimerRef = useRef<number | null>(null);

  const selectedMedia = media[0] ?? null;
  const selectedAvatar = avatars.find((avatar) => avatar.id === selectedAvatarId);
  const selectedMusic = musicTracks.find((track) => track.id === musicTrackId);

  const getAudioContext = useCallback(() => {
    if (audioContextRef.current) return audioContextRef.current;
    if (!window.AudioContext || !audioRef.current) {
      throw new Error("Web Audio is not available in this browser.");
    }

    const context = new window.AudioContext();
    const source = context.createMediaElementSource(audioRef.current);
    const analyser = context.createAnalyser();
    const voiceGain = context.createGain();
    const musicGain = context.createGain();
    const destination = context.createMediaStreamDestination();
    analyser.fftSize = 1024;
    source.connect(analyser);
    analyser.connect(voiceGain);
    voiceGain.connect(context.destination);
    voiceGain.connect(destination);
    musicGain.connect(context.destination);
    musicGain.connect(destination);
    musicGain.gain.value = 0;
    audioContextRef.current = context;
    voiceGainRef.current = voiceGain;
    voiceAnalyserRef.current = analyser;
    musicGainRef.current = musicGain;
    mixDestinationRef.current = destination;
    return context;
  }, []);

  const startMusic = useCallback((track: MusicTrack) => {
    const context = getAudioContext();
    const gain = musicGainRef.current;
    if (!gain) return;
    if (musicTimerRef.current !== null) window.clearInterval(musicTimerRef.current);
    gain.gain.setTargetAtTime(musicVolume, context.currentTime, 0.1);
    musicTimerRef.current = startMusicLoop(context, gain, track);
  }, [getAudioContext, musicVolume]);

  const stopMusic = useCallback(() => {
    const context = audioContextRef.current;
    const gain = musicGainRef.current;
    if (musicTimerRef.current !== null) {
      window.clearInterval(musicTimerRef.current);
      musicTimerRef.current = null;
    }
    if (context && gain) gain.gain.setTargetAtTime(0, context.currentTime, 0.08);
  }, []);

  useEffect(() => {
    mediaUrlsRef.current = media.map((item) => item.url);
  }, [media]);

  useEffect(() => {
    voiceoverUrlRef.current = voiceoverUrl;
  }, [voiceoverUrl]);

  useEffect(() => {
    avatarVideoUrlRef.current = avatarVideoUrl;
  }, [avatarVideoUrl]);

  useEffect(
    () => () => {
      mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
      if (voiceoverUrlRef.current) URL.revokeObjectURL(voiceoverUrlRef.current);
      if (avatarVideoUrlRef.current) URL.revokeObjectURL(avatarVideoUrlRef.current);
      Object.values(projectVideoUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
      if (musicTimerRef.current !== null) window.clearInterval(musicTimerRef.current);
      void audioContextRef.current?.close();
    },
    [],
  );

  useEffect(() => {
    if (!downloadUrl) return;
    return () => URL.revokeObjectURL(downloadUrl);
  }, [downloadUrl]);

  useEffect(() => {
    if (!selectedMedia || selectedMedia.kind !== "image") {
      mediaImageRef.current = null;
      return;
    }
    const image = new window.Image();
    image.src = selectedMedia.url;
    image.onload = () => {
      mediaImageRef.current = image;
    };
  }, [selectedMedia]);

  useEffect(() => {
    if (!logoUrl) {
      logoImageRef.current = null;
      return;
    }
    const image = new window.Image();
    image.src = logoUrl;
    image.onload = () => {
      logoImageRef.current = image;
    };
  }, [logoUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dimensions = ratios.find((item) => item.value === ratio) ?? ratios[0];
    canvas.width = dimensions.width * 120;
    canvas.height = dimensions.height * 120;
  }, [ratio]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let frame = 0;
    let lastProgressUpdate = 0;
    const render = (now: number) => {
      if (playing) {
        const nextProgress = Math.min(
          1,
          (Date.now() - playStartRef.current) / (duration * 1000),
        );
        playheadRef.current = nextProgress;
        if (nextProgress >= 1) {
          playheadRef.current = 1;
          setPlayhead(1);
          setPlaying(false);
          audioRef.current?.pause();
        }
        if (now - lastProgressUpdate > 80) {
          setPlayhead(nextProgress);
          lastProgressUpdate = now;
        }
      } else {
        playheadRef.current = playhead;
      }

      const progress = playheadRef.current;
      const voiceTime = progress * duration;
      const captionText =
        voiceoverUrl && voiceoverDuration && voiceTime <= voiceoverDuration
          ? captionForTime(voiceScript, voiceTime, voiceoverDuration)
          : "";
      drawVideoFrame({
        context,
        width: canvas.width,
        height: canvas.height,
        progress,
        mode,
        headline,
        body,
        captionEnabled: captions,
        primary,
        accent,
        cta,
        captionText,
        logo: logoImageRef.current,
        mediaImage: mediaImageRef.current,
        mediaVideo: mediaVideoRef.current,
        font,
        watermark: !isAdmin && plan === "free",
      });
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [accent, body, captions, cta, duration, font, headline, isAdmin, mode, plan, playhead, playing, primary, ratio, voiceScript, voiceoverDuration, voiceoverUrl]);

  useEffect(() => {
    if (!playing && !isExporting) return;
    const track = musicTracks.find((item) => item.id === musicTrackId);
    if (!track) return;
    try {
      const context = getAudioContext();
      void context.resume().catch(() => setVoiceoverError("Your browser could not start audio playback."));
      startMusic(track);
    } catch {
      window.setTimeout(() => setVoiceoverError("Web Audio is not available in this browser."));
    }
    return stopMusic;
  }, [getAudioContext, isExporting, musicTrackId, musicVolume, playing, startMusic, stopMusic]);

  useEffect(() => {
    if ((!playing && !isExporting) || !voiceoverUrl || !audioDucking) return;
    const timer = window.setInterval(() => {
      const analyser = voiceAnalyserRef.current;
      const context = audioContextRef.current;
      const gain = musicGainRef.current;
      if (!analyser || !context || !gain) return;
      const samples = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(samples);
      let total = 0;
      for (const sample of samples) {
        const amplitude = (sample - 128) / 128;
        total += amplitude * amplitude;
      }
      const rms = Math.sqrt(total / samples.length);
      const isSpeaking = !!audioRef.current && !audioRef.current.paused && rms > 0.025;
      const volume = musicVolume * (isSpeaking ? 0.28 : 1);
      gain.gain.setTargetAtTime(volume, context.currentTime, 0.12);
    }, 60);
    return () => window.clearInterval(timer);
  }, [audioDucking, isExporting, musicVolume, playing, voiceoverUrl]);

  useEffect(() => {
    const video = mediaVideoRef.current;
    if (!video) return;
    if (selectedMedia?.kind === "video") {
      video.src = selectedMedia.url;
      video.play().catch(() => undefined);
    } else {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  }, [selectedMedia]);

  const beginStudio = useCallback((templateIndex?: number) => {
    projectIdRef.current = crypto.randomUUID();
    projectCreatedAtRef.current = new Date().toISOString();
    setProjectName("Untitled project");
    if (typeof templateIndex === "number") {
      setActiveTemplate(templateIndex);
      setMode(templateIndex >= 2 ? "slideshow" : "device");
      setDuration(Number(templates[templateIndex].duration.split(" ")[0]));
    }
    setView("studio");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  function addMediaFiles(files: File[]) {
    const tooLarge = files.filter((file) => file.size > 100 * 1024 * 1024);
    const supported = files.filter(
      (file) =>
        file.size <= 100 * 1024 * 1024 &&
        (file.type.startsWith("image/") || file.type.startsWith("video/")),
    );
    if (tooLarge.length) setMediaError("Each file must be smaller than 100 MB.");
    else if (supported.length !== files.length) setMediaError("Choose image or video files to add to your project.");
    else setMediaError("");
    const nextMedia = supported
      .map((file) => ({
        name: file.name,
        url: URL.createObjectURL(file),
        kind: file.type.startsWith("video/") ? ("video" as const) : ("image" as const),
      }));
    setMedia((current) => [...current, ...nextMedia]);
  }

  function handleMediaUpload(event: ChangeEvent<HTMLInputElement>) {
    addMediaFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function handleMediaDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    addMediaFiles(Array.from(event.dataTransfer.files));
  }

  function handleLogoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return;
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    const nextLogoUrl = URL.createObjectURL(file);
    logoUrlRef.current = nextLogoUrl;
    setLogoUrl(nextLogoUrl);
    event.target.value = "";
  }

  function applyTemplate(index: number) {
    const item = templates[index];
    setActiveTemplate(index);
    setDuration(Number(item.duration.split(" ")[0]));
    setMode(index >= 2 ? "slideshow" : "device");
    setHeadline(
      index === 2
        ? "People are saying good things."
        : index === 3
          ? "From overwhelmed to on top of it."
          : index === 5
            ? "Less busy. More brilliant."
            : "Work smarter, not harder.",
    );
    setBody(
      index === 2
        ? "See why 4,000+ people made the switch."
        : "The little app that gives your big ideas room to grow.",
    );
  }

  async function generateScript(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setScriptError("");
    setScript(null);
    if (!user) {
      setAuthOpen(true);
      setScriptError("Sign in to generate an AI script.");
      return;
    }
    if (idea.trim().length < 8) {
      setScriptError("Add a little more detail about your app so the script feels specific.");
      return;
    }
    setGenerating(true);
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ idea: idea.trim(), duration, mode }),
      });
      const result = (await response.json()) as Script & { error?: string };
      if (!response.ok) throw new Error(result.error || "Script generation failed.");
      setScript(result);
      setHeadline(result.hook);
      setBody(result.body);
      setCta(result.cta);
      const narration = `${result.hook} ${result.body} ${result.cta}`;
      setVoiceScript(narration);
      setAvatarScript(narration);
    } catch (error) {
      setScriptError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setGenerating(false);
    }
  }

  async function openGallery(returnToStudio = false) {
    setGalleryReturnsToStudio(returnToStudio);
    setGalleryError("");
    setCloudProjectError("");
    setGalleryLoading(true);
    setView("videos");
    try {
      const savedProjects = await getProjects();
      const localUrls = Object.fromEntries(
        savedProjects.map((project) => [project.id, URL.createObjectURL(project.videoBlob)]),
      );
      let remoteProjects: CloudProject[] = [];
      let remoteUrls: Record<string, string> = {};
      if (user) {
        try {
          remoteProjects = await listCloudProjects(user.uid);
          const localIds = new Set(savedProjects.map((project) => project.id));
          remoteUrls = Object.fromEntries(await Promise.all(
            remoteProjects.filter((project) => !localIds.has(project.id)).map(async (project) => {
              const blob = await getCloudVideoBlob(project.videoPath);
              return [project.id, URL.createObjectURL(blob)] as const;
            }),
          ));
        } catch (error) {
          setCloudProjectError(error instanceof Error ? error.message : "Cloud project history is unavailable.");
        }
      }
      const urls = { ...localUrls, ...remoteUrls };
      Object.values(projectVideoUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
      projectVideoUrlsRef.current = urls;
      setProjectVideoUrls(urls);
      setProjects(savedProjects);
      setCloudProjects(remoteProjects);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : "Could not load your saved videos.");
    } finally {
      setGalleryLoading(false);
    }
  }

  async function saveVideoToHistory(videoBlob: Blob, modeOverride?: Mode) {
    setProjectSaveMessage("Saving to My Videos…");
    try {
      if (!projectIdRef.current) {
        projectIdRef.current = crypto.randomUUID();
        projectCreatedAtRef.current = new Date().toISOString();
      }
      const savedMedia = await Promise.all(
        media.map(async (item) => ({
          name: item.name,
          kind: item.kind,
          blob: await fetch(item.url).then((response) => response.blob()),
        })),
      );
      const logoBlob = logoUrl ? await fetch(logoUrl).then((response) => response.blob()) : undefined;
      const recordMode = modeOverride ?? mode;
      const record: ProjectRecord = {
        id: projectIdRef.current,
        name: projectName.trim() || "Untitled project",
        createdAt: projectCreatedAtRef.current,
        updatedAt: new Date().toISOString(),
        duration,
        ratio,
        mode: recordMode,
        activeTemplate,
        primary,
        accent,
        font,
        captions,
        headline,
        body,
        cta,
        voiceScript,
        voiceStyle,
        voiceProvider,
        voiceoverBlob: voiceoverBlob ?? undefined,
        voiceoverDuration,
        musicTrack: musicTrackId,
        musicVolume,
        audioDucking,
        avatarProvider: recordMode === "avatar" ? avatarProvider : undefined,
        avatarId: recordMode === "avatar" ? selectedAvatarId : undefined,
        avatarScript: recordMode === "avatar" ? avatarScript : undefined,
        media: savedMedia,
        logoBlob,
        videoBlob,
        videoMime: videoBlob.type || "video/webm",
      };
      await saveProject(record);
      setProjects((current) => [record, ...current.filter((project) => project.id !== record.id)]);
      const previousVideoUrl = projectVideoUrlsRef.current[record.id];
      if (previousVideoUrl) URL.revokeObjectURL(previousVideoUrl);
      const videoUrl = URL.createObjectURL(videoBlob);
      projectVideoUrlsRef.current = { ...projectVideoUrlsRef.current, [record.id]: videoUrl };
      setProjectVideoUrls(projectVideoUrlsRef.current);
      if (user) {
        try {
          const cloudRecord = await saveCloudProject(user.uid, record);
          setCloudProjects((current) => [cloudRecord, ...current.filter((project) => project.id !== cloudRecord.id)]);
          setProjectSaveMessage("Saved and synced to your account.");
        } catch (error) {
          setProjectSaveMessage(error instanceof Error ? `Saved on this device; cloud sync failed: ${error.message}` : "Saved on this device; cloud sync failed.");
        }
      } else {
        setProjectSaveMessage("Saved to My Videos on this device. Sign in to sync.");
      }
    } catch (error) {
      setProjectSaveMessage(
        error instanceof Error ? `${error.message} Download the video to keep a copy.` : "Could not save this project locally.",
      );
    }
  }

  useEffect(() => {
    saveVideoToHistoryRef.current = saveVideoToHistory;
  });

  async function loadProjectIntoEditor(id: string) {
    setGalleryError("");
    try {
      let project = await getProject(id);
      if (!project && user) {
        project = await restoreCloudProject(user.uid, id);
        await saveProject(project);
      }
      if (!project) throw new Error("This saved project could not be found.");
      mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      mediaUrlsRef.current = [];
      if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
      if (voiceoverUrlRef.current) URL.revokeObjectURL(voiceoverUrlRef.current);
      const restoredMedia = project.media.map((item) => ({
        name: item.name,
        kind: item.kind,
        url: URL.createObjectURL(item.blob),
      }));
      const restoredLogo = project.logoBlob ? URL.createObjectURL(project.logoBlob) : "";
      const restoredVoiceover = project.voiceoverBlob ? URL.createObjectURL(project.voiceoverBlob) : "";
      const restoredAvatar = project.mode === "avatar" ? URL.createObjectURL(project.videoBlob) : "";
      mediaUrlsRef.current = restoredMedia.map((item) => item.url);
      logoUrlRef.current = restoredLogo;
      voiceoverUrlRef.current = restoredVoiceover;
      avatarVideoUrlRef.current = restoredAvatar;
      setMedia(restoredMedia);
      setLogoUrl(restoredLogo);
      setVoiceoverUrl(restoredVoiceover);
      setAvatarVideoUrl(restoredAvatar);
      setVoiceoverBlob(project.voiceoverBlob ?? null);
      setVoiceoverDuration(project.voiceoverDuration);
      setProjectName(project.name);
      projectIdRef.current = project.id;
      projectCreatedAtRef.current = project.createdAt;
      setDuration(project.duration);
      setRatio(project.ratio);
      setMode(project.mode);
      setActiveTemplate(project.activeTemplate);
      setPrimary(project.primary);
      setAccent(project.accent);
      setFont(project.font);
      setCaptions(project.captions);
      setHeadline(project.headline);
      setBody(project.body);
      setCta(project.cta);
      setVoiceScript(project.voiceScript);
      setVoiceStyle(project.voiceStyle as VoiceStyle);
      setVoiceProvider(project.voiceProvider as VoiceProvider);
      setMusicTrackId(project.musicTrack);
      setMusicVolume(project.musicVolume);
      setAudioDucking(project.audioDucking ?? true);
      if (project.avatarProvider) setAvatarProvider(project.avatarProvider);
      if (project.avatarScript) setAvatarScript(project.avatarScript);
      setAvatars([]);
      setSelectedAvatarId(project.avatarId ?? "");
      setAvatarGeneration(null);
      if (avatarVideoUrlRef.current) URL.revokeObjectURL(avatarVideoUrlRef.current);
      avatarVideoUrlRef.current = "";
      setAvatarVideoUrl("");
      setProjectSaveMessage("");
      setSelectedTool("Templates");
      setView("studio");
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : "Could not reopen this project.");
    }
  }

  async function removeProject(id: string) {
    try {
      const syncedCopy = cloudProjects.find((project) => project.id === id);
      if (syncedCopy && user) {
        await deleteCloudProject(user.uid, syncedCopy);
        setCloudProjects((current) => current.filter((project) => project.id !== id));
      }
      await deleteProject(id);
      setProjects((current) => current.filter((project) => project.id !== id));
      const videoUrl = projectVideoUrlsRef.current[id];
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrls = { ...projectVideoUrlsRef.current };
      delete nextUrls[id];
      projectVideoUrlsRef.current = nextUrls;
      setProjectVideoUrls(nextUrls);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : "Could not delete this project.");
    }
  }

  async function removeCloudProjectRecord(project: CloudProject) {
    if (!user) return;
    try {
      await deleteCloudProject(user.uid, project);
      setCloudProjects((current) => current.filter((entry) => entry.id !== project.id));
      const videoUrl = projectVideoUrlsRef.current[project.id];
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrls = { ...projectVideoUrlsRef.current };
      delete nextUrls[project.id];
      projectVideoUrlsRef.current = nextUrls;
      setProjectVideoUrls(nextUrls);
    } catch (error) {
      setGalleryError(error instanceof Error ? error.message : "Could not delete the cloud project.");
    }
  }

  function clearAccountProjectState() {
    Object.values(projectVideoUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    const localUrls = Object.fromEntries(projects.map((project) => [project.id, URL.createObjectURL(project.videoBlob)]));
    projectVideoUrlsRef.current = localUrls;
    setProjectVideoUrls(localUrls);
    setCloudProjects([]);
  }

  async function generateVoiceover() {
    const apiKey = voiceProvider === "google" ? googleTtsKey : elevenLabsKey;
    setVoiceoverError("");
    if (!apiKey.trim()) {
      setVoiceoverError(`Add your ${voiceProvider === "google" ? "Google Cloud TTS" : "ElevenLabs"} API key first.`);
      return;
    }
    if (!voiceScript.trim()) {
      setVoiceoverError("Add a script before generating a voiceover.");
      return;
    }
    setVoiceoverLoading(true);
    try {
      const response = await fetch("/api/voiceover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: voiceProvider, apiKey, script: voiceScript, voiceStyle }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error || "Could not generate the voiceover.");
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error("The voice provider returned an empty audio file.");
      if (voiceoverUrlRef.current) URL.revokeObjectURL(voiceoverUrlRef.current);
      const url = URL.createObjectURL(blob);
      voiceoverUrlRef.current = url;
      setVoiceoverUrl(url);
      setVoiceoverBlob(blob);
      setVoiceoverDuration(0);
      setCaptions(true);
    } catch (error) {
      setVoiceoverError(error instanceof Error ? error.message : "Could not generate the voiceover.");
    } finally {
      setVoiceoverLoading(false);
    }
  }

  async function loadAvatarOptions() {
    const apiKey = avatarProvider === "heygen" ? heygenKey : tavusKey;
    setAvatarError("");
    if (!apiKey.trim()) {
      setAvatarError(`Enter your ${avatarProvider === "heygen" ? "HeyGen" : "Tavus"} API key to browse presenters.`);
      return;
    }
    setAvatarLoading(true);
    try {
      const response = await fetch("/api/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list", provider: avatarProvider, apiKey }),
      });
      const result = (await response.json()) as { avatars?: AvatarOption[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load presenters.");
      const options = result.avatars ?? [];
      setAvatars(options);
      setSelectedAvatarId(options[0]?.id ?? "");
      if (!options.length) setAvatarError("No available stock presenters were returned for this account.");
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : "Could not load presenters.");
    } finally {
      setAvatarLoading(false);
    }
  }

  async function generateAvatarVideo() {
    const apiKey = avatarProvider === "heygen" ? heygenKey : tavusKey;
    setAvatarError("");
    if (!apiKey.trim()) {
      setAvatarError(`Enter your ${avatarProvider === "heygen" ? "HeyGen" : "Tavus"} API key first.`);
      return;
    }
    if (!selectedAvatarId) {
      setAvatarError("Load presenters and choose one before generating.");
      return;
    }
    if (!avatarScript.trim()) {
      setAvatarError("Add a script for your presenter before generating.");
      return;
    }
    setAvatarSubmitting(true);
    avatarDownloadIdRef.current = "";
    if (avatarVideoUrlRef.current) URL.revokeObjectURL(avatarVideoUrlRef.current);
    avatarVideoUrlRef.current = "";
    setAvatarVideoUrl("");
    try {
      const response = await fetch("/api/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getAuthToken()}` },
        body: JSON.stringify({
          action: "generate",
          requestId: crypto.randomUUID(),
          provider: avatarProvider,
          apiKey,
          avatarId: selectedAvatarId,
          script: avatarScript,
          ratio,
          captions,
        }),
      });
      const result = (await response.json()) as { videoId?: string; status?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not submit the avatar video.");
      if (!result.videoId) throw new Error("The avatar provider did not return a video ID.");
      setAvatarGeneration({ provider: avatarProvider, videoId: result.videoId, status: "queued" });
      await refreshAccount();
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : "Could not submit the avatar video.");
    } finally {
      setAvatarSubmitting(false);
    }
  }

  const avatarJobId = avatarGeneration?.videoId;
  const avatarJobProvider = avatarGeneration?.provider;
  const avatarJobStatus = avatarGeneration?.status;

  useEffect(() => {
    if (!avatarJobId || !avatarJobProvider || avatarJobStatus === "completed" || avatarJobStatus === "failed") return;
    const job = { videoId: avatarJobId, provider: avatarJobProvider };
    let cancelled = false;
    let attempts = 0;
    let timeout = 0;
    const apiKey = job.provider === "heygen" ? heygenKey : tavusKey;
    const checkStatus = async () => {
      if (cancelled) return;
      attempts += 1;
      if (attempts > 90) {
        setAvatarGeneration((current) => current && current.videoId === job.videoId ? { ...current, status: "failed" } : current);
        setAvatarError("This render is taking longer than expected. Check its status in your avatar provider dashboard.");
        return;
      }
      try {
        const response = await fetch("/api/avatar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "status", provider: job.provider, apiKey, videoId: job.videoId }),
        });
        const result = (await response.json()) as { state?: string; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not check avatar render status.");
        if (result.state === "failed") {
          setAvatarGeneration({ ...job, status: "failed", error: result.error });
          setAvatarError(result.error || "The avatar provider could not complete this video.");
          return;
        }
        if (result.state === "completed") {
          if (cancelled || avatarDownloadIdRef.current === job.videoId) return;
          avatarDownloadIdRef.current = job.videoId;
          const downloadResponse = await fetch("/api/avatar/download", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider: job.provider, apiKey, videoId: job.videoId }),
          });
          if (!downloadResponse.ok) {
            const downloadError = (await downloadResponse.json()) as { error?: string };
            throw new Error(downloadError.error || "The finished avatar video could not be downloaded.");
          }
          const blob = await downloadResponse.blob();
          if (avatarVideoUrlRef.current) URL.revokeObjectURL(avatarVideoUrlRef.current);
          const localUrl = URL.createObjectURL(blob);
          avatarVideoUrlRef.current = localUrl;
          setAvatarVideoUrl(localUrl);
          setAvatarGeneration({ ...job, status: "completed" });
          await saveVideoToHistoryRef.current(blob, "avatar");
          return;
        }
        setAvatarGeneration((current) => current && current.videoId === job.videoId ? { ...current, status: "processing" } : current);
        timeout = window.setTimeout(checkStatus, 7000);
      } catch (error) {
        setAvatarGeneration({ ...job, status: "failed" });
        setAvatarError(error instanceof Error ? error.message : "Could not check avatar render status.");
      }
    };
    timeout = window.setTimeout(checkStatus, 5000);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [avatarJobId, avatarJobProvider, avatarJobStatus, heygenKey, tavusKey]);

  async function togglePlayback() {
    if (playing) {
      setPlaying(false);
      setPlayhead(playheadRef.current);
      audioRef.current?.pause();
      stopMusic();
      return;
    }
    const startProgress = playheadRef.current >= 1 ? 0 : playheadRef.current;
    if (startProgress === 0) {
      setPlayhead(0);
      playheadRef.current = 0;
    }
    try {
      const context = getAudioContext();
      await context.resume();
      const audio = audioRef.current;
      if (voiceoverUrl && audio) {
        audio.currentTime = Math.min(startProgress * duration, voiceoverDuration || audio.duration || 0);
        await audio.play();
      }
    } catch (error) {
      setVoiceoverError(error instanceof Error ? error.message : "Could not start audio playback.");
      return;
    }
    playStartRef.current = Date.now() - startProgress * duration * 1000;
    setPlaying(true);
  }

  function seekTo(value: number, syncAudio = true) {
    const next = Math.max(0, Math.min(1, value));
    playheadRef.current = next;
    setPlayhead(next);
    if (syncAudio && voiceoverUrl && audioRef.current && Number.isFinite(voiceoverDuration)) {
      audioRef.current.currentTime = Math.min(next * duration, voiceoverDuration);
    }
    if (playing) playStartRef.current = Date.now() - next * duration * 1000;
  }

  async function reserveExportCredit() {
    if (!user) {
      setAuthOpen(true);
      return null;
    }
    const usageId = crypto.randomUUID();
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "reserve", usageId }),
      });
      const result = (await response.json()) as { credits?: number; error?: string };
      if (!response.ok) {
        if (response.status === 402) setUpgradeOpen(true);
        else setExportError(result.error || "Could not reserve an export credit.");
        return null;
      }
      await refreshAccount();
      return usageId;
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not reserve an export credit.");
      return null;
    }
  }

  async function settleExportCredit(usageId: string) {
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "settle", usageId, success: true }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not settle the export credit.");
      await refreshAccount();
      if (credits <= 1) setUpgradeOpen(true);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not settle the export credit.");
    }
  }

  async function exportVideo() {
    if (mode === "avatar") {
      setExportError("");
      setDownloadUrl("");
      if (!avatarVideoUrl) {
        setExportError("Generate or reopen a completed presenter video before downloading.");
        return;
      }
      setAvatarExporting(true);
      try {
        const usageId = await reserveExportCredit();
        if (!usageId) return;
        const link = document.createElement("a");
        link.href = avatarVideoUrl;
        link.download = `clipcraft-avatar-${ratio.replace(":", "x")}.mp4`;
        link.click();
        await settleExportCredit(usageId);
      } finally {
        setAvatarExporting(false);
      }
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      setExportError("Video export is not supported in this browser. Try the latest Chrome or Edge.");
      return;
    }
    setExportError("");
    setProjectSaveMessage("");
    setDownloadUrl("");
    setExportProgress(0);
    setPlaying(false);
    audioRef.current?.pause();
    stopMusic();
    seekTo(0);
    const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(
      (type) => MediaRecorder.isTypeSupported(type),
    );
    if (!mimeType) {
      setExportError("This browser cannot encode a WebM video. Try the latest Chrome or Edge.");
      return;
    }

    let audioContext: AudioContext;
    try {
      audioContext = getAudioContext();
      await audioContext.resume();
      if (voiceoverUrl && audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
      }
      const selectedTrack = musicTracks.find((track) => track.id === musicTrackId);
      if (selectedTrack) startMusic(selectedTrack);
    } catch (error) {
      audioRef.current?.pause();
      stopMusic();
      setExportError(error instanceof Error ? error.message : "Could not prepare audio for export.");
      return;
    }

    const canvasStream = canvas.captureStream(30);
    const audioTracks = mixDestinationRef.current?.stream.getAudioTracks() ?? [];
    const stream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType });
    } catch {
      canvasStream.getVideoTracks().forEach((track) => track.stop());
      audioRef.current?.pause();
      stopMusic();
      setExportError("This browser could not combine the video and audio tracks for export.");
      return;
    }
    recorderRef.current = recorder;
    let usageId = "";
    let exportInterval: number | null = null;
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = () => {
      canvasStream.getVideoTracks().forEach((track) => track.stop());
      if (exportInterval !== null) window.clearInterval(exportInterval);
      audioRef.current?.pause();
      stopMusic();
      setIsExporting(false);
      setExportError("The browser could not render this video. Please try exporting again.");
    };
    recorder.onstop = () => {
      canvasStream.getVideoTracks().forEach((track) => track.stop());
      audioRef.current?.pause();
      stopMusic();
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size) {
        setDownloadUrl(URL.createObjectURL(blob));
        void settleExportCredit(usageId);
        void saveVideoToHistory(blob);
      } else {
        setExportError("The browser produced an empty video. The export credit was used; contact support if you need help.");
      }
      setIsExporting(false);
    };
    const reservedUsageId = await reserveExportCredit();
    if (!reservedUsageId) {
      canvasStream.getVideoTracks().forEach((track) => track.stop());
      audioRef.current?.pause();
      stopMusic();
      return;
    }
    usageId = reservedUsageId;
    try {
      recorder.start(250);
    } catch {
      canvasStream.getVideoTracks().forEach((track) => track.stop());
      audioRef.current?.pause();
      stopMusic();
      setExportError("The browser could not start recording this video. The export credit was used; contact support if you need help.");
      return;
    }
    setIsExporting(true);
    const startedAt = Date.now();
    exportInterval = window.setInterval(() => {
      const elapsed = Math.min((Date.now() - startedAt) / (duration * 1000), 1);
      setExportProgress(Math.round(elapsed * 100));
      seekTo(elapsed, false);
      if (elapsed >= 1) {
        if (exportInterval !== null) window.clearInterval(exportInterval);
        recorder.stop();
      }
    }, 100);
    recorderRef.current = recorder;
  }

  const selectedRatio = ratios.find((item) => item.value === ratio) ?? ratios[0];

  if (view === "home") {
    return (
      <main className="landing-page">
        <nav className="landing-nav">
          <a className="brand-lockup" href="#" aria-label="ClipCraft Studio home">
            <span className="brand-mark"><Clapperboard size={17} strokeWidth={2.2} /></span>
            <span>clipcraft<span className="brand-muted">studio</span></span>
          </a>
          <div className="nav-links">
            <a href="#how-it-works">How it works</a>
            <a href="#templates">Templates</a>
            <a href="#features">Features</a>
          </div>
          <div className="landing-nav-actions">
            <button className="nav-videos" onClick={() => void openGallery()}><History size={14} /> My Videos</button>
            <AccountMenu onOpenAuth={() => setAuthOpen(true)} onSignedOut={clearAccountProjectState} />
            <button className="nav-cta" onClick={() => beginStudio()}>
              Open studio <ArrowUpRight size={15} />
            </button>
          </div>
        </nav>
        {maintenanceMode && !isAdmin && <div className="maintenance-banner" role="status">ClipCraft is in maintenance mode. Video exports, AI Avatar generation, and checkout are temporarily paused.</div>}

        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span className="live-dot" /> YOUR APP, IN THE SPOTLIGHT</div>
            <h1>Make a little<br />video. Make a<br /><span>big impression.</span></h1>
            <p className="hero-description">
              Turn your app into a scroll-stopping promo in minutes. No editing
              experience, fancy gear, or creative team required.
            </p>
            <div className="hero-actions">
              <button className="button-primary" onClick={() => beginStudio()}>
                Make your first video <ArrowRight size={17} />
              </button>
              <a className="watch-link" href="#how-it-works"><span className="watch-play"><Play size={12} fill="currentColor" /></span> See how it works</a>
            </div>
            <div className="hero-note"><BadgeCheck size={15} /> Free to create. Yours to keep.</div>
          </div>

          <div className="hero-visual">
            <div className="hero-orbit orbit-one" />
            <div className="hero-orbit orbit-two" />
            <div className={`hero-card-bg ${demoPlaying ? "demo-playing" : ""}`}>
              <div className="hero-preview-top">
                <div className="mini-logo"><Clapperboard size={13} /></div>
                <span>YOUR NEXT BIG THING</span>
                <span className="preview-label">LIVE PREVIEW <span className="live-dot" /></span>
              </div>
              <div className="preview-stage">
                <div className="stage-glow" />
                <div className="demo-phone">
                  <div className="phone-notch" />
                  <div className="phone-app-header"><span>Good morning, Alex</span><span className="avatar-dot">A</span></div>
                  <div className="phone-greeting">Your week,<br /><b>looking good.</b></div>
                  <div className="phone-stat"><div><span>THIS WEEK</span><b>On track ✨</b></div><div className="stat-ring">82%</div></div>
                  <div className="phone-task"><span className="task-check"><Check size={10} /></span><span>Plan your next launch</span><span>→</span></div>
                  <div className="phone-task"><span className="task-check"><Check size={10} /></span><span>Make time for deep work</span><span>→</span></div>
                  <div className="phone-nav"><span>⌂</span><span>◷</span><span>✧</span><span>◎</span></div>
                </div>
                <div className="preview-caption"><span>MADE FOR YOUR NEXT BIG THING</span><b>A little more <i>you.</i></b><small>Your whole day, in a better place.</small></div>
                <div className="float-pill pill-top"><span className="pill-icon"><Sparkles size={14} /></span> Your idea, in motion</div>
                <div className="float-pill pill-bottom"><span className="pill-icon lime"><Zap size={14} /></span> Ready before your coffee cools</div>
              </div>
              <div className="hero-preview-controls">
                <button onClick={() => setDemoPlaying((current) => !current)} aria-label={demoPlaying ? "Pause demo" : "Play demo"}>{demoPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button>
                <div className="preview-wave"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
                <span className="preview-duration">00:18</span>
                <button aria-label="Expand demo"><Maximize2 size={14} /></button>
              </div>
            </div>
            <div className="sparkle sparkle-a">✳</div>
            <div className="sparkle sparkle-b">✳</div>
            <div className="visual-caption">Not another template<br />that looks like everyone else.</div>
          </div>
          <div className="hero-bottom">
            <span>MADE FOR FOUNDERS WHO DO IT ALL</span>
            <div className="social-proof"><div className="avatar-stack"><i>J</i><i>M</i><i>A</i><i>+</i></div><span><b>6 ready-made templates</b> to make your own</span></div>
          </div>
        </section>

        <section className="ticker" aria-label="Use cases">
          <span>SHOW YOUR APP SOME LOVE</span><i>✳</i><span>LAUNCH SOMETHING GOOD</span><i>✳</i><span>SMALL TEAM, BIG ENERGY</span><i>✳</i><span>MADE FOR THE SCROLL</span><i>✳</i><span>SHOW YOUR APP SOME LOVE</span>
        </section>

        <section className="template-section" id="templates">
          <div className="section-heading">
            <div><span className="section-kicker">A HEAD START, NOT A STRAITJACKET</span><h2>Start with a spark.</h2><p>Six lovely starting points. Infinite ways to make them yours.</p></div>
            <button className="text-button" onClick={() => beginStudio()}>Explore all templates <ArrowRight size={16} /></button>
          </div>
          <div className="template-grid landing-template-grid">
            {templates.map((template, index) => {
              const Icon = template.icon;
              return (
                <button className="template-card" key={template.name} onClick={() => beginStudio(index)}>
                  <div className="template-art" style={{ "--template-tint": `${template.color}1c`, "--template-color": template.color } as React.CSSProperties}>
                    <span className="template-number">0{index + 1}</span>
                    <span className="template-symbol"><Icon size={28} strokeWidth={1.6} /></span>
                    {index === 0 && <span className="art-device" />}
                    {index === 1 && <span className="art-flash">GO<br />LIVE</span>}
                    {index === 2 && <span className="art-quote">“</span>}
                    {index === 3 && <span className="art-split"><i>BEFORE</i><i>AFTER</i></span>}
                    {index === 4 && <span className="art-lines"><i /><i /><i /></span>}
                    {index === 5 && <span className="art-type">LESS<br /><em>MORE</em></span>}
                    <span className="art-duration">{template.duration}</span>
                  </div>
                  <div className="template-meta"><div><span>{template.category}</span><b>{template.name}</b></div><ArrowUpRight size={17} /></div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="how-copy"><span className="section-kicker">A WHOLE VIDEO. THREE LITTLE STEPS.</span><h2>From &ldquo;what if&rdquo;<br />to <span>watch this.</span></h2><p>We made the video part of launching your app feel less like a chore and more like the fun part.</p><button className="button-primary" onClick={() => beginStudio()}>Give it a go <ArrowRight size={16} /></button></div>
          <div className="steps-list">
            <div className="step-card"><div className="step-number">01</div><div className="step-icon"><Lightbulb size={20} /></div><div><h3>Bring your big little idea</h3><p>Tell us what your app does. Or just drop in screenshots and we&rsquo;ll find the story together.</p></div><ArrowDown className="step-arrow" size={16} /></div>
            <div className="step-card"><div className="step-number">02</div><div className="step-icon pink"><WandSparkles size={20} /></div><div><h3>Make it feel like you</h3><p>Pick a vibe, pop in your colors, add your logo. The good stuff, without the fiddly stuff.</p></div><ArrowDown className="step-arrow" size={16} /></div>
            <div className="step-card"><div className="step-number">03</div><div className="step-icon green"><Download size={20} /></div><div><h3>Show the world</h3><p>Export a ready-to-post video for Reels, TikTok, YouTube, or wherever your people are.</p></div><Check className="step-arrow done" size={16} /></div>
          </div>
        </section>
        <section className="final-cta" id="features"><div className="cta-star">✳</div><span className="section-kicker">YOUR NEXT CUSTOMER IS SCROLLING</span><h2>Give them a reason<br />to <span>stop.</span></h2><p>Your first video is a few good clicks away.</p><button className="button-primary" onClick={() => beginStudio()}>Make something lovely <ArrowRight size={16} /></button><div className="cta-footer"><span>CLIPCRAFT STUDIO © 2026</span><span>MADE WITH A LITTLE MORE HEART <i>♥</i></span></div></section>
        <SiteFooter />
        {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} />}
        {upgradeOpen && <CreditUpgradeDialog remaining={credits} onClose={() => setUpgradeOpen(false)} />}
      </main>
    );
  }

  if (view === "videos") {
    return (
      <main className="videos-page">
        <header className="videos-header">
          <a className="brand-lockup" href="#" onClick={(event) => { event.preventDefault(); setView("home"); }}><span className="brand-mark"><Clapperboard size={16} /></span><span>clipcraft<span className="brand-muted">studio</span></span></a>
          <div className="videos-header-actions"><AccountMenu onOpenAuth={() => setAuthOpen(true)} onSignedOut={clearAccountProjectState} /><button className="gallery-back" onClick={() => setView(galleryReturnsToStudio ? "studio" : "home")}><ArrowLeft size={15} /> {galleryReturnsToStudio ? "Back to studio" : "Back home"}</button></div>
        </header>
        {maintenanceMode && !isAdmin && <div className="maintenance-banner" role="status">ClipCraft is in maintenance mode. Video exports, AI Avatar generation, and checkout are temporarily paused.</div>}
        <section className="videos-content">
          <div className="videos-heading"><div><span className="section-kicker">YOUR WORK, RIGHT HERE</span><h1>My Videos</h1><p>Re-open a project or download a video saved on this device.</p></div><button className="button-primary" onClick={() => beginStudio()}><Plus size={15} /> New video</button></div>
          {galleryLoading && <div className="gallery-message"><LoaderCircle className="spin" size={18} /> Loading your videos…</div>}
          {galleryError && <p className="gallery-error">{galleryError}</p>}
          {cloudProjectError && <p className="gallery-cloud-note">{cloudProjectError}</p>}
          {!galleryLoading && !galleryError && !projects.length && !cloudProjects.length && <div className="gallery-empty"><span><Film size={25} /></span><h2>Your next favorite video goes here.</h2><p>Export a project and it will be saved privately in this browser.</p><button className="button-primary" onClick={() => beginStudio()}>Create your first video <ArrowRight size={15} /></button></div>}
          {!!projects.length && <div className="gallery-grid">{projects.map((project) => {
            const extension = project.videoMime.includes("mp4") ? "mp4" : "webm";
            return <article className="gallery-card" key={project.id}>
              <div className="gallery-video">{projectVideoUrls[project.id] ? <video src={projectVideoUrls[project.id]} controls preload="metadata" /> : <div className="gallery-placeholder"><Film size={24} /></div>}<span>{project.ratio} · {project.duration}s</span></div>
              <div className="gallery-card-copy"><div><h2>{project.name}</h2><p>{new Date(project.updatedAt).toLocaleDateString()} · {project.mode === "avatar" ? "AI presenter" : "Studio video"}</p></div><button className="icon-button" onClick={() => void removeProject(project.id)} aria-label={`Delete ${project.name}`} title="Delete video"><Trash2 size={15} /></button></div>
              <div className="gallery-card-actions"><button onClick={() => void loadProjectIntoEditor(project.id)}><RotateCcw size={14} /> Re-edit</button>{projectVideoUrls[project.id] && <a href={projectVideoUrls[project.id]} download={`clipcraft-${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${extension}`}><Download size={14} /> Download</a>}</div>
            </article>;
          })}</div>}
          {!!cloudProjects.filter((project) => !projects.some((local) => local.id === project.id)).length && <><div className="cloud-gallery-heading"><span className="section-kicker">SYNCED TO YOUR ACCOUNT</span><p>Your projects, wherever you sign in.</p></div><div className="gallery-grid">{cloudProjects.filter((project) => !projects.some((local) => local.id === project.id)).map((project) => <article className="gallery-card" key={project.id}>
            <div className="gallery-video">{projectVideoUrls[project.id] ? <video src={projectVideoUrls[project.id]} controls preload="metadata" /> : <div className="gallery-placeholder"><Film size={24} /></div>}<span>{project.ratio} · {project.duration}s</span></div>
            <div className="gallery-card-copy"><div><h2>{project.name}</h2><p>{new Date(project.updatedAt).toLocaleDateString()} · Synced project</p></div><button className="icon-button" onClick={() => void removeCloudProjectRecord(project)} aria-label={`Delete ${project.name}`} title="Delete project"><Trash2 size={15} /></button></div>
            <div className="gallery-card-actions"><button onClick={() => void loadProjectIntoEditor(project.id)}><RotateCcw size={14} /> Re-edit</button>{projectVideoUrls[project.id] && <a href={projectVideoUrls[project.id]} download={`clipcraft-${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${project.videoMime.includes("mp4") ? "mp4" : "webm"}`}><Download size={14} /> Download</a>}</div>
          </article>)}</div></>}
        </section>
        <SiteFooter />
        {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} />}
        {upgradeOpen && <CreditUpgradeDialog remaining={credits} onClose={() => setUpgradeOpen(false)} />}
      </main>
    );
  }

  return (
    <main className="studio-app">
      <header className="studio-topbar">
        <div className="studio-brand">
          <button className="icon-button back-button" onClick={() => setView("home")} aria-label="Back to home"><ArrowLeft size={17} /></button>
          <a className="brand-lockup" href="#" onClick={(event) => { event.preventDefault(); setView("home"); }}><span className="brand-mark"><Clapperboard size={16} /></span><span>clipcraft<span className="brand-muted">studio</span></span></a>
          <span className="topbar-divider" />
          <input className="project-name-input" aria-label="Project name" value={projectName} maxLength={70} onChange={(event) => setProjectName(event.target.value)} />
          <span className="save-status"><span /> Local project</span>
        </div>
        <div className="topbar-actions"><button className="icon-button history-button" title="Undo"><Undo2 size={16} /></button><button className="icon-button history-button" title="Redo"><Redo2 size={16} /></button><button className="gallery-button" onClick={() => void openGallery(true)}><History size={14} /> My Videos</button><AccountMenu onOpenAuth={() => setAuthOpen(true)} onSignedOut={clearAccountProjectState} /><span className="topbar-divider" /><button className="share-button" onClick={exportVideo} disabled={maintenanceMode && !isAdmin}><Download size={15} /> Export video</button><button className="mobile-menu" onClick={() => setMobilePanel(mobilePanel ? null : "left")} aria-label="Open tools"><Menu size={19} /></button></div>
      </header>
      {maintenanceMode && !isAdmin && <div className="maintenance-banner" role="status">ClipCraft is in maintenance mode. Video exports, AI Avatar generation, and checkout are temporarily paused.</div>}

      <div className="studio-layout">
        <aside className={`left-panel ${mobilePanel === "left" ? "mobile-open" : ""}`}>
          <div className="tool-rail">
            {[
              { name: "Templates", icon: Layers3 },
              { name: "Media", icon: ImageIcon },
              { name: "Text", icon: Type },
              { name: "Brand", icon: Sparkles },
            ].map(({ name, icon: Icon }) => <button key={name} className={`rail-button ${selectedTool === name ? "rail-active" : ""}`} onClick={() => setSelectedTool(name)}><Icon size={19} /><span>{name}</span></button>)}
          </div>
          <div className="panel-content">
            <div className="panel-title-row"><div><span className="panel-kicker">MAKE IT YOURS</span><h2>{selectedTool === "Templates" ? "Templates" : selectedTool === "Media" ? "Your media" : selectedTool === "Text" ? "Your story" : "Brand kit"}</h2></div><button className="icon-button panel-close" onClick={() => setMobilePanel(null)} aria-label="Close tools"><X size={16} /></button></div>
            {selectedTool === "Templates" && <><p className="panel-description">A lovely place to start. Change anything, anytime.</p><div className="studio-template-list">{templates.map((template, index) => {
              const Icon = template.icon;
              return <button className={`studio-template ${activeTemplate === index ? "template-selected" : ""}`} key={template.name} onClick={() => applyTemplate(index)}><span className="studio-template-art" style={{ "--template-color": template.color } as React.CSSProperties}><Icon size={17} /></span><span className="studio-template-copy"><b>{template.name}</b><small>{template.category}</small></span><span className="template-time">{template.duration}</span></button>;
            })}</div></>}
            {selectedTool === "Media" && <><p className="panel-description">Your screenshots, your story.</p><label className="upload-zone" onDrop={handleMediaDrop} onDragOver={(event) => event.preventDefault()}><input type="file" accept="image/*,video/*" multiple onChange={handleMediaUpload} /><CloudUpload size={23} /><b>Drop your files here</b><span>or <u>browse your device</u></span><small>Images and video clips · up to 100 MB each</small></label>{mediaError && <p className="inline-error">{mediaError}</p>}<div className="subsection-title"><span>YOUR UPLOADS</span><span>{media.length} FILES</span></div>{media.length ? <div className="media-list">{media.map((item, index) => <div className="media-row" key={`${item.name}-${index}`}><div className="media-thumb">{item.kind === "image" ? <Image src={item.url} alt="" width={29} height={29} unoptimized /> : <Film size={16} />}</div><span title={item.name}>{item.name}</span><button className="icon-button" onClick={() => { URL.revokeObjectURL(item.url); setMedia((current) => current.filter((_, position) => position !== index)); }} aria-label={`Remove ${item.name}`}><X size={14} /></button></div>)}</div> : <div className="empty-panel">Your uploads will show up here.</div>}</>}
            {selectedTool === "Text" && <><p className="panel-description">The words that make it yours.</p><div className="field-group"><label htmlFor="headline-input">Big opening line</label><textarea id="headline-input" value={headline} maxLength={70} onChange={(event) => setHeadline(event.target.value)} rows={3} /><span className="field-hint">{headline.length}/70 characters</span></div><div className="field-group"><label htmlFor="body-input">A little more detail</label><textarea id="body-input" value={body} maxLength={120} onChange={(event) => setBody(event.target.value)} rows={3} /><span className="field-hint">{body.length}/120 characters</span></div><div className="field-group"><label htmlFor="cta-input">Call to action</label><input id="cta-input" value={cta} maxLength={35} onChange={(event) => setCta(event.target.value)} /><span className="field-hint">{cta.length}/35 characters</span></div><div className="subsection-title"><span>CAPTION STYLE</span></div><button className={`toggle-row ${captions ? "toggle-on" : ""}`} onClick={() => setCaptions((current) => !current)}><span><b>Animated captions</b><small>Bold, punchy, always in sync</small></span><span className="switch"><i /></span></button><button className="add-text-button" onClick={() => setHeadline(`${headline} ✨`)}><Plus size={15} /> Add a little emphasis</button></>}
            {selectedTool === "Brand" && <><p className="panel-description">A little brand magic, built right in.</p><div className="subsection-title"><span>YOUR LOGO</span></div><label className="logo-upload">{logoUrl ? <Image src={logoUrl} alt="Uploaded logo preview" width={36} height={36} unoptimized /> : <span className="logo-placeholder"><Upload size={18} /></span>}<span><b>{logoUrl ? "Logo added" : "Upload your logo"}</b><small>{logoUrl ? "Click to replace" : "PNG or SVG · Added to every frame"}</small></span><input type="file" accept="image/*" onChange={handleLogoUpload} /></label><div className="subsection-title"><span>BRAND COLORS</span></div><ColorField label="Primary color" value={primary} onChange={setPrimary} /><ColorField label="Accent color" value={accent} onChange={setAccent} /><div className="field-group font-field"><label htmlFor="font-select">Brand typeface</label><select id="font-select" value={font} onChange={(event) => setFont(event.target.value)}>{fonts.map((name) => <option key={name}>{name}</option>)}</select><ChevronDown size={14} /></div><div className="brand-preview"><div className="brand-preview-mark" style={{ background: primary }}><Clapperboard size={14} /></div><span>Your brand, looking good.</span><span className="brand-preview-dot" style={{ background: accent }} /></div></>}
          </div>
          <div className="left-panel-footer"><span className="keyboard-hint"><Command size={12} /> <span>K</span> to see shortcuts</span><button className="icon-button" aria-label="Settings"><Settings2 size={16} /></button></div>
        </aside>

        <section className="editor-main">
          <div className="editor-toolbar"><div className="mode-tabs">{modes.map(({ id, name, icon: Icon }) => <button key={id} onClick={() => setMode(id)} className={`mode-tab ${mode === id ? "mode-active" : ""}`}><Icon size={15} /> <span>{name}</span>{id === "avatar" && <span className="soon-badge">UGC</span>}</button>)}</div><button className="icon-button canvas-menu-button" title="More options"><MoreHorizontal size={18} /></button></div>
          {mode === "avatar" && <div className="mode-notice"><Sparkles size={15} /><span>Generate a presenter video from the Avatar Studio panel. Provider generation may use billable credits.</span></div>}
          <div className="preview-workspace">
            <div className="preview-labels"><span>PREVIEW</span><span className="preview-live"><i /> LIVE</span></div>
            <div className="canvas-wrap">
              <canvas ref={canvasRef} className="video-canvas" style={{ aspectRatio: `${selectedRatio.width} / ${selectedRatio.height}`, display: mode === "avatar" && avatarVideoUrl ? "none" : "block" }} aria-label="Live promo video preview" />
              <video ref={mediaVideoRef} className="hidden-video" muted playsInline loop />
              <audio ref={audioRef} className="hidden-audio" src={voiceoverUrl || undefined} onLoadedMetadata={(event) => {
                const loadedDuration = event.currentTarget.duration;
                if (Number.isFinite(loadedDuration)) setVoiceoverDuration(loadedDuration);
              }} />
              {mode === "avatar" && avatarVideoUrl && <video className="avatar-video-preview" src={avatarVideoUrl} controls playsInline />}
              {selectedMedia && <div className="canvas-media-chip"><ImageIcon size={13} /> {selectedMedia.name}<button className="icon-button" onClick={() => setMedia((current) => current.slice(1))} aria-label="Remove preview media"><X size={13} /></button></div>}
            </div>
            <div className="canvas-controls">
              <button className="play-control" onClick={togglePlayback} aria-label={playing ? "Pause preview" : "Play preview"}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button>
              <span className="timecode">{formatTime(playhead * duration)} <i>/</i> {formatTime(duration)}</span>
              <input aria-label="Video preview position" className="preview-scrubber" type="range" min="0" max="1" step="0.001" value={playhead} onChange={(event) => seekTo(Number(event.target.value))} style={{ "--range-progress": `${playhead * 100}%` } as React.CSSProperties} />
              <span className="canvas-ratio">{ratio}</span><button className="icon-button canvas-expand" title="Fit preview"><Maximize2 size={14} /></button>
            </div>
          </div>
          <div className="timeline-panel">
            <div className="timeline-head"><div className="timeline-title"><Scissors size={15} /><b>Timeline</b><span>{duration}s</span></div><div className="timeline-tools"><button className="icon-button" onClick={() => setTimelineZoom((current) => Math.max(50, current - 25))} aria-label="Zoom out timeline"><Minus size={15} /></button><span>{timelineZoom}%</span><button className="icon-button" onClick={() => setTimelineZoom((current) => Math.min(150, current + 25))} aria-label="Zoom in timeline"><Plus size={15} /></button></div></div>
            <div className="timeline-ruler"><span>00:00</span><span>{formatTime(duration / 4)}</span><span>{formatTime(duration / 2)}</span><span>{formatTime((duration * 3) / 4)}</span><span>{formatTime(duration)}</span></div>
            <div className="timeline-track"><span className="track-label"><Film size={13} /> Scene 01</span><div className="clip-track" style={{ width: `${timelineZoom}%` }}><div className="scene-clip" style={{ width: "100%" }}><span>{headline || "Your opening line"}</span><span className="clip-kind">VIDEO</span></div><button className="timeline-add" onClick={() => setSelectedTool("Media")} aria-label="Add media"><Plus size={14} /></button><div className="timeline-playhead" style={{ left: `${playhead * 100}%` }} /></div></div>
            {voiceoverUrl && <div className="timeline-track audio-timeline-track"><span className="track-label"><AudioLines size={13} /> Voiceover</span><div className="clip-track" style={{ width: `${timelineZoom}%` }}><div className="audio-timeline-clip" style={{ width: `${Math.min(1, voiceoverDuration > 0 ? voiceoverDuration / duration : 1) * 100}%` }}><span>{voiceStyle === "energetic" ? "Energetic" : voiceStyle === "friendly" ? "Friendly" : "Professional"} narration</span><i className="audio-waveform" aria-hidden="true">{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ "--wave-height": `${22 + ((index * 17) % 70)}%` } as React.CSSProperties} />)}</i></div></div></div>}
            {selectedMusic && <div className="timeline-track music-timeline-track"><span className="track-label"><Music2 size={13} /> Music</span><div className="clip-track" style={{ width: `${timelineZoom}%` }}><div className="music-timeline-clip"><span>{selectedMusic.name} · {Math.round(musicVolume * 200)}%</span><i className="audio-waveform" aria-hidden="true">{Array.from({ length: 42 }, (_, index) => <i key={index} style={{ "--wave-height": `${18 + ((index * 23) % 62)}%` } as React.CSSProperties} />)}</i></div></div></div>}
            <div className="timeline-track caption-track"><span className="track-label"><Type size={13} /> Captions</span><div className="clip-track" style={{ width: `${timelineZoom}%` }}>{captions && <div className="caption-clip" style={{ width: "100%" }}><span>{headline || "Auto-captions"}</span></div>}</div></div>
          </div>
          <div className="editor-footer"><div className="footer-tip"><Sparkle size={14} /> <span>Little tip: keep your hook short and sweet.</span></div>{projectSaveMessage && <span className="project-save-message" role="status">{projectSaveMessage}</span>}<button className="footer-feedback">Send feedback</button></div>
        </section>

        <aside className={`right-panel ${mobilePanel === "right" ? "mobile-open" : ""}`}>
          <div className="right-panel-head"><div><span className="panel-kicker">THE FINISHING TOUCHES</span><h2>Make it yours</h2></div><button className="icon-button panel-close" onClick={() => setMobilePanel(null)} aria-label="Close properties"><X size={16} /></button></div>
          <div className="right-panel-scroll">
            <section className="property-section"><div className="property-heading"><span className="property-icon purple"><MonitorPlay size={15} /></span><div><b>Video format</b><small>Set the scene for your platform</small></div></div><div className="ratio-options">{ratios.map((option) => <button key={option.value} className={`ratio-option ${ratio === option.value ? "ratio-selected" : ""}`} onClick={() => setRatio(option.value)}><span className={`ratio-shape ratio-${option.value.replace(":", "-")}`}><span /></span><b>{option.value}</b><small>{option.label}</small>{ratio === option.value && <Check size={12} className="ratio-check" />}</button>)}</div></section>
            <section className="property-section"><div className="property-heading"><span className="property-icon green"><Clapperboard size={15} /></span><div><b>Video length</b><small>Every second tells your story</small></div></div><div className="duration-options">{durations.map((seconds) => <button key={seconds} className={duration === seconds ? "duration-selected" : ""} onClick={() => setDuration(seconds)}>{seconds}<small>s</small></button>)}</div></section>
            <section className="property-section voiceover-section">
              <div className="property-heading"><span className="property-icon purple"><Headphones size={15} /></span><div><b>Voiceover studio</b><small>Natural-sounding narration, on your timeline</small></div></div>
              <div className="field-group voice-provider-field"><label htmlFor="voice-provider">Voice provider</label><select id="voice-provider" value={voiceProvider} onChange={(event) => setVoiceProvider(event.target.value as VoiceProvider)}><option value="google">Google Cloud Text-to-Speech</option><option value="elevenlabs">ElevenLabs</option></select><ChevronDown size={13} /></div>
              <div className="field-group"><label htmlFor="voice-api-key">{voiceProvider === "google" ? "Google Cloud API key" : "ElevenLabs API key"}</label><input id="voice-api-key" type="password" autoComplete="off" spellCheck={false} placeholder="Paste your API key" value={voiceProvider === "google" ? googleTtsKey : elevenLabsKey} onChange={(event) => voiceProvider === "google" ? setGoogleTtsKey(event.target.value) : setElevenLabsKey(event.target.value)} /><small className="key-privacy"><LockKeyhole size={11} /> Sent securely for synthesis; never saved in history.</small></div>
              <div className="voice-style-grid" role="group" aria-label="Voice style">{([
                ["energetic", "Energetic male"],
                ["friendly", "Friendly female"],
                ["professional", "Professional narrator"],
              ] as const).map(([style, label]) => <button key={style} className={voiceStyle === style ? "voice-style-selected" : ""} onClick={() => setVoiceStyle(style)}>{label}</button>)}</div>
              <label className="voice-script-label" htmlFor="voice-script">Narration script</label><textarea id="voice-script" className="voice-script-input" value={voiceScript} maxLength={4500} onChange={(event) => setVoiceScript(event.target.value)} rows={4} />
              <button className="generate-button voice-generate-button" onClick={() => void generateVoiceover()} disabled={voiceoverLoading}>{voiceoverLoading ? <LoaderCircle size={15} className="spin" /> : <AudioLines size={15} />}{voiceoverLoading ? "Creating your voiceover…" : "Generate voiceover"}</button>
              {voiceoverUrl && <div className="voiceover-ready"><span><Check size={13} /> Voiceover ready{voiceoverDuration ? ` · ${formatTime(voiceoverDuration)}` : ""}</span><div><button onClick={() => void togglePlayback()}><Play size={12} fill="currentColor" /> Preview with timeline</button><a href={voiceoverUrl} download="clipcraft-voiceover.mp3" aria-label="Download voiceover"><Download size={13} /></a></div></div>}
              {voiceoverError && <p className="inline-error">{voiceoverError}</p>}
            </section>
            <section className="property-section music-section">
              <div className="property-heading"><span className="property-icon yellow"><Music2 size={15} /></span><div><b>Music & sound</b><small>Five original, royalty-free synth loops</small></div></div>
              <div className="music-track-list">{musicTracks.map((track) => <button key={track.id} className={musicTrackId === track.id ? "music-track-selected" : ""} onClick={() => setMusicTrackId(track.id)}><span className="music-track-icon"><Music2 size={13} /></span><span><b>{track.name}</b><small>{track.category}</small></span>{musicTrackId === track.id && <Check size={13} />}</button>)}</div>
              <label className="music-volume"><span><Volume2 size={13} /> Music volume</span><input type="range" min="0" max="0.5" step="0.01" value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} /><b>{Math.round(musicVolume * 200)}%</b></label>
              <button className={`audio-duck-row ${audioDucking ? "toggle-on" : ""}`} onClick={() => setAudioDucking((current) => !current)}><span><b>Auto-duck under voice</b><small>Lower music while narration is speaking</small></span><span className="switch"><i /></span></button>
              <small className="music-note">Made in ClipCraft with Web Audio. No third-party tracks or usage fees.</small>
            </section>
            {mode === "avatar" && <section className="property-section avatar-studio-section">
              <div className="property-heading"><span className="property-icon pink"><Mic2 size={15} /></span><div><b>AI presenter studio</b><small>{isAdmin ? "Admin Unlimited" : `Pro · ${avatarVideosRemaining} of 10 videos left this month`}</small></div></div>
              {!isAdmin && plan !== "pro" && <div className="avatar-plan-notice">AI Avatar video generation is included with Pro. <a href="/pricing">See plans</a>.</div>}
              <div className="field-group voice-provider-field"><label htmlFor="avatar-provider">Avatar provider</label><select id="avatar-provider" value={avatarProvider} onChange={(event) => { setAvatarProvider(event.target.value as AvatarProvider); setAvatars([]); setSelectedAvatarId(""); setAvatarError(""); setAvatarGeneration(null); }}><option value="heygen">HeyGen</option><option value="tavus">Tavus</option></select><ChevronDown size={13} /></div>
              <div className="field-group"><label htmlFor="avatar-api-key">{avatarProvider === "heygen" ? "HeyGen API key" : "Tavus API key"}</label><input id="avatar-api-key" type="password" autoComplete="off" spellCheck={false} placeholder="Paste your API key" value={avatarProvider === "heygen" ? heygenKey : tavusKey} onChange={(event) => avatarProvider === "heygen" ? setHeygenKey(event.target.value) : setTavusKey(event.target.value)} /><small className="key-privacy"><LockKeyhole size={11} /> Key stays in this session; it is never saved in project history.</small></div>
              <button className="load-presenters-button" onClick={() => void loadAvatarOptions()} disabled={avatarLoading}>{avatarLoading ? <LoaderCircle size={14} className="spin" /> : <Smile size={14} />}{avatarLoading ? "Loading presenters…" : "Load available presenters"}</button>
              {(avatars.length > 0 || selectedAvatarId) && <div className="presenter-select-wrap">{selectedAvatar?.imageUrl && <Image src={selectedAvatar.imageUrl} alt="" width={42} height={42} unoptimized />}<select aria-label="Choose a human presenter" value={selectedAvatarId} onChange={(event) => setSelectedAvatarId(event.target.value)}>{!avatars.length && selectedAvatarId && <option value={selectedAvatarId}>Previously selected presenter · Load presenters</option>}{avatars.map((avatar) => <option key={avatar.id} value={avatar.id}>{avatar.name} · {avatar.type}</option>)}</select><ChevronDown size={13} /></div>}
              <label className="voice-script-label" htmlFor="avatar-script">Presenter script</label><textarea id="avatar-script" className="voice-script-input" value={avatarScript} maxLength={5000} onChange={(event) => setAvatarScript(event.target.value)} rows={5} />
              <button className="generate-button avatar-generate-button" onClick={() => void generateAvatarVideo()} disabled={avatarSubmitting || !selectedAvatarId || maintenanceMode && !isAdmin || !isAdmin && plan !== "pro" || !isAdmin && avatarVideosRemaining < 1}>{avatarSubmitting ? <LoaderCircle size={15} className="spin" /> : <WandSparkles size={15} />}{avatarSubmitting ? "Submitting…" : "Generate presenter video"}</button>
              {avatarGeneration && <div className="avatar-job-status"><span className={`job-status-dot ${avatarGeneration.status}`} />{avatarGeneration.status === "queued" || avatarGeneration.status === "processing" ? `Rendering with ${avatarGeneration.provider === "heygen" ? "HeyGen" : "Tavus"}…` : avatarGeneration.status === "completed" ? "Presenter video is ready." : avatarGeneration.error || "Avatar render failed."}</div>}
              {avatarVideoUrl && <button className="avatar-download-link" onClick={() => void exportVideo()} disabled={avatarExporting}>{avatarExporting ? <LoaderCircle size={13} className="spin" /> : <Download size={13} />} {avatarExporting ? "Preparing download…" : "Export AI presenter video · 1 credit"}</button>}
              {avatarError && <p className="inline-error">{avatarError}</p>}
              <small className="music-note">Use presenters and scripts you have permission to use. Provider renders may consume paid credits.</small>
            </section>}
            <section className="property-section ai-section"><div className="property-heading"><span className="property-icon pink"><Sparkles size={15} /></span><div><b>A little AI magic</b><small>A great script, from just an idea</small></div><span className="ai-tag">GEMINI</span></div><form onSubmit={generateScript}><label className="visually-hidden" htmlFor="app-idea">Tell us about your app</label><textarea id="app-idea" placeholder={"Tell us what your app does and who it's for..."} value={idea} onChange={(event) => setIdea(event.target.value)} rows={3} /><button className="generate-button" type="submit" disabled={generating}>{generating ? <LoaderCircle size={15} className="spin" /> : <WandSparkles size={15} />}{generating ? "Finding the words..." : "Write my script"}</button></form>{scriptError && <p className="inline-error">{scriptError}</p>}{script && <div className="script-result"><div><span>THE HOOK</span><b>{script.hook}</b></div><div><span>THE STORY</span><p>{script.body}</p></div><div><span>THE CTA</span><b>{script.cta}</b></div></div>}<div className="privacy-note"><LockKeyhole size={12} /> Idea sent to Gemini from the server. Your API key stays private.</div></section>
            <section className="property-section caption-setting"><div className="property-heading"><span className="property-icon yellow"><Type size={15} /></span><div><b>Animated captions</b><small>Make every word count</small></div><button className={`switch ${captions ? "switch-on" : ""}`} onClick={() => setCaptions((current) => !current)} aria-label="Toggle captions"><i /></button></div><div className="caption-preview">THIS IS YOUR <b>BIG MOMENT</b><span>HIGHLIGHT STYLE</span></div></section>
          </div>
          <div className="export-area"><div className="export-summary"><span><span className="export-dot" /> Ready to create</span><span>{ratio} · {duration}s</span></div><button className={`export-button ${isExporting || avatarExporting ? "exporting" : ""}`} onClick={exportVideo} disabled={isExporting || avatarExporting || maintenanceMode && !isAdmin}>{isExporting ? <><LoaderCircle size={16} className="spin" /> Rendering {exportProgress}%</> : avatarExporting ? <><LoaderCircle size={16} className="spin" /> Preparing download…</> : maintenanceMode && !isAdmin ? <>Maintenance mode <ArrowUpRight size={15} /></> : <><Download size={16} /> Export your video <ArrowUpRight size={15} /></>}</button>{isExporting && <div className="export-progress"><span style={{ width: `${exportProgress}%` }} /></div>}{downloadUrl && <a className="download-ready" href={downloadUrl} download={`clipcraft-${ratio.replace(":", "x")}-${duration}s.webm`}><Check size={14} /> Download your video <Download size={14} /></a>}{exportError && <p className="inline-error">{exportError}</p>}<div className="export-footnote"><LockKeyhole size={11} /> Made in your browser. Your files stay yours.</div></div>
        </aside>
      </div>
      <div className="mobile-panel-actions"><button onClick={() => setMobilePanel("left")}><Layers3 size={15} /> Tools</button><button onClick={() => setMobilePanel("right")}><SlidersHorizontal size={15} /> Settings</button><button onClick={exportVideo}><Download size={15} /> Export</button></div>
      {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} />}
      {upgradeOpen && <CreditUpgradeDialog remaining={credits} onClose={() => setUpgradeOpen(false)} />}
      <SiteFooter />
    </main>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="color-field"><span>{label}</span><span className="color-input-wrap"><input type="color" value={value} onChange={(event) => onChange(event.target.value)} /><code>{value.toUpperCase()}</code><ChevronDown size={13} /></span></label>;
}

function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `00:${String(safeSeconds).padStart(2, "0")}`;
}
